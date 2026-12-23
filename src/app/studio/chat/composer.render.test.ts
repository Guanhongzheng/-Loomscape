import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Composer } from '@/app/studio/chat/composer';

const base = {
  value: '',
  onChange: () => undefined,
  onSend: () => undefined,
  onStop: () => undefined,
  busy: false,
  engineLabel: '本地 · Qwen3 0.6B',
  ragLabel: '哈希',
  localMode: false,
  vaultLocked: false,
};

const render = (patch: Partial<typeof base> = {}) =>
  renderToStaticMarkup(createElement(Composer, { ...base, ...patch }));

describe('Composer', () => {
  it('does not offer to send an empty message', () => {
    expect(render()).toContain('aria-label="发送"');
    expect(render()).toMatch(/disabled/);
    expect(render({ value: '写一段开场' })).not.toMatch(/aria-label="发送"[^>]*disabled/);
  });

  it('turns the send button into stop while an answer streams', () => {
    const html = render({ busy: true, value: '问' });
    expect(html).not.toContain('aria-label="发送"');
    // The stop button carries no label, so the icon's path is the marker.
    expect(html).toContain('lucide-square');
  });

  it('states which engine and retrieval path is in use', () => {
    const html = render({ ragLabel: 'BGE Small 中文 · 512 维' });
    expect(html).toContain('本地 · Qwen3 0.6B');
    expect(html).toContain('BGE Small 中文 · 512 维');
    expect(html).not.toContain('端侧模型');
  });

  it('does not repeat engine capability copy in the composer', () => {
    expect(render({ localMode: true })).not.toContain('端侧模型');
    expect(render()).not.toContain('端侧模型');
  });

  it('sends a locked vault to the passphrase field instead of a generic settings link', () => {
    const html = render({
      vaultLocked: true,
      engineLabel: '云端 · 密钥保险箱已锁定',
    });
    expect(html).toContain('密钥保险箱已锁定，云端对话暂不可用');
    expect(html).toContain('data-vault-locked="true"');
    expect(html).toContain('href="/studio/settings#vault"');
    expect(html).toContain('去解锁');
    expect(html).not.toContain('>去设置<');
  });

  it('keeps the ordinary settings link when the vault is not locked', () => {
    const html = render();
    expect(html).toContain('href="/studio/settings"');
    expect(html).not.toContain('data-vault-locked');
  });
});
