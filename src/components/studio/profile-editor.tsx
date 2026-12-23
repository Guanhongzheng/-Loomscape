'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Camera, Check, Copy, Loader2, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { Panel, WorkbenchHeader } from '@/components/studio/workbench';
import { useAuth, type Profile } from '@/lib/auth';

/** 256px is plenty for a 66px avatar and keeps the data URL small. */
const AVATAR_SIZE = 256;
const MAX_SOURCE_MB = 2;

function initialOf(user: Profile | null): string {
  const source = user?.displayName?.trim() || user?.handle || '·';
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

function ProfilePreview({
  user,
  name,
  bio,
  avatar,
}: {
  user: Profile | null;
  name: string;
  bio: string;
  avatar?: string;
}) {
  const shownName = name.trim() || user?.handle || '未命名';
  return (
    <div className="overflow-hidden rounded-panel border border-white/55 bg-white/35 shadow-[var(--shadow-neu-sm)]">
      <div className="profile-cover relative h-28 overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-70"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)',
            backgroundSize: '16px 16px',
            transform: 'rotate(-8deg) scale(1.4)',
          }}
        />
      </div>
      <div className="relative -mt-10 flex justify-center">
        <span className="profile-avatar grid h-[76px] w-[76px] place-items-center overflow-hidden rounded-full border-[3px] border-white/85 font-serif text-title text-[rgb(var(--accent))] shadow-[0_16px_30px_-18px_rgba(0,0,0,0.8)]">
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt="" className="h-full w-full object-cover" />
          ) : (
            initialOf({ ...(user ?? ({} as Profile)), displayName: name })
          )}
        </span>
      </div>
      <div className="px-5 pb-5 pt-2 text-center">
        <div className="flex items-center justify-center gap-2">
          <span className="truncate text-headline font-semibold text-ink">{shownName}</span>
          {user ? (
            <span className="rounded-full border border-[rgb(var(--accent))]/35 px-2 py-0.5 text-micro text-[rgb(var(--accent))]">
              {user.guest ? '访客' : '云端'}
            </span>
          ) : null}
        </div>
        <p className="mt-1 font-mono text-meta tracking-[0.08em] text-muted/70">
          {user ? `@${user.uid}` : '尚未登录云端账号'}
        </p>
        <p className="mt-3 min-h-[18px] text-small leading-relaxed text-ink/70">
          {bio.trim() ? `「${bio.trim()}」` : '还没有个签'}
        </p>
        <span className="mt-4 inline-flex items-center rounded-full border border-white/55 bg-white/30 px-3 py-1 text-micro text-muted/70">
          共享空间中的你
        </span>
      </div>
    </div>
  );
}

