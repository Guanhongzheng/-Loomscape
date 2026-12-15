import { describe, expect, it } from 'vitest';
import {
  buildChartFromTable,
  buildContextBlock,
  collectImageTargets,
  contextSummary,
  flattenTargets,
  targetCapabilities,
  targetHasText,
  type CursorTarget,
} from './context';

function target(overrides: Partial<CursorTarget> & Pick<CursorTarget, 'id' | 'kind' | 'text'>) {
  const label = overrides.label ?? overrides.id;
  return {
    label,
    snippet: overrides.text.slice(0, 50),
    ...overrides,
  } satisfies CursorTarget;
}

describe('context targets', () => {
  it('flattens regions while preserving target order and removing duplicates', () => {
    const inside = target({ id: 'a', kind: 'text', text: 'inside' });
    const duplicate = target({ id: 'a', kind: 'text', text: 'inside duplicate' });
    const other = target({ id: 'b', kind: 'text', text: 'outside' });
    const region = target({
      id: 'region',
      kind: 'region',
      text: 'region text',
      items: [inside, duplicate, other],
    });
    expect(flattenTargets([region, other]).map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('deduplicates images by source and caps them at four', () => {
    const images = Array.from({ length: 6 }, (_, index) =>
      target({ id: `i${index}`, kind: 'image', text: '', src: `https://example.com/${index}.png` }),
    );
    images.push(target({ id: 'dup', kind: 'image', text: '', src: 'https://example.com/0.png' }));
    const region = target({ id: 'region', kind: 'region', text: '', items: images });
    expect(collectImageTargets([region])).toHaveLength(4);
    expect(collectImageTargets([region]).every((item) => item.kind === 'image')).toBe(true);
  });

  it('derives capabilities from flattened text, images and tables', () => {
    const text = target({ id: 't', kind: 'text', text: 'hello' });
    const emptyText = target({ id: 'empty', kind: 'text', text: '   ' });
    const table = target({
      id: 'table',
      kind: 'table',
      text: 'A  B\n1  2',
      table: { headers: ['A', 'B'], rows: [['1', '2']] },
    });
    const image = target({ id: 'img', kind: 'image', text: '', src: 'https://example.com/a.png' });
    const caps = targetCapabilities([text, emptyText, table, image, image]);
    expect(caps.flat).toHaveLength(4);
    expect(caps.textTargets.map((item) => item.id)).toEqual(['t', 'table']);
    expect(caps.images).toHaveLength(1);
    expect(caps.hasText).toBe(true);
    expect(caps.hasImage).toBe(true);
    expect(caps.hasTable).toBe(true);
    expect(caps.multiple).toBe(true);
    expect(targetHasText(emptyText)).toBe(false);
  });

  it('builds a numbered data block and a concise summary', () => {
    const first = target({ id: 'a', kind: 'text', text: '第一段', label: '标题' });
    const second = target({ id: 'b', kind: 'image', text: 'alt', label: '配图' });
    expect(buildContextBlock([first, second])).toBe(
      '[1] 文本「标题」\n第一段\n\n[2] 图片「配图」\nalt',
    );
    expect(contextSummary([first, second])).toBe('文本「标题」、图片「配图」');
  });

  it('limits the context block to the requested character budget', () => {
    const long = target({ id: 'long', kind: 'text', text: 'a'.repeat(200) });
    const block = buildContextBlock([long], 50);
    expect(block).toHaveLength(50);
    expect(block.endsWith('…')).toBe(true);
  });
});

describe('table to chart conversion', () => {
  it('picks the numeric column and preserves labels', () => {
    const chart = buildChartFromTable(
      {
        headers: ['月份', '收入', '增长'],
        rows: [
          ['一月', '1,200', '12%'],
          ['二月', '¥1,800', '15%'],
          ['三月', '900', '10%'],
        ],
      },
      '季度报表',
    );
    expect(chart).not.toBeNull();
    expect(chart?.title).toBe('季度报表 · 收入');
    expect(chart?.labels).toEqual(['一月', '二月', '三月']);
    expect(chart?.values).toEqual([1200, 1800, 900]);
  });

  it('marks percentage columns with a unit', () => {
    const chart = buildChartFromTable(
      {
        headers: ['项目', '占比'],
        rows: [
          ['文本', '40%'],
          ['图像', '60%'],
        ],
      },
      '占比',
    );
    expect(chart?.unit).toBe('%');
    expect(chart?.values).toEqual([40, 60]);
  });

  it('returns null when no numeric column exists', () => {
    expect(
      buildChartFromTable(
        { headers: ['项目', '说明'], rows: [['文本', '可以做很多事']] },
        '说明',
      ),
    ).toBeNull();
    expect(buildChartFromTable(undefined, '空')).toBeNull();
  });
});
