'use client';

import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { CloudSocialWorkbench } from '@/components/studio/cloud-social-workbench';
import { Panel, WorkbenchHeader } from '@/components/studio/workbench';
import { usePreferences } from '@/lib/preferences-store';

export default function SocialPage() {
  const localOnly = usePreferences((state) => state.localOnly);
  const ready = usePreferences((state) => state.ready);

  if (!ready) {
    return (
      <div data-social-local-guard="">
        <WorkbenchHeader
          index="07"
          title="协作与社交"
          description="正在确认纯本机模式…"
        />
        <div className="skeleton h-40 rounded-card" />
      </div>
    );
  }

  if (localOnly) {
    return (
      <div data-social-local-mode="">
        <WorkbenchHeader
          index="07"
          title="协作与社交"
          description="云端社交在纯本机模式下暂停；本地作品、对话与素材不受影响。"
        />
        <Panel title="纯本机模式已开启" hint="外部社交已暂停">
          <div className="flex items-start gap-3 rounded-control border border-white/45 bg-white/20 px-4 py-4">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[rgb(var(--copper))]/20 text-[rgb(var(--copper))]">
              <ShieldCheck size={17} />
            </span>
            <div className="min-w-0">
              <p className="text-body font-medium text-ink">云端社交不会连接</p>
              <p className="mt-1.5 text-small leading-relaxed text-muted">
                纯本机模式会停用外部 AI 接口和云端社交。你的作品、对话、素材与版本历史仍然留在这台设备。
              </p>
              <Link
                href="/studio/settings#local-mode"
                className="mt-3 inline-flex h-8 items-center rounded-lg border border-white/55 bg-white/25 px-3 text-meta text-ink transition-colors hover:bg-white/35"
              >
                前往设置关闭纯本机模式
              </Link>
            </div>
          </div>
        </Panel>
      </div>
    );
  }

  return <CloudSocialWorkbench />;
}
