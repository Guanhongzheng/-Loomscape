'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  FolderKanban,
  Loader2,
  LogIn,
  MessagesSquare,
  Pencil,
  Share2,
  Users,
} from 'lucide-react';
import { AuthDialog } from '@/components/intro/auth-dialog';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { EmptyState, Panel, WorkbenchHeader } from '@/components/studio/workbench';
import { useAuth } from '@/lib/auth';
import { usePreferences } from '@/lib/preferences-store';
import { cloudConfigured, getSupabase } from '@/lib/supabase';
import { describeError } from '@/lib/errors';
import { listProjectSummaries, relativeTime, type ProjectSummary } from '@/lib/projects';
import {
  listCloudSharedWorks,
  sharedWorkPreview,
  type SharedWork,
} from '@/lib/shared-works';
import { listCloudPosts, type SharedPost } from '@/lib/shared-posts';
import { listCloudContacts } from '@/lib/cloud-social';
import type { Contact } from '@/lib/social-types';
import { KIND_LABEL } from '@/lib/workbenches';

function initialOf(value: string): string {
  return value.trim().slice(0, 1).toUpperCase() || '·';
}

function WorkPreview({ work }: { work: SharedWork }) {
  const preview = sharedWorkPreview(work);
  return (
    <div className="flex gap-3 rounded-control border border-white/50 bg-white/30 p-3">
      <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-control bg-[rgb(var(--sunken))] text-[rgb(var(--copper))]">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <FolderKanban size={20} strokeWidth={1.5} />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-mono text-micro uppercase tracking-[0.14em] text-muted/55">
          {KIND_LABEL[work.kind] ?? work.kind}
        </div>
        <div className="mt-0.5 truncate text-small font-medium text-ink/90">{work.title}</div>
        {work.summary ? (
          <p className="mt-1 line-clamp-2 text-meta leading-relaxed text-muted/75">
            {work.summary}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export default function ProfileCenterPage() {
  const { user, ready } = useAuth();
  const localOnly = usePreferences((state) => state.localOnly);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [sharedWorks, setSharedWorks] = useState<SharedWork[]>([]);
  const [posts, setPosts] = useState<SharedPost[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const userId = user?.id ?? '';
  const cloudUser = user && !user.guest ? user : null;
  const cloudUserId = cloudUser?.id ?? '';

  useEffect(() => {
    if (!ready || !userId) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    const load = async () => {
      const local = await listProjectSummaries(userId).catch(() => []);
      if (cancelled) return;
      setProjects(local);

      if (!cloudUserId || localOnly) {
        setSharedWorks([]);
        setPosts([]);
        setContacts([]);
        setLoading(false);
        return;
      }
      const client = getSupabase();
      if (!client) {
        setLoading(false);
        return;
      }
      const results = await Promise.allSettled([
        listCloudSharedWorks(client, { ownerId: cloudUserId, limit: 80 }),
        listCloudPosts(client, { ownerId: cloudUserId, limit: 60 }),
        listCloudContacts(client, cloudUserId),
      ]);
      if (cancelled) return;
      if (results[0].status === 'fulfilled') setSharedWorks(results[0].value);
      if (results[1].status === 'fulfilled') setPosts(results[1].value);
      if (results[2].status === 'fulfilled') setContacts(results[2].value);
      const failure = results.find((result) => result.status === 'rejected');
      if (failure && failure.status === 'rejected') {
        setError(describeError(failure.reason));
      }
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [ready, userId, cloudUserId, localOnly]);

  const stats = useMemo(
    () => [
      { label: '本机作品', value: projects.length, icon: FolderKanban },
      { label: '共享作品', value: sharedWorks.length, icon: Share2 },
      { label: '空间动态', value: posts.length, icon: MessagesSquare },
      { label: '好友', value: contacts.length, icon: Users },
    ],
    [contacts.length, posts.length, projects.length, sharedWorks.length],
  );

  const copyUid = async () => {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // The UID stays selectable when clipboard access is blocked.
    }
  };

  if (!ready) {
    return (
      <div>
        <WorkbenchHeader index="09" title="个人中心" />
        <div className="skeleton h-56 rounded-card" />
      </div>
    );
  }

  if (!user) {
    return (
      <div>
        <WorkbenchHeader index="09" title="个人中心" description="先建立一个身份，再查看你的资料和共享空间。" />
        <EmptyState
          title="还没有身份"
          description="登录云端账号，或从首页以访客身份进入工作台。"
          action={
            <ButtonLink href="/studio" variant="primary" size="sm">
              返回工作台
            </ButtonLink>
          }
        />
      </div>
    );
  }

  const shownName = user.displayName?.trim() || user.handle;
  const hasShared = sharedWorks.length > 0 || posts.length > 0;

  return (
    <div>
      <WorkbenchHeader
        index="09"
        title="个人中心"
        description="账号资料、本机创作，以及你在共享空间里留下的内容。"
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <section className="relative overflow-hidden rounded-card border border-white/60 bg-white/35 shadow-[var(--shadow-neu-sm)] backdrop-blur-2xl">
            <div className="profile-cover relative h-32 overflow-hidden sm:h-36">
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-70"
                style={{
                  backgroundImage:
                    'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)',
                  backgroundSize: '18px 18px',
                  transform: 'rotate(-8deg) scale(1.4)',
                }}
              />
            </div>
            <div className="relative -mt-12 flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:px-7">
              <span className="profile-avatar grid h-[88px] w-[88px] shrink-0 place-items-center overflow-hidden rounded-full border-[3px] border-white/85 font-serif text-title text-[rgb(var(--accent))] shadow-[0_18px_34px_-18px_rgba(0,0,0,0.8)]">
                {user.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.avatar} alt="" className="h-full w-full object-cover" />
                ) : (
                  initialOf(shownName)
                )}
              </span>
              <div className="min-w-0 flex-1 sm:pb-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="truncate font-serif text-title text-ink">{shownName}</h2>
                  <span className="rounded-full border border-[rgb(var(--accent))]/35 px-2 py-0.5 text-micro text-[rgb(var(--accent))]">
                    {user.guest ? '访客' : '云端'}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-meta tracking-[0.08em] text-muted/70">
                  <span>@{user.uid}</span>
                  <button
                    type="button"
                    onClick={() => void copyUid()}
                    aria-label="复制云端 UID"
                    title={copied ? '已复制' : '复制云端 UID'}
                    className="grid h-5 w-5 place-items-center rounded-md text-muted/60 transition-colors hover:bg-white/60 hover:text-ink"
                  >
                    {copied ? <Check size={11} /> : <Copy size={11} />}
                  </button>
                </div>
                <p className="mt-2 text-small leading-relaxed text-ink/70">
                  {user.bio?.trim() ? `「${user.bio.trim()}」` : '还没有个签'}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2 sm:pb-0.5">
                <ButtonLink href="/studio/profile/edit" variant="primary" size="sm">
                  <Pencil size={12} />
                  编辑资料
                </ButtonLink>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className="rounded-card border border-white/55 bg-white/30 px-4 py-3.5 shadow-[var(--shadow-neu-sm)]"
                >
                  <div className="flex items-center gap-2 text-meta text-muted/65">
                    <Icon size={13} strokeWidth={1.7} className="text-[rgb(var(--copper))]" />
                    {stat.label}
                  </div>
                  <div className="mt-2 font-mono text-title tabular-nums text-ink">
                    {loading ? '—' : stat.value}
                  </div>
                </div>
              );
            })}
          </div>

          <Panel
            title="我的共享空间"
            hint={
              cloudUser
                ? `${sharedWorks.length} 件共享作品 · ${posts.length} 条动态`
                : '云端账号中的个人共享内容'
            }
            action={
              <ButtonLink href="/studio/shared" variant="outline" size="sm">
                打开共享空间
                <ArrowUpRight size={12} />
              </ButtonLink>
            }
          >
            {!cloudUser ? (
              <div className="space-y-3">
                <p className="text-small leading-relaxed text-muted">
                  {localOnly
                    ? '纯本机模式已开启。关闭后才能登录云端账号并查看自己的共享空间。'
                    : '登录云端账号后，这里会显示你分享的作品和空间动态。'}
                </p>
                {!localOnly && cloudConfigured ? (
                  <Button variant="primary" size="sm" onClick={() => setAuthOpen(true)}>
                    <LogIn size={12} />
                    登录 / 注册云端账号
                  </Button>
                ) : null}
              </div>
            ) : loading ? (
              <p className="flex items-center gap-2 text-small text-muted">
                <Loader2 size={13} className="animate-spin" />
                正在读取你的共享内容…
              </p>
            ) : !hasShared ? (
              <EmptyState
                compact
                title="共享空间还是空的"
                description="保存作品或写一条动态并分享，它们就会出现在这里。"
                action={
                  <ButtonLink href="/studio/shared" variant="primary" size="sm">
                    去共享空间
                  </ButtonLink>
                }
              />
            ) : (
              <div className="space-y-5">
                {error ? (
                  <p className="rounded-control bg-[#f3e2df] px-3 py-2 text-meta text-[#8c3b32]">
                    {error}
                  </p>
                ) : null}
                {sharedWorks.length > 0 ? (
                  <div>
                    <div className="mb-2.5 flex items-center justify-between">
                      <h3 className="text-small font-medium text-ink/85">最近作品</h3>
                      <span className="text-meta text-muted/55">{sharedWorks.length} 件</span>
                    </div>
                    <div className="grid gap-2.5 md:grid-cols-2">
                      {sharedWorks.slice(0, 4).map((work) => (
                        <WorkPreview key={work.id} work={work} />
                      ))}
                    </div>
                  </div>
                ) : null}
                {posts.length > 0 ? (
                  <div>
                    <div className="mb-2.5 flex items-center justify-between">
                      <h3 className="text-small font-medium text-ink/85">最近动态</h3>
                      <span className="text-meta text-muted/55">{posts.length} 条</span>
                    </div>
                    <ul className="space-y-2.5">
                      {posts.slice(0, 3).map((post) => (
                        <li
                          key={post.id}
                          className="rounded-control border border-white/50 bg-white/30 px-3.5 py-3"
                        >
                          <p className="line-clamp-3 whitespace-pre-wrap text-small leading-relaxed text-ink/80">
                            {post.content}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-meta text-muted/55">
                            {post.work ? (
                              <span className="rounded-full border border-white/55 bg-white/30 px-2 py-0.5">
                                {post.work.title}
                              </span>
                            ) : null}
                            <span>{relativeTime(post.updatedAt)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            )}
          </Panel>
        </div>

        <aside className="space-y-5">
          <Panel title="账号" hint="身份与本地优先说明">
            <dl className="space-y-3 text-meta">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted/65">状态</dt>
                <dd className="text-ink/80">{user.guest ? '访客 · 仅本机' : '云端账号'}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted/65">背景</dt>
                <dd className="text-ink/80">作品与记忆保存在这台设备</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted/65">云端 UID</dt>
                <dd className="font-mono text-ink/80">@{user.uid}</dd>
              </div>
            </dl>
            <p className="mt-4 text-meta leading-relaxed text-muted/60">
              {user.guest
                ? '访客账号也能创作和分享；登录云端账号后，分享内容会同步到其他设备。'
                : '共享空间里的作品和动态属于你的云端账号；本机作品仍只保存在这台设备。'}
            </p>
          </Panel>

          <Panel title="快捷入口" hint="继续创作或管理云端社交">
            <div className="grid gap-2">
              <ButtonLink href="/studio/create" variant="soft" size="sm">
                继续创作
              </ButtonLink>
              <ButtonLink href="/studio/shared" variant="soft" size="sm">
                我的共享空间
              </ButtonLink>
              <ButtonLink href="/studio/social" variant="soft" size="sm">
                好友与群聊
              </ButtonLink>
            </div>
          </Panel>
        </aside>
      </div>

      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
