import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EmptyState, Panel } from '@/components/studio/workbench';

describe('card spotlight markup', () => {
  it('marks Panel and EmptyState with a spotlight ring', () => {
    const panelHtml = renderToStaticMarkup(
      createElement(Panel, { title: '记忆' } as never, '内容'),
    );
    expect(panelHtml).toContain('data-spotlight');
    expect(panelHtml).toContain('spotlight-ring');

    const emptyHtml = renderToStaticMarkup(
      createElement(EmptyState, { title: '空', description: '还没有内容' }),
    );
    expect(emptyHtml).toContain('data-spotlight');
    expect(emptyHtml).toContain('spotlight-ring');
  });
});
