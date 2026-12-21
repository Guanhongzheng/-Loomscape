'use client';

import { useEffect, useState } from 'react';
import { Check, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export function PwaInstallButton() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      setInstalled(window.matchMedia('(display-mode: standalone)').matches);
    } catch {
      setInstalled(false);
    }
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) {
    return (
      <span className="inline-flex items-center gap-1.5 text-meta text-[#3f6b4f]">
        <Check size={13} />
        已安装到桌面
      </span>
    );
  }

  if (!prompt) {
    return (
      <p className="text-meta leading-relaxed text-muted/70">
        当前浏览器还没有提供安装提示；可以从浏览器菜单选择「安装应用」，或打开应用后使用系统分享。
      </p>
    );
  }

  return (
    <Button
      variant="soft"
      size="sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await prompt.prompt();
          await prompt.userChoice;
          setPrompt(null);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Download size={12} />
      {busy ? '正在打开…' : '安装到桌面'}
    </Button>
  );
}
