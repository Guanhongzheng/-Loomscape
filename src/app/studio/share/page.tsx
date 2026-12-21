'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { WorkbenchHeader } from '@/components/studio/workbench';
import { ButtonLink } from '@/components/ui/button-link';
import { writeCursorHandoff } from '@/lib/cursor/handoff';

/**
 * PWA share target. Incoming title/text/url is staged through the same
 * sessionStorage handoff the AI cursor uses, then opens the text workbench.
 */
export default function SharePage() {
  const router = useRouter();
  const [empty, setEmpty] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const title = (params.get('title') ?? '').trim();
    const text = (params.get('text') ?? '').trim();
    const url = (params.get('url') ?? '').trim();
    const prompt = [title, text, url].filter(Boolean).join('\n').slice(0, 6000);
    if (!prompt) {
      setEmpty(true);
      return;
    }
    writeCursorHandoff({ tab: 'text', prompt, title: title || '分享到织境' });
    router.replace('/studio/create?tab=text');
  }, [router]);

  return (
    <div data-share-target="">
      <WorkbenchHeader
        index="05"
        title="分享到织境"
        description="系统分享来的文字或链接会直接带入文本创作。"
      />
      <div className="mx-auto max-w-lg rounded-card border border-white/50 bg-white/25 px-5 py-8 text-center backdrop-blur-md">
        {empty ? (
          <>
            <p className="text-section font-medium text-ink">没有收到可导入的内容</p>
            <p className="mt-2 text-small leading-relaxed text-muted">
              请从系统分享面板分享文字或链接，或直接打开创作台。
            </p>
            <ButtonLink href="/studio/create" variant="primary" size="sm" className="mt-4">
              打开创作台
            </ButtonLink>
          </>
        ) : (
          <>
            <p className="text-section font-medium text-ink">正在带入分享内容…</p>
            <p className="mt-2 text-small leading-relaxed text-muted">
              文本会进入创作台，成为下一条起草内容。
            </p>
          </>
        )}
      </div>
    </div>
  );
}
