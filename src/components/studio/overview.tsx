'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Cpu,
  Frame,
  HardDrive,
  MessagesSquare,
  PenLine,
  Plus,
  type LucideIcon,
} from 'lucide-react';
import { profileDisplayName, useAuth } from '@/lib/auth';
import { useStudioTitle } from '@/lib/studio-title';
import { listChats, type ChatSummary } from '@/lib/chats';
import { listMemories } from '@/lib/memory';
import {
  listProjectSummaries,
  relativeTime,
  type ProjectSummary,
} from '@/lib/projects';
import { useMounted } from '@/hooks/use-mounted';
import { EmptyState } from '@/components/studio/workbench';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { SpotlightRing } from '@/components/ui/spotlight';
import { KIND_HREF, KIND_LABEL } from '@/lib/workbenches';
import { writeCursorHandoff, type CursorHandoffTab } from '@/lib/cursor/handoff';
import { cn } from '@/lib/cn';
import {
  ALL_LOCAL_MODELS,
  findModel,
  formatBytes,
  useEngines,
  useModelRuntime,
} from '@/lib/engines';
import { backendLabel, scanModelCache, type CacheStats } from '@/lib/local-runtime';
import { channelReady, needsVaultUnlock, useEndpoints } from '@/lib/endpoint-store';
import { storageUsage, type StorageUsage } from '@/lib/storage';
import { summariseOverview } from '@/lib/overview';

type OverviewData = {
  projects: ProjectSummary[];
  chats: ChatSummary[];
  memories: number;
  cache: Record<string, CacheStats>;
  usage: StorageUsage | null;
};

const EMPTY: OverviewData = { projects: [], chats: [], memories: 0, cache: {}, usage: null };

type QuickTool = {
  id: 'text' | 'image' | 'story' | 'chat';
  label: string;
  href: string;
  handoff: CursorHandoffTab;
  icon: LucideIcon;
};

const QUICK_TOOLS: QuickTool[] = [
  { id: 'text', label: '文本', href: '/studio/create?tab=text', handoff: 'text', icon: PenLine },
  { id: 'image', label: '图像', href: '/studio/create?tab=image', handoff: 'image', icon: Frame },
  { id: 'story', label: '故事', href: '/studio/create?tab=story', handoff: 'story', icon: BookOpen },
  { id: 'chat', label: '对话', href: '/studio/chat', handoff: 'chat', icon: MessagesSquare },
];

/**
 * The overview is the one screen that can answer "what do I have here?".
 * Shortcut tiles alone made it a menu; the cards below read the local library,
 * engine, cache and conversations so the page is different every time it is
 * opened and every link has a next action.
 */