export function ProfileEditor() {
  const router = useRouter();
  const user = useAuth((state) => state.user);
  const updateProfile = useAuth((state) => state.updateProfile);

  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState<string | undefined>(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(user?.displayName ?? '');
    setBio(user?.bio ?? '');
    setAvatar(user?.avatar);
    setError('');
    setBusy(false);
  }, [user?.id, user?.displayName, user?.bio, user?.avatar]);

  const dirty =
    name !== (user?.displayName ?? '') ||
    bio !== (user?.bio ?? '') ||
    (avatar ?? '') !== (user?.avatar ?? '');

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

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

  const goBack = () => {
    if (!dirty) {
      router.push('/studio/profile');
      return;
    }
    void confirmDialog({
      title: '放弃这次修改？',
      description: '你还没有保存资料修改。离开后这些改动不会保留。',
      confirmLabel: '放弃',
      danger: true,
    }).then((ok) => {
      if (ok) router.push('/studio/profile');
    });
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await updateProfile({ displayName: name, bio, avatar: avatar ?? '' });
      toast('资料已保存', 'success');
      router.push('/studio/profile');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败');
      setBusy(false);
    }
  };

  const copyUid = async () => {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // The UID remains visible and selectable.
    }
  };

  return (
    <div>
      <WorkbenchHeader
        index="09"
        title="编辑资料"
        description="头像、昵称与个签会同时出现在个人中心和共享空间中。"
        actions={
          <Button variant="ghost" size="sm" onClick={goBack}>
            <ArrowLeft size={13} />
            返回个人中心
          </Button>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel title="资料" hint="资料保存在当前账号；访客资料只留在本机。">
          <div className="flex flex-wrap items-center gap-4">
            <span className="profile-avatar grid h-[76px] w-[76px] shrink-0 place-items-center overflow-hidden rounded-full border-[3px] border-white/85 font-serif text-title text-[rgb(var(--accent))] shadow-[0_16px_30px_-18px_rgba(0,0,0,0.7)]">
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatar} alt="" className="h-full w-full object-cover" />
              ) : (
                initialOf({ ...(user ?? ({} as Profile)), displayName: name })
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="soft"
                  size="sm"
                  onClick={() => fileRef.current?.click()}
                >
                  <Camera size={12} />
                  更换头像
                </Button>
                {avatar ? (
                  <button
                    type="button"
                    onClick={() => setAvatar(undefined)}
                    className="text-meta text-muted transition-colors hover:text-ink"
                  >
                    移除头像
                  </button>
                ) : null}
              </div>
              <p className="mt-2 text-meta leading-relaxed text-muted/70">
                图片不超过 2MB，会自动压到 256×256；只保存一张。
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

          <div className="mt-6 grid gap-4">
            <label className="block">
              <span className="flex items-center justify-between text-meta tracking-[0.12em] text-muted">
                <span>昵称</span>
                <span className="font-mono text-micro text-muted/55">{name.length}/24</span>
              </span>
              <input
                value={name}
                maxLength={24}
                onChange={(event) => setName(event.target.value)}
                placeholder={user?.handle ?? '你的名字'}
                className="mt-1.5 h-11 w-full rounded-control border border-white/55 bg-white/45 px-3.5 text-body text-ink outline-none transition-colors focus:border-[rgb(var(--copper))]/60 focus-visible:outline-none"
              />
            </label>

            <label className="block">
              <span className="flex items-center justify-between text-meta tracking-[0.12em] text-muted">
                <span>个签</span>
                <span className="font-mono text-micro text-muted/55">{bio.length}/40</span>
              </span>
              <input
                value={bio}
                maxLength={40}
                onChange={(event) => setBio(event.target.value)}
                placeholder="一句话介绍自己"
                className="mt-1.5 h-11 w-full rounded-control border border-white/55 bg-white/45 px-3.5 text-body text-ink outline-none transition-colors focus:border-[rgb(var(--copper))]/60 focus-visible:outline-none"
              />
            </label>
          </div>

          <div className="mt-6 rounded-control border border-white/50 bg-white/25 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-meta text-muted/70">云端 UID</p>
                <p className="mt-1 font-mono text-body tracking-[0.08em] text-ink/85">
                  {user ? `@${user.uid}` : '未登录'}
                </p>
              </div>
              {user ? (
                <button
                  type="button"
                  onClick={() => void copyUid()}
                  className="flex items-center gap-1.5 rounded-full border border-white/55 bg-white/40 px-3 py-1.5 text-meta text-ink/75 transition-colors hover:bg-white/65"
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  {copied ? '已复制' : '复制 UID'}
                </button>
              ) : null}
            </div>
            <p className="mt-2 text-meta leading-relaxed text-muted/65">
              {user?.guest
                ? '当前是访客账号，资料只保存在这台设备。登录云端账号后可以继续编辑并跨设备显示。'
                : user?.email
                  ? `账号邮箱：${user.email}`
                  : '已登录云端账号。'}
            </p>
          </div>

          {error ? <p className="mt-3 text-small text-[#a24a3f]">{error}</p> : null}

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Button variant="primary" size="md" disabled={busy || !dirty} onClick={() => void save()}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              {busy ? '保存中…' : '保存资料'}
            </Button>
            <Button variant="ghost" size="md" onClick={goBack} disabled={busy}>
              取消
            </Button>
            {dirty ? (
              <span className="text-meta text-[rgb(var(--copper))]">有未保存的修改</span>
            ) : null}
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel title="实时预览" hint="个人中心和共享空间会显示这张卡片。">
            <ProfilePreview user={user} name={name} bio={bio} avatar={avatar} />
          </Panel>
          <p className="px-1 text-meta leading-relaxed text-muted/65">
            头像和昵称会随分享内容一起显示；你的 UID 只用于添加好友，不会自动公开。
          </p>
        </div>
      </div>
    </div>
  );
}
