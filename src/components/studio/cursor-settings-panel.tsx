'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Segmented } from '@/components/ui/controls';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth';
import {
  CURSOR_MEMORY_EVENT,
  clearCursorMemory,
  cursorMemoryCount,
} from '@/lib/cursor/memory';
import {
  CURSOR_MODE_EVENT,
  readCursorModePreference,
  writeCursorModePreference,
  type CursorModePreference,
} from '@/lib/cursor/prefs';

const MODE_OPTIONS: Array<{ value: CursorModePreference; label: string }> = [
  { value: 'auto', label: '自动' },
  { value: 'ai', label: '开启' },
  { value: 'off', label: '关闭' },
];

export function CursorSettingsPanel() {
  const authId = useAuth((state) => state.user?.id);
  const [mode, setMode] = useState<CursorModePreference>('auto');
  const [count, setCount] = useState(0);

  const sync = useCallback(() => {
    setMode(readCursorModePreference());
    setCount(cursorMemoryCount());
  }, []);

  useEffect(() => {
    sync();
    window.addEventListener(CURSOR_MODE_EVENT, sync);
    window.addEventListener(CURSOR_MEMORY_EVENT, sync);
    return () => {
      window.removeEventListener(CURSOR_MODE_EVENT, sync);
      window.removeEventListener(CURSOR_MEMORY_EVENT, sync);
    };
  }, [sync, authId]);

  const changeMode = (next: CursorModePreference) => {
    writeCursorModePreference(next);
    setMode(next);
  };

  const clearMemory = async () => {
    const ok = await confirmDialog({
      title: '清空光标记忆？',
      description: 'AI 光标的最近任务与页面路径会被删除，无法恢复。',
      confirmLabel: '清空',
      danger: true,
    });
    if (!ok) return;
    clearCursorMemory();
    setCount(0);
    toast('光标记忆已清空', 'success');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-small font-medium text-ink">AI 光标模式</p>
          <p className="mt-1 max-w-[48ch] text-meta leading-relaxed text-muted/70">
            自动模式在桌面设备默认开启。关闭后恢复系统鼠标，仍可用 Alt+Shift+K 重新打开。
          </p>
        </div>
        <Segmented
          size="sm"
          value={mode}
          onChange={changeMode}
          options={MODE_OPTIONS}
        />
      </div>

      <div className="h-px bg-[rgb(var(--line))]/45" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-small font-medium text-ink">光标记忆</p>
          <p className="mt-1 text-meta text-muted/70">
            {count > 0 ? `最近保存了 ${count} 条任务` : '还没有光标任务记忆'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ButtonLink href="/studio/cursor-memory" variant="outline" size="sm">
            查看记忆
            <ArrowRight size={12} />
          </ButtonLink>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void clearMemory()}
            disabled={count === 0}
          >
            <Trash2 size={12} />
            清空
          </Button>
        </div>
      </div>
    </div>
  );
}
