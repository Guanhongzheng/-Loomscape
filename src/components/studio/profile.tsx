'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, Copy, LogOut, Pencil, X } from 'lucide-react';
import { profileDisplayName, useAuth, type Profile } from '@/lib/auth';
import { useMagneticMotion } from '@/components/ui/magnetic';
import { cn } from '@/lib/cn';

/** 256px is plenty for a 66px avatar and keeps the data URL small. */
const AVATAR_SIZE = 256;
const MAX_SOURCE_MB = 2;

function initialOf(user: Profile | null): string {
  const source = profileDisplayName(user) || '·';
  return source.slice(0, 1).toUpperCase();
}

async function downscale(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法读取图片');
  const scale = Math.max(AVATAR_SIZE / bitmap.width, AVATAR_SIZE / bitmap.height);
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  ctx.drawImage(bitmap, (AVATAR_SIZE - width) / 2, (AVATAR_SIZE - height) / 2, width, height);
  bitmap.close?.();
  const webp = canvas.toDataURL('image/webp', 0.82);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85);
}

/**
 * The rail's profile block. It sits above the workbench links now, so the
 * account lives where a person expects to find it and the five modules keep
 * the lower half of the rail.
 */
export function SidebarProfile({
  user,
  onEdit,
  onLogin,
  onLogout,
  compact = false,
}: {
  user: Profile | null;
  onEdit: () => void;
  onLogin: () => void;
  onLogout: () => void;
  compact?: boolean;
}) {
  const name = profileDisplayName(user) || '未登录';
  const bio = user?.bio?.trim();
  const [copiedUid, setCopiedUid] = useState(false);
  const editMagnetic = useMagneticMotion<HTMLButtonElement>();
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
      <div className="mx-2 overflow-hidden rounded-panel border border-[rgb(var(--ink))]/10 bg-white/55 p-2 backdrop-blur-md">
        <button
          type="button"
          onClick={user ? onEdit : onLogin}
          {...(user ? editMagnetic : loginMagnetic)}
          aria-label={user ? '编辑资料' : '登录 / 注册'}
          title={user ? name : '登录 / 注册'}
          className="flex w-full flex-col items-center gap-1.5 rounded-lg px-1 py-2 text-meta text-ink/80 transition-colors hover:bg-white/60"
        >
          <span className="profile-avatar grid h-9 w-9 place-items-center overflow-hidden rounded-full border-2 border-white/80 font-serif text-body text-[rgb(var(--accent))] shadow-[0_10px_24px_-14px_rgba(0,0,0,0.8)]">
            {user?.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={user.avatar} alt="" className="h-full w-full object-cover" />
            ) : (
              initialOf(user)
            )}
          </span>
          <span className="text-micro text-muted/70">{user ? '资料' : '登录'}</span>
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
              onClick={onEdit}
              {...editMagnetic}
              className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full border border-[rgb(var(--ink))]/10 bg-white/70 text-meta text-ink/80 transition-colors hover:bg-white"
            >
              <Pencil size={11} strokeWidth={1.8} />
              编辑资料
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

/**
 * Profile editing: name, signature and one avatar. The avatar is written once
 * and overwritten on the next upload — no history, which matches "存一次即永久".
 */
export function ProfileDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const user = useAuth((state) => state.user);
  const updateProfile = useAuth((state) => state.updateProfile);

  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState<string | undefined>(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(user?.displayName ?? '');
    setBio(user?.bio ?? '');
    setAvatar(user?.avatar);
    setError('');
    setBusy(false);
  }, [open, user]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const pickAvatar = useCallback(async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_SOURCE_MB * 1024 * 1024) {
      setError(`图片不能超过 ${MAX_SOURCE_MB}MB`);
      return;
    }
    try {
      setAvatar(await downscale(file));
      setError('');
    } catch {
      setError('这张图片读不出来，换一张试试');
    }
  }, []);

  if (!open) return null;

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await updateProfile({ displayName: name, bio, avatar: avatar ?? '' });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败');
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[320] grid place-items-center bg-black/55 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="编辑资料"
      onClick={onClose}
    >
      <div
        className="w-[min(92vw,380px)] rounded-card border border-white/60 bg-[rgb(var(--paper))] p-5 shadow-[0_40px_90px_-40px_rgba(61,54,72,0.7)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-large font-semibold text-ink">编辑资料</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="grid h-7 w-7 place-items-center rounded-lg text-muted transition-colors hover:bg-black/5 hover:text-ink"
          >
            <X size={15} />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <span className="profile-avatar grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full border border-black/5 font-serif text-headline text-[rgb(var(--accent))]">
            {avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatar} alt="" className="h-full w-full object-cover" />
            ) : (
              initialOf(user)
            )}
          </span>
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white/70 px-3 py-1.5 text-meta text-ink/80 transition-colors hover:bg-white"
            >
              <Camera size={12} />
              选择图片
            </button>
            {avatar ? (
              <button
                type="button"
                onClick={() => setAvatar(undefined)}
                className="ml-2 text-micro text-muted transition-colors hover:text-ink"
              >
                恢复默认
              </button>
            ) : null}
            <p className="mt-1.5 text-micro leading-relaxed text-muted/70">
              ≤2MB，自动压到 256×256；只存一张，不保留历史
            </p>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(event) => {
              void pickAvatar(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>

        <label className="mt-4 block">
          <span className="text-micro tracking-[0.14em] text-muted">名字</span>
          <input
            value={name}
            maxLength={24}
            onChange={(event) => setName(event.target.value)}
            placeholder={user?.handle ?? '你的名字'}
            className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-white/60 px-3 text-small text-ink outline-none focus:border-[rgb(var(--copper))]/60 focus-visible:outline-none"
          />
        </label>

        <label className="mt-3 block">
          <span className="text-micro tracking-[0.14em] text-muted">个签</span>
          <input
            value={bio}
            maxLength={40}
            onChange={(event) => setBio(event.target.value)}
            placeholder="一句话介绍自己"
            className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-white/60 px-3 text-small text-ink outline-none focus:border-[rgb(var(--copper))]/60 focus-visible:outline-none"
          />
        </label>

        {error ? <p className="mt-2 text-micro text-[#a54a3c]">{error}</p> : null}

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 flex-1 rounded-full border border-black/10 text-small text-muted transition-colors hover:text-ink"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy}
            className={cn(
              'btn-primary h-9 flex-1 rounded-full border border-[rgb(var(--accent))]/25 bg-white/65 text-small font-medium text-[rgb(var(--accent))] backdrop-blur-md transition-colors hover:bg-white/85',
              busy ? 'opacity-60' : 'hover:opacity-90',
            )}
          >
            {busy ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </div>
  );
}
