'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';

function safeNext(raw: string | null): string {
  if (!raw) return '/studio';
  try {
    const target = new URL(raw, window.location.origin);
    // Reject protocol-relative URLs and backslash-normalised open redirects;
    // only a same-origin path is allowed.
    if (target.origin !== window.location.origin) return '/studio';
    if (target.pathname.startsWith('/auth/')) return '/studio';
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return '/studio';
  }
}

export default function AuthCallbackPage() {
  const ready = useAuth((state) => state.ready);
  const configured = useAuth((state) => state.cloudConfigured);
  const user = useAuth((state) => state.user);
  const [error, setError] = useState('');

  useEffect(() => {
    void useAuth.getState().hydrate();
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!configured) {
      setError('云端账号尚未配置，无法完成邮箱确认。');
      return;
    }
    if (!user || user.guest) {
      setError('确认链接已经失效，或者登录会话没有建立。请回到织境重新登录。');
      return;
    }
    const next = safeNext(new URLSearchParams(window.location.search).get('next'));
    window.location.replace(next);
  }, [ready, configured, user]);

  return (
    <main className="grid min-h-[100dvh] place-items-center px-6">
      <div className="w-full max-w-md rounded-card border border-white/70 bg-white/55 p-7 text-center shadow-[inset_0_0_0_1px_rgba(255,255,255,0.5),0_24px_70px_-40px_rgba(61,54,72,0.45)] backdrop-blur-2xl">
        {error ? (
          <>
            <h1 className="font-serif text-title text-ink">无法完成云端登录</h1>
            <p className="mt-2 text-small leading-relaxed text-muted">{error}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link
                href="/"
                className="rounded-control border border-[rgb(var(--accent))]/25 bg-white/70 px-4 py-2.5 text-small text-[rgb(var(--accent))] transition-colors hover:bg-white/90"
              >
                回到织境
              </Link>
            </div>
          </>
        ) : (
          <>
            <Loader2 size={22} className="mx-auto animate-spin text-[rgb(var(--accent))]" />
            <h1 className="mt-4 font-serif text-title text-ink">正在完成云端登录</h1>
            <p className="mt-2 text-small text-muted">正在确认邮箱并准备织境账号…</p>
          </>
        )}
      </div>
    </main>
  );
}
