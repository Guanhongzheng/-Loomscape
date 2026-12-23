import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PalettePicker } from '@/components/palette/palette-picker';
import { PALETTES } from '@/lib/palette';

describe('color card picker', () => {
  it('renders one selectable card per palette and marks the current one', () => {
    const html = renderToStaticMarkup(createElement(PalettePicker));

    for (const palette of PALETTES) expect(html).toContain(palette.name);
    expect(html.match(/data-palette-id="/g)).toHaveLength(PALETTES.length);
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="色卡"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toContain('当前使用');
  });
});
