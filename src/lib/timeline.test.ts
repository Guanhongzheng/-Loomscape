import { describe, expect, it } from 'vitest';
import { buildTimeline, filterTimelineItems, groupTimeline } from '@/lib/timeline';
import type { ProjectSummary } from '@/lib/projects';
import type { ChatSummary } from '@/lib/chats';
import type { Asset } from '@/lib/assets';

const project = (patch: Partial<ProjectSummary> = {}): ProjectSummary => ({
  id: 'p1',
  owner: 'u',
  kind: 'text',
  title: '夜书店',
  summary: '开场',
  createdAt: 1,
  updatedAt: 100,
  ...patch,
});

const chat = (patch: Partial<ChatSummary> = {}): ChatSummary => ({
  id: 'c1',
  title: '夜书店几点关门',
  updatedAt: 200,
  turns: 2,
  ...patch,
});

const asset = (patch: Partial<Asset> = {}): Asset => ({
  id: 'a1',
  owner: 'u',
  kind: 'image',
  mime: 'image/png',
  title: '夜色',
  size: 2048,
  createdAt: 300,
  ...patch,
});

describe('timeline', () => {
  it('merges projects, chats and assets into one descending stream', () => {
    const items = buildTimeline({
      projects: [project()],
      chats: [chat()],
      assets: [asset({ projectId: 'p1' })],
    });

    expect(items.map((item) => item.source)).toEqual(['asset', 'chat', 'project']);
    expect(items[0]).toMatchObject({
      href: '/studio/timeline/p1',
      previewAssetId: 'a1',
      meta: '图像',
    });
    expect(items[1].href).toBe('/studio/chat');
    expect(items[2]).toMatchObject({
      href: '/studio/timeline/p1',
      meta: '文本',
      previewAssetId: 'a1',
      assetCount: 1,
    });
  });

  it('marks imported shared works on the timeline', () => {
    const items = buildTimeline({
      projects: [
        project({
          shared: { workId: 'w1', ownerUid: 'OTHER', ownerHandle: '阿织', sharedAt: 5 },
        }),
      ],
      chats: [],
      assets: [],
    });
    expect(items[0].shared).toBe(true);
  });

  it('nests linked assets under projects in the all view but keeps them filterable', () => {
    const items = buildTimeline({
      projects: [project()],
      chats: [chat()],
      assets: [asset({ projectId: 'p1' })],
    });
    expect(filterTimelineItems(items, 'all').map((item) => item.source)).toEqual([
      'chat',
      'project',
    ]);
    expect(filterTimelineItems(items, 'asset').map((item) => item.id)).toEqual(['a1']);
    expect(filterTimelineItems(items, 'work').map((item) => item.id)).toEqual(['p1']);
  });

  it('keeps asset-only records without inventing a project link', () => {
    const items = buildTimeline({ projects: [], chats: [], assets: [asset()] });
    expect(items).toHaveLength(1);
    expect(items[0].href).toBeUndefined();
    expect(items[0].previewAssetId).toBe('a1');
  });

  it('groups dates with today/yesterday labels', () => {
    const now = new Date(2026, 11, 19, 12, 0, 0);
    const groups = groupTimeline(
      [
        { ...project(), timestamp: new Date(2026, 11, 19, 9).getTime() },
        { ...project({ id: 'p2' }), timestamp: new Date(2026, 11, 18, 9).getTime() },
        { ...project({ id: 'p3' }), timestamp: new Date(2026, 11, 10, 9).getTime() },
      ].map((item) => ({
        id: item.id,
        source: 'project' as const,
        filter: 'work' as const,
        kind: 'text' as const,
        title: item.title,
        summary: item.summary,
        timestamp: item.timestamp,
        meta: '文本',
      })),
      now,
    );
    expect(groups.map((group) => group.label)).toEqual(['今天', '昨天', '12月10日']);
  });
});
