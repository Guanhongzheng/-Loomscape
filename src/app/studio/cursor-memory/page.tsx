'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Trash2 } from 'lucide-react';
import { EmptyState, Panel, WorkbenchHeader } from '@/components/studio/workbench';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth';
import {
  CURSOR_MEMORY_EVENT,
  clearCursorMemory,
  readCursorMemory,
  type CursorMemoryEntry,
} from '@/lib/cursor/memory';
import {
  CURSOR_CONTEXT_ACTIONS,
  type CursorContextActionId,
} from '@/lib/cursor/context-actions';
import { relativeTime } from '@/lib/projects';

const ACTION_LABEL: Record<string, string> = {
  openTool: '打开工具',
  switchTab: '切换工具',
  navigate: '打开页面',
  openSettings: '打开设置',
  openWorkspace: '打开工作台',
  fillPrompt: '填写提示词',
  highlight: '高亮',
  scrollTo: '滚动到',
  click: '点击',
  fill: '填写',
  select: '选择',
  askPage: '询问本页',
};

function actionLabel(action: string): string {
  const context = CURSOR_CONTEXT_ACTIONS[action as CursorContextActionId];
  return context?.label ?? ACTION_LABEL[action] ?? action;
}

export default function CursorMemoryPage() {
  const authId = useAuth((state) => state.user?.id);
  const [entries, setEntries] = useState<CursorMemoryEntry[]>([]);

  const sync = useCallback(() => {
    setEntries(readCursorMemory());
  }, []);

  useEffect(() => {
    sync();
    window.addEventListener(CURSOR_MEMORY_EVENT, sync);
    return () => window.removeEventListener(CURSOR_MEMORY_EVENT, sync);
  }, [sync, authId]);

  const clear = async () => {
    const ok = await confirmDialog({
      title: '清空光标记忆？',
      description: 'AI 光标的最近任务与页面路径会被删除，无法恢复。',
      confirmLabel: '清空',
      danger: true,
    });
    if (!ok) return;
    clearCursorMemory();
    setEntries([]);
    toast('光标记忆已清空', 'success');
  };

  return (
    <div>
      <WorkbenchHeader
        index="07"
        title="光标记忆"
        description="AI 光标最近完成的任务、动作和当时所在位置，只保存在这台设备。"
        actions={
          <ButtonLink href="/studio/settings#cursor" variant="outline" size="sm">
            光标设置
          </ButtonLink>
        }
      />

      <Panel
        title="最近任务"
        hint="保留最近 8 条；只会保存任务描述、动作和页面路径，不保存页面正文。"
        action={
          entries.length > 0 ? (
            <Button variant="ghost" size="sm" onClick={() => void clear()}>
              <Trash2 size={12} />
              清空
            </Button>
          ) : undefined
        }
      >
        {entries.length === 0 ? (
          <EmptyState
            title="还没有光标记忆"
            description="停留后左右晃动鼠标，或按 Alt+Shift+K，让 AI 光标完成任务；最近任务会记录在这里。"
            action={
              <ButtonLink href="/studio" variant="outline" size="sm">
                回到总览
              </ButtonLink>
            }
          />
        ) : (
          <ul className="space-y-2.5">
            {entries.map((entry) => (
              <li
                key={`${entry.at}-${entry.task}`}
                className="rounded-control border border-white/45 bg-white/25 p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 text-body leading-relaxed text-ink">
                    {entry.task}
                  </p>
                  <span className="shrink-0 text-micro text-muted/60">
                    {relativeTime(entry.at)}
                  </span>
                </div>

                {entry.actions.length ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {entry.actions.map((action, index) => (
                      <span
                        key={`${action}-${index}`}
                        className="rounded-full border border-white/60 bg-white/35 px-2 py-0.5 font-mono text-micro text-muted/75"
                        title={action}
                      >
                        {actionLabel(action)}
                      </span>
                    ))}
                  </div>
                ) : null}

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  {entry.path ? (
                    <span
                      className="min-w-0 flex-1 truncate font-mono text-micro text-muted/55"
                      title={entry.path}
                    >
                      {entry.path}
                    </span>
                  ) : (
                    <span />
                  )}
                  {entry.path ? (
                    <ButtonLink href={entry.path} variant="ghost" size="sm">
                      回到当时页面
                      <ArrowRight size={11} />
                    </ButtonLink>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
