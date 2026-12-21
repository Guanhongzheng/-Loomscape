'use client';

import { Loader2, LockKeyhole, LogIn } from 'lucide-react';

/**
 * The AI cursor needs an identity, not necessarily a cloud account. It opens the
 * same AuthDialog as the homepage login, so cloud accounts and local guests can
 * both continue; this surface only appears while no identity exists yet.
 */
export function CursorAuthGate({
  ready,
  onLogin,
}: {
  ready: boolean;
  onLogin: () => void;
}) {
  if (!ready) {
    return (
      <section className="cursor-mode-auth" aria-label="正在确认身份" aria-busy="true">
        <span className="cursor-mode-auth__icon" aria-hidden="true">
          <Loader2 size={18} className="animate-spin" />
        </span>
        <strong>正在确认身份…</strong>
        <p>确认完成后即可继续使用 AI 光标。</p>
      </section>
    );
  }

  return (
    <section className="cursor-mode-auth" aria-label="AI 光标需要身份">
      <span className="cursor-mode-auth__icon" aria-hidden="true">
        <LockKeyhole size={19} strokeWidth={1.7} />
      </span>
      <span className="cursor-mode-auth__eyebrow">登录 / 访客</span>
      <strong>先选择一种身份</strong>
      <p>云端账号用于跨设备社交；访客也可以使用 AI 光标，数据只留在这台设备。</p>
      <button type="button" className="cursor-mode-auth__button" onClick={onLogin}>
        <LogIn size={14} strokeWidth={1.9} />
        登录
      </button>
      <small>登录窗口里也可以选择「以访客身份继续」。</small>
    </section>
  );
}
