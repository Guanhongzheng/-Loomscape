import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CursorCommandPalette } from './command-palette';

describe('CursorCommandPalette', () => {
  it('renders the shared command registry with a search field', () => {
    const html = renderToStaticMarkup(
      createElement(CursorCommandPalette, {
        open: true,
        onClose: () => undefined,
        onCommand: () => undefined,
      }),
    );
    expect(html).toContain('AI 光标命令');
    expect(html).toContain('搜索光标命令');
    expect(html).toContain('光标记忆');
    expect(html).toContain('时间线');
  });
});
