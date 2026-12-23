'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button-link';
import { EmptyState, WorkbenchHeader } from '@/components/studio/workbench';
import { SharedWorkCard } from '@/components/studio/shared-work-card';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth';
import { describeError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase';
import { listProjectSummaries, type ProjectSummary } from '@/lib/projects';
import {
  addSharedWorkToLibrary,
  listSharedWorksByUid,
  type SharedWork,
} from '@/lib/shared-works';
import { cloudDisplayName, type CloudProfileRow } from '@/lib/cloud-social';

export function FriendSpace({ uid }: { uid: string }) {
  const { user, ready, hydrate } = useAuth();
  const [profile, setProfile] = useState<CloudProfileRow | null>(null);
  const [works, setWorks] = useState<SharedWork[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState('');
  const [busyWork, setBusyWork] = useState('');

  const cloudUser = user && !user.guest ? user : null;

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const refresh = useCallback(async () => {
    if (!cloudUser) return;
    const client = getSupabase();
    if (!client) return;
    setLoading(true);
    try {
      const [result, localProjects] = await Promise.all([
        listSharedWorksByUid(client, uid),
        listProjectSummaries(cloudUser.id),
      ]);
      setProjects(localProjects);
      if (!result) {
        setProfile(null);
        setWorks([]);
        setMissing(true);
        setError('');
        return;
      }
      setProfile(result.profile);
      setWorks(result.works);
      setMissing(false);
      setError('');
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setLoading(false);
    }
  }, [cloudUser, uid]);

  useEffect(() => {
    if (!cloudUser) {
      setLoading(false);
      return;
    }
    void refresh();
  }, [cloudUser, refresh]);

  const importedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const project of projects) {
      if (project.shared?.workId) ids.add(project.shared.workId);
    }
    return ids;
  }, [projects]);

  const addWork = async (work: SharedWork) => {
    if (!user) return;
    setBusyWork(work.id);
    try {
      await addSharedWorkToLibrary(user.id, work);
      toast('已添加到作品库，并标注共享', 'success');
      setProjects(await listProjectSummaries(user.id));
    } catch (cause) {
      toast(describeError(cause), 'error');
    } finally {
      setBusyWork('');
    }
  };

  const header = (
    <WorkbenchHeader
      index="06"
      title="好友空间"
      actions={
        <ButtonLink href="/studio/social" variant="outline" size="sm">
          <ArrowLeft size={13} />
          返回社交
        </ButtonLink>
      }
    />
  );

  if (!ready) {
    return (
      <div data-friend-space={uid} className="flex h-full min-h-0 flex-col">
        {header}
        <Loader2 size={16} className="animate-spin text-muted" />
      </div>
    );
  }

  if (!cloudUser) {
    return (
      <div data-friend-space={uid} className="flex h-full min-h-0 flex-col">
        {header}
        <div className="rounded-card bg-[rgb(var(--surface))] p-6 shadow-[var(--shadow-neu)]">
          <p className="text-small leading-relaxed text-muted">
            登录云端账号后可以查看好友的空间创作。
          </p>
          <div className="mt-4">
            <ButtonLink href="/studio/social" variant="primary" size="sm">
              去社交页登录
            </ButtonLink>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-friend-space={uid} className="flex h-full min-h-0 flex-col">
      {header}
      {error ? (
        <div className="mb-4 flex shrink-0 flex-wrap items-center gap-2 rounded-card border border-[#e9c9c2] bg-[#f7eae6]/80 px-4 py-3 text-small text-[#8c3b32]">
          <span className="min-w-0 flex-1">{error}</span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="text-meta text-[#8c3b32] underline underline-offset-2"
          >
            重试
          </button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {loading ? (
          <div className="skeleton h-40 rounded-card" />
        ) : error ? (
          <p className="text-small leading-relaxed text-muted">暂时无法读取好友空间，请重试。</p>
        ) : missing || !profile ? (
          <EmptyState
            title="没有找到这个好友"
            description="UID 可能不正确，或者对方还没有完成云端资料。"
            action={
              <ButtonLink href="/studio/social" variant="outline" size="sm">
                返回社交
              </ButtonLink>
            }
          />
        ) : (
          <div className="space-y-5">
            <section className="neu flex flex-wrap items-center gap-4 rounded-card p-5">
              <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white/70 bg-[rgb(var(--sunken))] text-headline text-[rgb(var(--accent))]">
                {profile.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
                ) : (
                  cloudDisplayName(profile).slice(0, 1).toUpperCase()
                )}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-title font-semibold text-ink">
                  {cloudDisplayName(profile)}
                </h2>
                <p className="mt-1 font-mono text-meta tracking-[0.08em] text-muted/65">
                  @{profile.uid}
                </p>
                <p className="mt-1 text-small text-muted/80">{profile.bio || '还没有个签'}</p>
              </div>
            </section>

            <section>
              <div className="mb-3 flex items-baseline justify-between">
                <h2 className="text-section font-medium text-ink">空间作品</h2>
                <span className="text-meta text-muted/65">{works.length} 件</span>
              </div>
              {works.length === 0 ? (
                <p className="text-small leading-relaxed text-muted">
                  这个好友还没有分享作品。
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {works.map((work) => (
                    <SharedWorkCard
                      key={work.id}
                      work={work}
                      showOwner={false}
                      imported={importedIds.has(work.id)}
                      busy={busyWork === work.id}
                      onAdd={() => void addWork(work)}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
