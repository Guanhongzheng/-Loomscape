'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  Clapperboard,
  FileText,
  History,
  Image as ImageIcon,
  MessagesSquare,
  Mic,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react';
import { EmptyState, WorkbenchHeader } from '@/components/studio/workbench';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { SpotlightRing } from '@/components/ui/spotlight';
import { AssetImage } from '@/components/asset-image';
import { useAuth } from '@/lib/auth';
import { listAssets, type AssetKind } from '@/lib/assets';
import { listChats, type ChatSummary } from '@/lib/chats';
import { listProjectSummaries, relativeTime, type ProjectKind, type ProjectSummary } from '@/lib/projects';
import {
  buildTimeline,
  filterTimelineItems,
  groupTimeline,
  type TimelineFilter,
  type TimelineItem,
} from '@/lib/timeline';
import { cn } from '@/lib/cn';

const PROJECT_ICONS: Record<ProjectKind, LucideIcon> = {
  text: FileText,
  image: ImageIcon,
  video: Clapperboard,
  voice: Mic,
  story: BookOpen,
};

const ASSET_ICONS: Record<AssetKind, LucideIcon> = {
  image: ImageIcon,
  audio: AudioLines,
  video: Clapperboard,
  file: FileText,
};

const FILTERS: Array<{ value: TimelineFilter; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'work', label: '作品' },
  { value: 'chat', label: '对话' },
  { value: 'asset', label: '素材' },
];

function itemIcon(item: TimelineItem) {
  if (item.source === 'project') return PROJECT_ICONS[item.kind as ProjectKind] ?? FileText;
  if (item.source === 'chat') return MessagesSquare;
  return ASSET_ICONS[item.kind as AssetKind] ?? FileText;
}

export default function TimelinePage() {
  const { user, ready } = useAuth();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [assets, setAssets] = useState<Awaited<ReturnType<typeof listAssets>>>([]);
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [projectRows, chatRows, assetRows] = await Promise.all([
        listProjectSummaries(user.id),
        listChats(user.id),
        listAssets(user.id),
      ]);
      setProjects(projectRows);
      setChats(chatRows);
      setAssets(assetRows);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!ready) return;
    void load();
  }, [load, ready]);

  const items = useMemo(
    () => buildTimeline({ projects, chats, assets }),
    [projects, chats, assets],
  );
  const visible = useMemo(() => filterTimelineItems(items, filter), [filter, items]);
  const groups = useMemo(() => groupTimeline(visible), [visible]);
  const counts = useMemo(
    () => ({
      all: filterTimelineItems(items, 'all').length,
      work: filterTimelineItems(items, 'work').length,
      chat: filterTimelineItems(items, 'chat').length,
      asset: filterTimelineItems(items, 'asset').length,
    }),
    [items],
  );

  return (
    <div data-timeline="" data-timeline-ready={loading ? undefined : 'true'}>
      <WorkbenchHeader
        index="05"
        title="时间线"
        description="作品、对话与素材按时间汇成一条线；这些内容全部来自这台设备。"
        actions={
          <Button variant="soft" size="sm" onClick={() => void load()} disabled={loading || !user}>
            <RefreshCw size={12} className={loading ? 'animate-spin' : undefined} />
            刷新
          </Button>
        }
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              aria-pressed={filter === item.value}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-meta transition-colors',
                filter === item.value
                  ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent))] text-[rgb(var(--surface))]'
                  : 'border-white/55 bg-white/25 text-muted hover:text-ink',
              )}
            >
              {item.label} {counts[item.value]}
            </button>
          ))}
        </div>
        <span className="flex items-center gap-1.5 text-meta text-muted/60">
          <History size={12} />
          本机记录 · {visible.length} 条
        </span>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="skeleton h-[74px] rounded-card" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          title={filter === 'all' ? '时间线还是空的' : '这个分类里还没有记录'}
          description="创作、对话或保存素材后，它们会按时间出现在这里。"
          action={
            <ButtonLink href="/studio/create" variant="primary" size="sm">
              去创作
            </ButtonLink>
          }
        />
      ) : (
        <div className="space-y-7">
          {groups.map((group) => (
            <section key={group.key}>
              <div className="mb-3 flex items-center gap-3">
                <h2 className="text-small font-medium text-muted/80">
                  {group.label}
                </h2>
                <span className="h-px flex-1 bg-[rgb(var(--line))]/55" />
                <span className="text-meta text-muted/50">{group.items.length}</span>
              </div>

              <ol className="relative ml-4 space-y-2.5 border-l border-white/45 pl-5">
                {group.items.map((item) => {
                  const Icon = itemIcon(item);
                  const content = (
                    <>
                      {item.previewAssetId ? (
                        <AssetImage
                          assetId={item.previewAssetId}
                          alt={item.title}
                          className="h-12 w-12 shrink-0 rounded-control object-cover"
                        />
                      ) : (
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control border border-white/45 bg-white/25 text-[rgb(var(--copper))]">
                          <Icon size={15} strokeWidth={1.7} />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="min-w-0 truncate text-body font-medium text-ink">
                            {item.title}
                          </span>
                          <span className="ml-auto shrink-0 text-micro text-muted/55">
                            {item.meta}
                            {item.assetCount ? ` · ${item.assetCount} 个素材` : ''}
                          </span>
                        </span>
                        <span className="mt-1 block line-clamp-2 text-meta leading-relaxed text-muted/80">
                          {item.summary}
                        </span>
                        <span className="mt-1.5 block text-meta text-muted/60">
                          {relativeTime(item.timestamp)}
                        </span>
                      </span>
                      {item.href ? (
                        <span className="mt-1 shrink-0 text-muted/40 transition-colors group-hover:text-[rgb(var(--accent))]">
                          <ArrowRight size={14} aria-hidden />
                        </span>
                      ) : null}
                      <SpotlightRing />
                    </>
                  );
                  const rowClass =
                    'group flex items-start gap-3 rounded-card border border-white/50 bg-white/25 px-4 py-3 backdrop-blur-md transition-colors hover:bg-white/35';
                  const rowProps = { 'data-spotlight': '' } as const;
                  return (
                    <li
                      key={`${item.source}:${item.id}`}
                      className="render-lazy relative"
                    >
                      <span className="absolute -left-[25px] top-[18px] h-2 w-2 rounded-full bg-[rgb(var(--accent))] ring-4 ring-[rgb(var(--paper))]" />
                      {item.href ? (
                        <Link href={item.href} className={rowClass} {...rowProps}>
                          {content}
                        </Link>
                      ) : (
                        <div className={rowClass} {...rowProps}>
                          {content}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