export function StudioOverview() {
  const { user } = useAuth();
  const mounted = useMounted();
  const router = useRouter();
  const [data, setData] = useState<OverviewData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [quickIdea, setQuickIdea] = useState('');
  const [quickToolId, setQuickToolId] = useState<QuickTool['id']>('text');
  const quickTool = QUICK_TOOLS.find((tool) => tool.id === quickToolId) ?? QUICK_TOOLS[0];

  const prefs = useEngines((state) => state.prefs);
  const residents = useModelRuntime((state) => state.residents);
  const endpoints = useEndpoints((state) => state.endpoints);
  const health = useEndpoints((state) => state.health);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    let alive = true;
    void (async () => {
      const [projects, chats, memories, cache, usage] = await Promise.all([
        listProjectSummaries(user.id),
        listChats(user.id),
        listMemories(user.id),
        scanModelCache(ALL_LOCAL_MODELS),
        storageUsage(),
      ]);
      if (!alive) return;
      setData({ projects, chats, memories: memories.length, cache, usage });
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
    // A model load changes the cache totals; a new project/chat remounts this
    // page anyway. Re-reading on resident count keeps the state card honest.
  }, [user, residents.length]);

  const summary = useMemo(() => summariseOverview(data), [data]);
  const latest = summary.latest;

  const textModel = findModel(prefs.textModelId);
  const textResident = residents.find((row) => row.task === 'text');
  const sealed = needsVaultUnlock({ endpoints, health }, 'text');
  const cloudReady = channelReady({ endpoints, health }, 'text');
  const engine =
    prefs.textMode === 'local'
      ? {
          label: textModel?.label ?? '未选择模型',
          note: textResident ? `已加载 · ${backendLabel(textResident.backend)}` : '未加载',
        }
      : sealed
        ? { label: '密钥保险箱已锁定', note: '去设置解锁' }
        : cloudReady
          ? { label: endpoints.text.model, note: '云端已连接' }
          : { label: '未配置模型', note: '去设置选择模型' };

  const hour = mounted ? new Date().getHours() : 9;
  const greeting = hour < 6 ? '夜深了' : hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好';
  const today = mounted
    ? new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })
    : '';
  const storagePercent = Math.round(summary.storageRatio * 100);
  const pageTitle = `${greeting}${user ? `，${profileDisplayName(user)}` : ''}`;
  const setStudioTitle = useStudioTitle((state) => state.setTitle);

  useEffect(() => {
    setStudioTitle(pageTitle);
    return () => setStudioTitle('');
  }, [pageTitle, setStudioTitle]);

  const startQuick = () => {
    const prompt = quickIdea.trim();
    if (!prompt) return;
    writeCursorHandoff({
      tab: quickTool.handoff,
      prompt,
      title: prompt.slice(0, 48),
    });
    setQuickIdea('');
    router.push(quickTool.href);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-5 flex shrink-0 flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-meta text-muted/75">
            {today || '\u00a0'}
          </div>
          <h1 className="sr-only">
            {pageTitle}
          </h1>
          <p className="mt-1.5 text-small text-muted">
            从上次停下的地方继续，或开一条新的线。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-meta text-muted/70">
            {summary.projectCount} 件作品 · {summary.chatCount} 个对话
          </span>
          <ButtonLink href="/studio/create" variant="primary" size="sm" data-overview-action="new">
            <Plus size={13} strokeWidth={2} />
            新建创作
          </ButtonLink>
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-1 gap-5 xl:grid-cols-12">
        <section
          data-overview="continue"
          data-spotlight=""
          className="neu relative flex min-h-[280px] flex-col overflow-hidden rounded-card p-5 md:p-6 xl:col-span-7"
        >
          <div className="relative flex items-start justify-between gap-4">
            <span className="text-meta font-medium text-muted/80">
              {latest ? '继续上次' : '快速开始'}
            </span>
            {latest ? (
              <span className="flex items-center gap-1.5">
                {latest.shared ? (
                  <span className="rounded-full border border-[rgb(var(--accent))]/30 bg-[rgb(var(--accent))]/10 px-2 py-1 text-meta text-[rgb(var(--accent))]">
                    共享
                  </span>
                ) : null}
                <span className="rounded-full border border-white/55 bg-white/25 px-2.5 py-1 text-meta text-muted">
                  {KIND_LABEL[latest.kind]}
                </span>
              </span>
            ) : null}
          </div>

          {latest ? (
            <>
              <h2 className="relative mt-4 max-w-[32ch] font-serif text-display leading-tight text-ink">
                {latest.title}
              </h2>
              <p className="relative mt-2 line-clamp-2 max-w-[48ch] text-body leading-relaxed text-muted">
                {latest.summary || '这件作品还没有摘要，打开工作台继续。'}
              </p>
              <p className="relative mt-3 text-meta text-muted/75">
                更新于 {relativeTime(latest.updatedAt)}
              </p>
              <div className="relative mt-auto flex flex-wrap items-center gap-3 pt-7">
                <ButtonLink
                  href={KIND_HREF[latest.kind] ?? '/studio/create'}
                  variant="primary"
                  size="sm"
                  data-overview-link="continue"
                >
                  继续编辑
                  <ArrowUpRight size={13} strokeWidth={2} />
                </ButtonLink>
                <span className="text-meta text-muted/65">共 {summary.projectCount} 件作品</span>
              </div>
            </>
          ) : (
            <div className="relative mt-4">
              <h2 className="font-serif text-display leading-tight text-ink">
                从一句话开始
              </h2>
              <p className="mt-2 max-w-[48ch] text-body leading-relaxed text-muted">
                写下想法，选一种工具开始。内容会留在这台设备，之后可以回来继续。
              </p>
              <form
                className="mt-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  startQuick();
                }}
              >
                <label htmlFor="overview-idea" className="sr-only">
                  输入创作想法
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="overview-idea"
                    value={quickIdea}
                    onChange={(event) => setQuickIdea(event.target.value)}
                    placeholder="例如：一家只在夜里营业的书店，写一段开场"
                    maxLength={400}
                    className="h-11 min-w-0 flex-1 rounded-control border border-white/60 bg-white/40 px-4 text-body text-ink outline-none placeholder:text-muted/55 focus:border-white/80"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={!quickIdea.trim()}
                    className="shrink-0"
                  >
                    开始创作
                    <ArrowRight size={14} />
                  </Button>
                </div>
                <div role="group" aria-label="选择工具" className="mt-3 flex flex-wrap gap-1.5">
                  {QUICK_TOOLS.map((tool) => {
                    const Icon = tool.icon;
                    const selected = tool.id === quickToolId;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setQuickToolId(tool.id)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-meta transition-colors',
                          selected
                            ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent))] text-[rgb(var(--surface))]'
                            : 'border-white/55 bg-white/20 text-muted hover:text-ink',
                        )}
                      >
                        <Icon size={13} strokeWidth={1.8} />
                        {tool.label}
                      </button>
                    );
                  })}
                </div>
              </form>
              <div className="relative mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                <Link
                  href="/studio/create"
                  data-overview-link="continue"
                  className="inline-flex items-center gap-1 text-meta text-[rgb(var(--accent))] hover:underline"
                >
                  直接打开创作台
                  <ArrowUpRight size={12} />
                </Link>
                <span className="text-meta text-muted/60">
                  影像、声音等工具可在创作台切换
                </span>
              </div>
            </div>
          )}
          <SpotlightRing />
        </section>

        <section
          data-overview="state"
          data-spotlight=""
          className="neu flex flex-col rounded-card p-5 md:p-6 xl:col-span-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-section font-medium text-ink">本机状态</h2>
            <span className="flex items-center gap-1.5 text-meta text-muted/65">
              <span className="h-1.5 w-1.5 rounded-full bg-[rgb(var(--accent))]" />
              数据留在这台设备
            </span>
          </div>

          <dl className="mt-5 space-y-3.5 border-b border-white/40 pb-5 text-small">
            <StateRow label="文本模型" value={engine.label} note={engine.note} icon={<Cpu size={13} />} />
            <StateRow
              label="本地模型"
              value={loading ? '读取中' : `${summary.cachedModels} 个模型`}
              note={summary.cacheBytes > 0 ? formatBytes(summary.cacheBytes) : '还没有下载'}
              icon={<HardDrive size={13} />}
            />
            <div className="flex items-start justify-between gap-4">
              <dt className="flex shrink-0 items-center gap-1.5 text-muted">
                <HardDrive size={13} />
                本机存储
              </dt>
              <dd className="min-w-0 flex-1 text-right">
                <div className="text-ink/90">
                  {loading
                    ? '读取中'
                    : summary.storageQuota > 0
                      ? `${formatBytes(summary.storageUsed)} / ${formatBytes(summary.storageQuota)}`
                      : '未报告'}
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/35">
                  <div
                    className="h-full rounded-full bg-[rgb(var(--accent))]/70"
                    style={{ width: `${Math.max(storagePercent, summary.storageQuota > 0 ? 2 : 0)}%` }}
                  />
                </div>
                <div className="mt-1 text-meta text-muted/65">
                  {summary.storageQuota > 0 ? `${storagePercent}% 已用` : '浏览器未给出配额'}
                </div>
              </dd>
            </div>
            <StateRow
              label="对话"
              value={loading ? '读取中' : `${summary.chatCount} 个`}
              note={summary.recentChats[0]?.title ?? '还没有对话'}
              icon={<MessagesSquare size={13} />}
            />
          </dl>

          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              { value: summary.projectCount, label: '作品' },
              { value: summary.chatCount, label: '对话' },
              { value: data.memories, label: '记忆' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg border border-[rgb(var(--copper)/0.5)] bg-[rgb(var(--copper)/0.3)] px-2 py-2 text-center"
              >
                <div className="font-serif text-title leading-none text-ink">{stat.value}</div>
                <div className="mt-1 text-meta text-muted/70">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>

          <Link
            href="/studio/settings"
            className="mt-auto inline-flex items-center gap-1.5 pt-5 text-meta text-[rgb(var(--copper))] hover:underline"
          >
            设置与连接
            <ArrowUpRight size={12} strokeWidth={2} />
          </Link>
          <SpotlightRing />
        </section>
      </div>

      <div className="mt-5 grid min-h-0 flex-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section data-overview="recent" className="flex min-h-0 flex-col">
          <div className="mb-4 flex shrink-0 items-baseline justify-between">
            <h2 className="font-serif text-title text-ink">最近作品</h2>
            <span className="text-meta text-muted/65">
              {summary.projectCount > 0 ? `全部 ${summary.projectCount} 件` : '等待第一件作品'}
            </span>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {loading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((index) => (
                <div key={index} className="skeleton h-14 rounded-control" />
              ))}
            </div>
          ) : summary.recentProjects.length === 0 ? (
            <EmptyState
              compact
              title="还没有作品"
              description="保存一次创作后，它会出现在这里，并且只留在这台设备。"
              action={
                <ButtonLink href="/studio/create" variant="outline" size="sm">
                  开始第一件作品
                  <ArrowUpRight size={13} />
                </ButtonLink>
              }
            />
          ) : (
            <div className="neu overflow-hidden rounded-card" data-spotlight="">
              {summary.recentProjects.map((project) => (
                <Link
                  key={project.id}
                  href={KIND_HREF[project.kind] ?? '/studio'}
                  data-project={project.id}
                  className="group flex items-center gap-4 border-b border-white/35 px-5 py-4 transition-colors last:border-0 hover:bg-white/25"
                >
                  <span className="w-12 shrink-0 text-meta text-muted/75">
                    {KIND_LABEL[project.kind]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <div className="truncate text-body text-ink/95">{project.title}</div>
                      {project.shared ? (
                        <span className="shrink-0 rounded-full border border-[rgb(var(--accent))]/30 bg-[rgb(var(--accent))]/10 px-1.5 py-0.5 text-micro text-[rgb(var(--accent))]">
                          共享
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 truncate text-meta text-muted/80">
                      {project.summary || '没有摘要'}
                    </div>
                  </div>
                  <span className="shrink-0 text-meta text-muted/65">
                    {relativeTime(project.updatedAt)}
                  </span>
                  <ArrowUpRight
                    size={13}
                    className="shrink-0 text-muted/30 transition-colors group-hover:text-[rgb(var(--copper))]"
                  />
                </Link>
              ))}
              <SpotlightRing />
            </div>
          )}
          </div>
        </section>

        <aside className="flex min-h-0 flex-col gap-4">
          <section
            data-recent-chats=""
            data-spotlight=""
            className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-card border border-[rgb(var(--copper)/0.55)] bg-[rgb(var(--copper)/0.34)] p-5 shadow-[var(--shadow-neu-sm)] backdrop-blur-xl"
          >
            <div className="flex shrink-0 items-baseline justify-between">
              <h2 className="font-serif text-title text-ink">最近对话</h2>
              <span className="text-meta text-muted/65">
                {summary.chatCount} 个
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {summary.recentChats.length === 0 ? (
              <p className="mt-3 text-meta leading-relaxed text-muted/80">
                还没有保存的对话。在对话页发第一句话，它会出现在这里。
              </p>
            ) : (
              <ul className="mt-3 space-y-1.5">
                {summary.recentChats.map((row) => (
                  <li key={row.id} data-chat={row.id}>
                    <Link
                      href="/studio/chat"
                      className="group flex items-center gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-white/55"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-small text-ink/90">{row.title}</span>
                        <span className="mt-0.5 block text-meta text-muted/65">
                          {relativeTime(row.updatedAt)} · {row.turns} 轮
                        </span>
                      </span>
                      <ArrowUpRight
                        size={12}
                        className="shrink-0 text-muted/35 transition-colors group-hover:text-[rgb(var(--accent))]"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            </div>
            <Link
              href="/studio/chat"
              className="mt-3 inline-flex items-center gap-1 text-meta text-[rgb(var(--accent))] hover:underline"
            >
              打开对话
              <ArrowUpRight size={11} />
            </Link>
            <SpotlightRing />
          </section>

        </aside>
      </div>
    </div>
  );
}

function StateRow({
  label,
  value,
  note,
  icon,
}: {
  label: string;
  value: string;
  note: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="flex shrink-0 items-center gap-1.5 text-muted">
        {icon}
        {label}
      </dt>
      <dd className="min-w-0 text-right">
        <div className="truncate text-small text-ink/90">{value}</div>
        <div className="mt-0.5 truncate text-meta text-muted/65">{note}</div>
      </dd>
    </div>
  );
}
