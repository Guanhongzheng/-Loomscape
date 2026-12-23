'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, FolderKanban, Loader2, Plus, RefreshCw, Share2 } from 'lucide-react';
import { AuthDialog } from '@/components/intro/auth-dialog';
import { Button } from '@/components/ui/button';
import { Select, Textarea } from '@/components/ui/field';
import { InPlaceExpand } from '@/components/ui/in-place-expand';
import { WorkbenchHeader } from '@/components/studio/workbench';
import { SharedPostCard } from '@/components/studio/shared-post-card';
import { SharedWorkCard } from '@/components/studio/shared-work-card';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { usePreferences } from '@/lib/preferences-store';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/cn';
import { describeError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase';
import {
  getProject,
  listProjectSummaries,
  relativeTime,
  type ProjectSummary,
} from '@/lib/projects';
import {
  addSharedWorkToLibrary,
  listCloudSharedWorks,
  removeCloudSharedWork,
  shareCloudWork,
  type SharedWork,
} from '@/lib/shared-works';
import {
  createCloudPost,
  deleteCloudPost,
  listCloudPosts,
  updateCloudPost,
  type SharedPost,
} from '@/lib/shared-posts';
import { KIND_LABEL } from '@/lib/workbenches';

export function SharedSpace() {
  const { user, ready, cloudConfigured, hydrate } = useAuth();
  const localOnly = usePreferences((state) => state.localOnly);
  const prefsReady = usePreferences((state) => state.ready);

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [shared, setShared] = useState<SharedWork[]>([]);
  const [posts, setPosts] = useState<SharedPost[]>([]);
  const [postDraft, setPostDraft] = useState('');
  const [postWorkId, setPostWorkId] = useState('');
  const [postBusy, setPostBusy] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [myWorksOpen, setMyWorksOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [busyProject, setBusyProject] = useState('');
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
      const [localProjects, cloudWorks] = await Promise.all([
        listProjectSummaries(cloudUser.id),
        listCloudSharedWorks(client, { limit: 80 }),
      ]);
      setProjects(localProjects);
      setShared(cloudWorks);
      try {
        setPosts(await listCloudPosts(client, { limit: 60 }));
        setError('');
      } catch (postError) {
        setPosts([]);
        setError(describeError(postError));
      }
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setLoading(false);
    }
  }, [cloudUser]);

  useEffect(() => {
    if (!cloudUser) {
      setProjects([]);
      setShared([]);
      setPosts([]);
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

  const ownShared = useMemo(() => {
    const map = new Map<string, SharedWork>();
    for (const work of shared) {
      if (work.ownerId === cloudUser?.id) map.set(work.sourceProjectId, work);
    }
    return map;
  }, [cloudUser?.id, shared]);

  const shareProject = async (project: ProjectSummary) => {
    if (!cloudUser || !cloudConfigured) return;
    const client = getSupabase();
    if (!client) return;
    setBusyProject(project.id);
    try {
      const full = await getProject(project.id);
      if (!full || full.owner !== cloudUser.id) throw new Error('这件作品已经不在这台设备上');
      await shareCloudWork(client, {
        ownerId: cloudUser.id,
        sourceProjectId: full.id,
        kind: full.kind,
        title: full.title,
        summary: full.summary,
        payload: full.payload,
      });
      toast('已分享到共享空间', 'success');
      await refresh();
    } catch (cause) {
      toast(describeError(cause), 'error');
    } finally {
      setBusyProject('');
    }
  };

  const unshareProject = async (projectId: string) => {
    if (!cloudUser) return;
    const client = getSupabase();
    if (!client) return;
    setBusyProject(projectId);
    try {
      await removeCloudSharedWork(client, cloudUser.id, projectId);
      toast('已取消分享', 'success');
      await refresh();
    } catch (cause) {
      toast(describeError(cause), 'error');
    } finally {
      setBusyProject('');
    }
  };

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

  const createPost = async () => {
    if (!cloudUser || postBusy) return;
    const content = postDraft.trim();
    if (!content) return;
    const client = getSupabase();
    if (!client) return;
    setPostBusy(true);
    try {
      let workId: string | null = null;
      if (postWorkId) {
        const existing = ownShared.get(postWorkId);
        if (existing) {
          workId = existing.id;
        } else {
          const full = await getProject(postWorkId);
          if (!full || full.owner !== cloudUser.id) {
            throw new Error('这件作品已经不在这台设备上');
          }
          workId = await shareCloudWork(client, {
            ownerId: cloudUser.id,
            sourceProjectId: full.id,
            kind: full.kind,
            title: full.title,
            summary: full.summary,
            payload: full.payload,
          });
        }
      }
      await createCloudPost(client, {
        ownerId: cloudUser.id,
        content,
        workId,
      });
      setPostDraft('');
      setPostWorkId('');
      setComposerOpen(false);
      toast(workId ? '动态已发布，附带创作已分享' : '动态已发布', 'success');
      await refresh();
    } catch (cause) {
      toast(describeError(cause), 'error');
    } finally {
      setPostBusy(false);
    }
  };

  const savePostContent = async (postId: string, content: string): Promise<boolean> => {
    if (!cloudUser) return false;
    const client = getSupabase();
    if (!client) return false;
    try {
      await updateCloudPost(client, postId, content);
      await refresh();
      toast('动态内容已更新', 'success');
      return true;
    } catch (cause) {
      toast(describeError(cause), 'error');
      return false;
    }
  };

  const removePost = async (postId: string) => {
    if (!cloudUser) return;
    const client = getSupabase();
    if (!client) return;
    const ok = await confirmDialog({
      title: '删除动态',
      description: '删除这条动态？此操作不可撤销。',
      confirmLabel: '删除',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteCloudPost(client, postId);
      toast('动态已删除', 'success');
      await refresh();
    } catch (cause) {
      toast(describeError(cause), 'error');
    }
  };

  const myWorksList =
    projects.length === 0 ? (
      <p className="text-small leading-relaxed text-muted">
        还没有可分享的作品，先在创作页保存一件。
      </p>
    ) : (
      <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {projects.map((project) => {
          const sharedWork = ownShared.get(project.id);
          const busy = busyProject === project.id;
          return (
            <li
              key={project.id}
              className="rounded-card border border-white/55 bg-white/30 px-4 py-3 backdrop-blur-md"
            >
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 rounded-full border border-white/55 bg-white/40 px-2 py-0.5 text-micro text-muted/75">
                      {KIND_LABEL[project.kind] ?? project.kind}
                    </span>
                    <Link
                      href={`/studio/timeline/${project.id}`}
                      className="min-w-0 truncate text-body font-medium text-ink hover:text-[rgb(var(--accent))]"
                    >
                      {project.title}
                    </Link>
                  </div>
                  <p className="mt-1 line-clamp-2 text-meta leading-relaxed text-muted/80">
                    {project.summary || '还没有摘要'}
                  </p>
                  <p className="mt-1 text-micro text-muted/55">
                    更新于 {relativeTime(project.updatedAt)}
                    {sharedWork ? ' · 已分享' : ''}
                  </p>
                </div>
                <Button
                  variant={sharedWork ? 'ghost' : 'soft'}
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    sharedWork ? void unshareProject(project.id) : void shareProject(project)
                  }
                >
                  {busy ? <Loader2 size={12} className="animate-spin" /> : null}
                  {sharedWork ? '取消分享' : '分享到空间'}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    );

  const header = <WorkbenchHeader index="06" title="共享空间" />;

  if (!prefsReady || !ready) {
    return (
      <div data-shared-space className="flex h-full min-h-0 flex-col">
        {header}
        <p className="flex items-center gap-2 text-small text-muted">
          <Loader2 size={14} className="animate-spin" />
          正在读取共享空间…
        </p>
      </div>
    );
  }

  if (localOnly) {
    return (
      <div data-shared-space className="flex h-full min-h-0 flex-col">
        {header}
        <p className="text-small text-muted">
          纯本机模式已暂停云端共享。
          <Link href="/studio/settings#local-mode" className="ml-1 text-[rgb(var(--accent))] hover:underline">
            前往设置
          </Link>
        </p>
      </div>
    );
  }

  if (!cloudUser) {
    return (
      <div data-shared-space className="flex h-full min-h-0 flex-col">
        {header}
        <div className="rounded-card bg-[rgb(var(--surface))] p-6 shadow-[var(--shadow-neu)]">
          <div className="flex items-center gap-2 text-section font-medium text-ink">
            <Share2 size={16} />
            登录云端账号后分享作品
          </div>
          <p className="mt-2 text-small leading-relaxed text-muted">
            共享空间使用云端账号；访客数据仍只保存在这台设备。
          </p>
          <div className="mt-4">
            <Button variant="primary" size="sm" onClick={() => setAuthOpen(true)}>
              登录 / 注册云端账号
            </Button>
          </div>
        </div>
        <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} allowGuest={false} />
      </div>
    );
  }

  return (
    <div data-shared-space className="flex h-full min-h-0 flex-col">
      {header}
      {error ? (
        <div className="mb-4 flex shrink-0 flex-wrap items-center gap-2 rounded-card border border-[#e9c9c2] bg-[#f7eae6]/80 px-4 py-3 text-small text-[#8c3b32]">
          <span className="min-w-0 flex-1">{error}</span>
          <Button variant="ghost" size="sm" onClick={() => void refresh()}>
            重试
          </Button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="mb-5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              aria-expanded={composerOpen}
              aria-controls="shared-post-composer"
              onClick={() => {
                setMyWorksOpen(false);
                setComposerOpen((open) => !open);
              }}
            >
              <Plus size={13} />
              新建动态
              <ChevronDown
                size={13}
                className={cn('transition-transform duration-300', composerOpen && 'rotate-180')}
              />
            </Button>
            <Button
              variant="soft"
              size="sm"
              aria-expanded={myWorksOpen}
              aria-controls="shared-my-works"
              onClick={() => {
                setComposerOpen(false);
                setMyWorksOpen((open) => !open);
              }}
            >
              <FolderKanban size={13} />
              我的作品
              <span className="rounded-full border border-white/55 bg-white/30 px-1.5 py-0.5 text-micro text-muted/80">
                {projects.length} 件
              </span>
              <ChevronDown
                size={13}
                className={cn('transition-transform duration-300', myWorksOpen && 'rotate-180')}
              />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={() => void refresh()}
              disabled={loading}
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : undefined} />
              刷新
            </Button>
          </div>

          <InPlaceExpand open={composerOpen} id="shared-post-composer" className="mt-3">
            <div className="neu rounded-card p-5 md:p-6">
              <div className="space-y-3">
                <Textarea
                  autoFocus
                  rows={3}
                  value={postDraft}
                  maxLength={2000}
                  onChange={(event) => setPostDraft(event.target.value)}
                  placeholder="分享一条动态…"
                  aria-label="动态内容"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={postWorkId}
                    onChange={(event) => setPostWorkId(event.target.value)}
                    aria-label="附带创作内容"
                    className="min-w-[220px] flex-1"
                  >
                    <option value="">不附带创作内容</option>
                    {projects.map((project) => (
                      <option key={project.id} value={project.id}>
                        附带创作：{project.title}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={postBusy || !postDraft.trim()}
                    onClick={() => void createPost()}
                  >
                    {postBusy ? <Loader2 size={12} className="animate-spin" /> : null}
                    发布动态
                  </Button>
                </div>
              </div>
            </div>
          </InPlaceExpand>
          <InPlaceExpand open={myWorksOpen} id="shared-my-works" className="mt-3">
            <div className="neu rounded-card p-5 md:p-6">{myWorksList}</div>
          </InPlaceExpand>
        </div>

        <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-section font-medium text-ink">空间动态</h2>
              <span className="text-meta text-muted/65">{posts.length} 条</span>
            </div>
            {posts.length === 0 ? (
              <p className="text-small leading-relaxed text-muted">
                还没有动态，发布第一条吧。
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {posts.map((post) => {
                  const own = post.ownerId === cloudUser.id;
                  return (
                    <SharedPostCard
                      key={post.id}
                      post={post}
                      own={own}
                      workImported={Boolean(post.work && importedIds.has(post.work.id))}
                      workBusy={Boolean(post.work && busyWork === post.work.id)}
                      onSaveContent={(content) => savePostContent(post.id, content)}
                      onAddWork={
                        !own && post.work ? () => void addWork(post.work as SharedWork) : undefined
                      }
                      onDelete={own ? () => void removePost(post.id) : undefined}
                    />
                  );
                })}
              </div>
            )}
        </section>

        <section className="mt-6">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-section font-medium text-ink">共享作品</h2>
            <span className="text-meta text-muted/65">{shared.length} 件</span>
          </div>
          {shared.length === 0 ? (
            <p className="text-small leading-relaxed text-muted">
              还没有共享作品。分享一件，或让好友先分享。
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {shared.map((work) => {
                const own = work.ownerId === cloudUser.id;
                return (
                  <SharedWorkCard
                    key={work.id}
                    work={work}
                    ownerHref={
                      own || !work.ownerUid
                        ? undefined
                        : `/studio/social/friend/${work.ownerUid}`
                    }
                    imported={importedIds.has(work.id)}
                    busy={busyWork === work.id || busyProject === work.sourceProjectId}
                    onAdd={own ? undefined : () => void addWork(work)}
                    onRemove={own ? () => void unshareProject(work.sourceProjectId) : undefined}
                  />
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
