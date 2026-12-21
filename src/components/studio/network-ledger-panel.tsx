'use client';

import { useEffect } from 'react';
import { Eraser, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useNetworkLedger } from '@/lib/network-ledger';
import { cn } from '@/lib/cn';

export function NetworkLedgerPanel() {
  const entries = useNetworkLedger((state) => state.entries);
  const hydrated = useNetworkLedger((state) => state.hydrated);
  const hydrate = useNetworkLedger((state) => state.hydrate);
  const clear = useNetworkLedger((state) => state.clear);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <div data-network-ledger="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-meta leading-relaxed text-muted/75">
          只记录 HTTP 请求的域名、路径与状态，不保存请求内容。WebSocket 实时订阅不在其中。
        </p>
        {entries.length > 0 ? (
          <Button variant="ghost" size="sm" onClick={clear}>
            <Eraser size={12} />
            清空记录
          </Button>
        ) : null}
      </div>

      {!hydrated ? (
        <p className="mt-4 flex items-center gap-2 text-small text-muted/70">
          <RefreshCw size={12} className="animate-spin" />
          正在读取本机请求记录…
        </p>
      ) : entries.length === 0 ? (
        <div className="mt-4 rounded-control border border-dashed border-white/50 px-4 py-6 text-center text-small text-muted/70">
          还没有记录到外部请求。使用云端端点、云端社交或模型下载后会出现在这里。
        </div>
      ) : (
        <ol className="mt-4 max-h-[300px] space-y-1.5 overflow-y-auto pr-1">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="flex items-center gap-3 rounded-lg border border-white/40 bg-white/15 px-3 py-2 font-mono text-micro"
            >
              <span className="shrink-0 text-muted/45">
                {new Date(entry.at).toLocaleTimeString('zh-CN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}
              </span>
              <span
                className={cn(
                  'w-20 shrink-0 truncate',
                  entry.source === 'api' ? 'text-[rgb(var(--copper))]' : 'text-muted/75',
                )}
                title={entry.host}
              >
                {entry.source === 'api' ? '本机 API' : entry.host}
              </span>
              <span className="min-w-0 flex-1 truncate text-muted/75">
                <span className="mr-1.5 text-muted/45">{entry.method}</span>
                {entry.path}
              </span>
              <span
                className={cn(
                  'w-10 shrink-0 text-right tabular-nums',
                  entry.ok ? 'text-[#3f6b4f]' : 'text-[#8c3b32]',
                )}
                title={`${entry.durationMs}ms`}
              >
                {entry.status || 'ERR'}
              </span>
              <span className="w-14 shrink-0 text-right tabular-nums text-muted/40">
                {entry.durationMs}ms
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
