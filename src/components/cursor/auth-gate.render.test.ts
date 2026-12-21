import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CursorAuthGate } from '@/components/cursor/auth-gate';

describe('AI cursor auth gate', () => {
  it('uses the shared login label and points to the guest option', () => {
    const html = renderToStaticMarkup(
      createElement(CursorAuthGate, { ready: true, onLogin: () => undefined }),
    );
    expect(html).toContain('登录');
    expect(html).toContain('以访客身份继续');
    expect(html).not.toContain('登录 / 注册');
    expect(html).not.toContain('ACCOUNT REQUIRED');
  });

  it('shows identity confirmation while auth is loading', () => {
    const html = renderToStaticMarkup(
      createElement(CursorAuthGate, { ready: false, onLogin: () => undefined }),
    );
    expect(html).toContain('正在确认身份');
  });
});
