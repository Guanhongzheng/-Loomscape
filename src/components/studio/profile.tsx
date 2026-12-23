'use client';

import { useState } from 'react';
import { Check, Copy, LogOut, UserRound } from 'lucide-react';
import { profileDisplayName, type Profile } from '@/lib/auth';
import { useMagneticMotion } from '@/components/ui/magnetic';

function initialOf(user: Profile | null): string {
  const source = profileDisplayName(user) || '·';
  return source.slice(0, 1).toUpperCase();
}

/**
 * The rail's profile block. It sits above the workbench links now, so the
 * account lives where a person expects to find it and the five modules keep
 * the lower half of the rail.
 */
export function SidebarProfile({
  user,
  onProfile,
  onLogin,
  onLogout,
  compact = false,
}: {
  user: Profile | null;
  onProfile: () => void;
  onLogin: () => void;
  onLogout: () => void;
  compact?: boolean;
}) {
  const name = profileDisplayName(user) || '未登录';
  const bio = user?.bio?.trim();
  const [copiedUid, setCopiedUid] = useState(false);
  const profileMagnetic = useMagneticMotion<HTMLButtonElement>();
  const loginMagnetic = useMagneticMotion<HTMLButtonElement>();

  const copyUid = async () => {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 1500);
    } catch {
      // Clipboard access is optional; the UID stays selectable in the card.
    }
  };

  if (compact) {
    return (
      <div className="mx-1 overflow-hidden rounded-panel border border-[rgb(var(--ink))]/10 bg-white/55 p-1 backdrop-blur-md">
        <button
          type="button"
          onClick={user ? onProfile : onLogin}
          {...(user ? profileMagnetic : loginMagnetic)}
          aria-label={user ? '打开个人中心' : '登录 / 注册'}
          title={user ? `${name} · 个人中心` : '登录 / 注册'}
          className="group flex w-full flex-col items-center gap-1 rounded-lg px-0.5 py-2 text-meta text-ink/85 transition-[background-color,color,transform] duration-300 ease-weave hover:bg-[rgb(var(--accent))]/20 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[rgb(var(--accent))]"
        >
          <span className="profile-avatar grid h-9 w-9 place-items-center overflow-hidden rounded-full border-2 border-white/80 font-serif text-body text-[rgb(var(--accent))] shadow-[0_10px_24px_-14px_rgba(0,0,0,0.8)] transition-transform duration-300 ease-weave group-hover:scale-105 group-hover:border-[rgb(var(--accent))]/65">
            {user?.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatar} alt="" className="h-full w-full object-cover" />
            ) : (
              initialOf(user)
            )}
          </span>
          <span className="whitespace-nowrap text-micro font-semibold leading-none tracking-normal text-ink/85 group-hover:text-[rgb(var(--accent))]">
            {user ? '个人中心' : '登录'}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="mx-4 overflow-hidden rounded-panel border border-[rgb(var(--ink))]/10 bg-white/55 backdrop-blur-md">
      <div className="profile-cover relative h-[78px] overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-70"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: '14px 14px',
            transform: 'rotate(-8deg) scale(1.35)',
          }}
        />
      </div>

      <div className="relative -mt-[30px] flex justify-center">
        <span className="profile-avatar grid h-[62px] w-[62px] place-items-center overflow-hidden rounded-full border-[3px] border-white/80 font-serif text-headline text-[rgb(var(--accent))] shadow-[0_10px_24px_-14px_rgba(0,0,0,0.8)]">
          {user?.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatar} alt="" className="h-full w-full object-cover" />
          ) : (
            initialOf(user)
          )}
        </span>
      </div>

      <div className="px-3.5 pb-3 pt-1.5 text-center">
        <div className="flex items-center justify-center gap-1.5">
          <span className="max-w-[8.5rem] truncate text-large font-semibold">{name}</span>
          {user ? (
            <span className="rounded-full border border-[rgb(var(--accent))]/35 px-1.5 py-[1px] text-micro text-[rgb(var(--accent))]">
              {user.guest ? '访客' : '云端'}
            </span>
          ) : null}
        </div>
        <div className="mt-1 flex items-center justify-center gap-1 font-mono text-meta tracking-[0.08em] text-muted/80">
          {user ? (
            <>
              <span>@{user.uid}</span>
              <button
                type="button"
                onClick={() => void copyUid()}
                aria-label="复制云端 UID"
                title={copiedUid ? '已复制' : '复制云端 UID'}
                className="grid h-5 w-5 place-items-center rounded-md text-muted/60 transition-colors hover:bg-white/60 hover:text-ink"
              >
                {copiedUid ? <Check size={11} /> : <Copy size={11} />}
              </button>
            </>
          ) : (
            '尚未登录云端账号'
          )}
        </div>
        <p className="mt-1.5 min-h-[15px] text-meta leading-relaxed text-ink/65">
          {bio ? `「${bio}」` : '还没有个签'}
        </p>

        <div className="mt-2.5 flex gap-1.5">
          {user ? (
            <button
              type="button"
              onClick={onProfile}
              {...profileMagnetic}
              className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full border border-[rgb(var(--ink))]/10 bg-white/70 text-meta text-ink/80 transition-colors hover:bg-white hover:text-[rgb(var(--accent))]"
            >
              <UserRound size={11} strokeWidth={1.8} />
              个人中心
            </button>
          ) : (
            <button
              type="button"
              onClick={onLogin}
              {...loginMagnetic}
              className="flex h-7 flex-1 items-center justify-center rounded-full border border-[rgb(var(--ink))]/10 bg-white/70 text-meta text-ink/80 transition-colors hover:bg-white"
            >
              登录 / 注册
            </button>
          )}
          {user ? (
            <button
              type="button"
              onClick={onLogout}
              aria-label="退出登录"
              className="grid h-7 w-8 place-items-center rounded-full border border-[rgb(var(--ink))]/10 text-muted transition-colors hover:bg-[rgb(var(--ink))]/[0.08] hover:text-ink"
            >
              <LogOut size={12} strokeWidth={1.8} />
            </button>
          ) : null}
        </div>

        {user?.guest ? (
          <button
            type="button"
            onClick={onLogin}
            className="mt-1 w-full rounded-full py-1 text-meta text-muted/70 transition-colors hover:text-ink/80"
          >
            升级为云端账号（访客数据留在本机）
          </button>
        ) : null}
      </div>
    </div>
  );
}
