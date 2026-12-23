'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Loader2, MailCheck } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { Input, Field } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/controls';
import { passwordProblem, useAuth } from '@/lib/auth';
import { cloudConfigured } from '@/lib/supabase';
import { toast } from '@/components/ui/toast';
import { describeError } from '@/lib/errors';

type Mode = 'login' | 'register';

export function AuthDialog({
  open,
  onClose,
  onSuccess,
  allowGuest = true,
  stack = 'base',
}: {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  allowGuest?: boolean;
  stack?: 'base' | 'top';
}) {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [handle, setHandle] = useState('');
  const [error, setError] = useState('');
  const [confirmationEmail, setConfirmationEmail] = useState('');
  const { login, register, enterAsGuest, busy } = useAuth();

  // The component stays mounted after it closes, so without this a later visit
  // reopened on the previous tab with the previous input.
  useEffect(() => {
    if (!open) return;
    setMode('login');
    setEmail('');
    setPassword('');
    setHandle('');
    setError('');
    setConfirmationEmail('');
  }, [open]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      if (mode === 'login') {
        await login(email, password);
        toast('已登录云端账号', 'success');
        onSuccess?.();
        onClose();
      } else {
        const issue = passwordProblem(password);
        if (issue) {
          setError(issue);
          return;
        }
        const result = await register(email, password, handle);
        if (result.needsConfirmation) {
          setConfirmationEmail(email.trim());
          setPassword('');
          return;
        }
        toast('云端账号已创建', 'success');
        onSuccess?.();
        onClose();
      }
    } catch (err) {
      setError(describeError(err));
    }
  };

  const guest = async () => {
    try {
      await enterAsGuest();
      toast('已以访客身份进入', 'success');
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(`无法创建访客会话：${describeError(err)}`);
    }
  };

  if (confirmationEmail) {
    return (
      <Dialog
        open={open}
        onClose={onClose}
        stack={stack}
        title="确认你的邮箱"
        description="确认后会自动建立云端会话，并回到你刚才的位置。"
      >
        <div className="text-center">
          <MailCheck size={26} className="mx-auto text-[rgb(var(--accent))]" />
          <p className="mt-4 text-body leading-relaxed text-ink/80">
            确认邮件已发送到 <strong>{confirmationEmail}</strong>。请打开邮件中的确认链接完成注册。
          </p>
          <p className="mt-2 text-meta leading-relaxed text-muted">
            没有收到时请检查垃圾邮件文件夹。确认完成前，你可以先关闭这个窗口。
          </p>
          <Button variant="primary" size="md" className="mt-5 w-full" onClick={onClose}>
            我知道了
          </Button>
          <button
            type="button"
            onClick={() => {
              setConfirmationEmail('');
              setMode('login');
            }}
            className="mt-3 text-meta text-muted transition-colors hover:text-ink"
          >
            返回登录
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      stack={stack}
      title={mode === 'login' ? '回到织境' : '建立云端账号'}
      description="云端账号用于跨设备同步社交；作品与密钥仍保存在当前浏览器。"
    >
      {!cloudConfigured ? (
        <div className="rounded-lg bg-[rgb(var(--sunken))] px-3 py-2.5 text-small leading-relaxed text-ink/75">
          <p>云端账号尚未配置，当前只能以访客身份继续。</p>
          <p className="mt-1 text-meta text-muted/80">
            请在项目根目录的 `.env` 或 `.env.local` 中设置 `NEXT_PUBLIC_SUPABASE_URL` 与
            `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`，然后重启开发服务。
          </p>
        </div>
      ) : (
        <>
          <Segmented
            value={mode}
            onChange={(next) => {
              setMode(next);
              setError('');
            }}
            options={[
              { value: 'login', label: '登录' },
              { value: 'register', label: '注册' },
            ]}
            className="mb-6"
          />

          <form onSubmit={submit} className="space-y-4">
            <Field label="邮箱">
              <Input
                type="email"
                required
                autoComplete="email"
                placeholder="you@studio.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </Field>

            {mode === 'register' ? (
              <Field label="昵称" hint="留空则使用邮箱前缀。">
                <Input
                  placeholder="织者"
                  maxLength={24}
                  value={handle}
                  onChange={(event) => setHandle(event.target.value)}
                />
              </Field>
            ) : null}

            <Field
              label="密码"
              hint={
                mode === 'register'
                  ? '至少 8 位，只能包含数字和字母；注册后需要打开邮件中的确认链接。'
                  : undefined
              }
            >
              <Input
                type="password"
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="••••••••"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>

            {error ? (
              <p className="rounded-lg bg-[#f3e2df] px-3 py-2 text-small text-[#8c3b32]">{error}</p>
            ) : null}

            <Button type="submit" variant="primary" size="md" className="w-full" disabled={busy}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : null}
              {mode === 'login' ? '登录' : '创建账户'}
              {!busy ? <ArrowRight size={15} /> : null}
            </Button>
          </form>
        </>
      )}

      {allowGuest ? (
        <>
          <div className="mt-5 flex items-center gap-3">
            <span className="h-px flex-1 bg-[rgb(var(--line))]" />
            <span className="font-sans text-micro uppercase tracking-[0.25em] text-muted/70">
              或
            </span>
            <span className="h-px flex-1 bg-[rgb(var(--line))]" />
          </div>

          <Button variant="ghost" size="md" className="mt-4 w-full" onClick={guest}>
            以访客身份继续
          </Button>
          <p className="mt-2 text-center text-micro leading-relaxed text-muted/65">
            访客数据只保存在这台设备的浏览器里。
          </p>
        </>
      ) : null}

      {error && !cloudConfigured ? (
        <p className="mt-3 rounded-lg bg-[#f3e2df] px-3 py-2 text-small text-[#8c3b32]">{error}</p>
      ) : null}
    </Dialog>
  );
}
