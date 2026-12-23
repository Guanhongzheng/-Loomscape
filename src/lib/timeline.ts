import type { Asset, AssetKind } from './assets';
import type { ChatSummary } from './chats';
import type { ProjectKind, ProjectSummary } from './projects';
import { KIND_LABEL } from './workbenches';

export type TimelineFilter = 'all' | 'work' | 'chat' | 'asset';

export type TimelineItem = {
  id: string;
  source: 'project' | 'chat' | 'asset';
  filter: Exclude<TimelineFilter, 'all'>;
  /** A project kind, `chat`, or an asset kind. */
  kind: ProjectKind | 'chat' | AssetKind;
  title: string;
  summary: string;
  timestamp: number;
  href?: string;
  previewAssetId?: string;
  /** Project that owns this asset; linked assets nest under the project in "all". */
  projectId?: string;
  assetCount?: number;
  /** The local project was imported from another creator's shared space. */
  shared?: boolean;
  meta: string;
};

export type TimelineGroup = {
  key: string;
  label: string;
  items: TimelineItem[];
};

function assetLabel(kind: AssetKind): string {
  if (kind === 'image') return '图像';
  if (kind === 'audio') return '声音';
  if (kind === 'video') return '影像';
  return '文件';
}

function assetSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Flattens the three local archives into one chronological stream. Nothing
 * here reads a project payload or a chat transcript; the page only needs the
 * summary records and lightweight asset metadata.
 */
export function buildTimeline(input: {
  projects: ProjectSummary[];
  chats: ChatSummary[];
  assets: Asset[];
}): TimelineItem[] {
  const projectById = new Map(input.projects.map((project) => [project.id, project]));
  const assetsByProject = new Map<string, Asset[]>();
  for (const asset of input.assets) {
    if (!asset.projectId) continue;
    const rows = assetsByProject.get(asset.projectId);
    if (rows) rows.push(asset);
    else assetsByProject.set(asset.projectId, [asset]);
  }
  const items: TimelineItem[] = [];

  for (const project of input.projects) {
    const linked = assetsByProject.get(project.id) ?? [];
    const newestImage = linked
      .filter((asset) => asset.kind === 'image')
      .reduce<Asset | undefined>(
        (newest, asset) => (!newest || asset.createdAt > newest.createdAt ? asset : newest),
        undefined,
      );
    items.push({
      id: project.id,
      source: 'project',
      filter: 'work',
      kind: project.kind,
      title: project.title,
      summary: project.summary || '还没有摘要',
      timestamp: project.updatedAt,
      href: `/studio/timeline/${project.id}`,
      previewAssetId: newestImage?.id,
      assetCount: linked.length || undefined,
      shared: Boolean(project.shared),
      meta: KIND_LABEL[project.kind] ?? project.kind,
    });
  }

  for (const chat of input.chats) {
    items.push({
      id: chat.id,
      source: 'chat',
      filter: 'chat',
      kind: 'chat',
      title: chat.title,
      summary: `${chat.turns} 轮对话`,
      timestamp: chat.updatedAt,
      href: '/studio/chat',
      meta: '对话',
    });
  }

  for (const asset of input.assets) {
    const project = asset.projectId ? projectById.get(asset.projectId) : undefined;
    items.push({
      id: asset.id,
      source: 'asset',
      filter: 'asset',
      kind: asset.kind,
      title: asset.title,
      summary: `${assetLabel(asset.kind)} · ${assetSize(asset.size)}`,
      timestamp: asset.createdAt,
      href: project ? `/studio/timeline/${project.id}` : undefined,
      previewAssetId: asset.kind === 'image' ? asset.id : undefined,
      projectId: project?.id,
      meta: assetLabel(asset.kind),
    });
  }

  return items.sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * "全部" shows project rows, not the same project plus every child asset.
 * Linked assets remain addressable in the 素材 filter and in project details.
 */
export function filterTimelineItems(
  items: TimelineItem[],
  filter: TimelineFilter,
): TimelineItem[] {
  if (filter === 'all') {
    return items.filter((item) => !(item.source === 'asset' && item.projectId));
  }
  if (filter === 'work') return items.filter((item) => item.filter === 'work');
  if (filter === 'chat') return items.filter((item) => item.filter === 'chat');
  return items.filter((item) => item.filter === 'asset');
}

export function groupTimeline(
  items: TimelineItem[],
  now = new Date(),
): TimelineGroup[] {
  const groups = new Map<string, TimelineItem[]>();
  for (const item of items) {
    const date = new Date(item.timestamp);
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    const rows = groups.get(key);
    if (rows) rows.push(item);
    else groups.set(key, [item]);
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Array.from(groups.entries()).map(([key, rows]) => {
    const first = rows[0];
    const date = new Date(first.timestamp);
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const delta = Math.round((today - day) / 86_400_000);
    const label =
      delta === 0
        ? '今天'
        : delta === 1
          ? '昨天'
          : date.toLocaleDateString('zh-CN', {
              year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
              month: 'long',
              day: 'numeric',
            });
    return { key, label, items: rows };
  });
}
