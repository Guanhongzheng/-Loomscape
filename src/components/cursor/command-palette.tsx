'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CURSOR_COMMANDS, type CursorCommand } from '@/lib/cursor/commands';
import { cn } from '@/lib/cn';

type Props = {
  open: boolean;
  onClose: () => void;
  onCommand: (command: CursorCommand) => void;
};

function matches(command: CursorCommand, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [command.label, command.description, ...command.aliases]
    .join(' ')
    .toLowerCase()
    .includes(needle);
}

/**
 * A compact, keyboard-first list of safe cursor commands. It is intentionally
 * built from the same registry as the local planner and model prompt.
 */
export function CursorCommandPalette({ open, onClose, onCommand }: Props) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const commands = useMemo(
    () => CURSOR_COMMANDS.filter((command) => matches(command, query)),
    [query],
  );

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  if (!open) return null;

  const run = (command: CursorCommand | undefined) => {
    if (!command) return;
    onClose();
    onCommand(command);
  };

  return (
    <div
      className="cursor-mode-menu is-positioned cursor-command-palette"
      style={{ left: '50%', top: '16vh', transform: 'translateX(-50%)' }}
      role="dialog"
      aria-modal="true"
      aria-label="AI 光标命令面板"
    >
      <div className="flex items-center gap-2 border-b border-black/5 px-4 py-3">
        <span className="flex-1 text-small font-medium text-ink">AI 光标命令</span>
        <span className="font-mono text-micro text-muted/60">Alt+Shift+P</span>
        <button
          type="button"
          aria-label="关闭命令面板"
          onClick={onClose}
          className="grid h-6 w-6 place-items-center rounded-full text-muted hover:text-ink"
        >
          ×
        </button>
      </div>
      <div className="p-3">
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActive((value) => Math.min(value + 1, Math.max(commands.length - 1, 0)));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActive((value) => Math.max(value - 1, 0));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              run(commands[active]);
            } else if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
            }
          }}
          placeholder="搜索命令，例如：时间线、光标记忆、设置"
          aria-label="搜索光标命令"
          className="w-full rounded-control border border-white/70 bg-white/45 px-3 py-2 text-body text-ink outline-none placeholder:text-muted/50 focus:border-[rgb(var(--accent))]/50"
        />
        <div className="mt-2 max-h-[46vh] overflow-y-auto" role="listbox" aria-label="光标命令">
          {commands.length === 0 ? (
            <p className="px-2 py-6 text-center text-meta text-muted/70">没有匹配的命令</p>
          ) : (
            commands.map((command, index) => (
              <button
                key={command.id}
                type="button"
                role="option"
                aria-selected={index === active}
                onMouseEnter={() => setActive(index)}
                onClick={() => run(command)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                  index === active ? 'bg-white/65 text-ink' : 'text-muted hover:bg-white/35',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-small font-medium">{command.label}</span>
                  <span className="mt-0.5 block truncate text-meta text-muted/65">
                    {command.description}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-micro text-muted/45">
                  {command.group === 'create' ? '创作' : command.group === 'utility' ? '设置' : '打开'}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
      <p className="border-t border-black/5 px-4 py-2.5 text-micro text-muted/55">
        ↑↓ 选择 · Enter 执行 · Esc 关闭。命令只使用白名单动作，不会执行网页脚本。
      </p>
    </div>
  );
}
