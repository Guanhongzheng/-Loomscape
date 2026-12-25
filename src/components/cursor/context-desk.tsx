'use client';

import {
  CURSOR_CONTEXT_ACTIONS,
  type CursorContextActionId,
} from '@/lib/cursor/context-actions';
import type { CursorCommand } from '@/lib/cursor/commands';
import { flattenTargets, targetKindLabel, type CursorTarget } from '@/lib/cursor/context';
import type { CursorMemoryEntry } from '@/lib/cursor/memory';

type Props = {
  current: CursorTarget | null;
  pinned: CursorTarget[];
  actions: CursorContextActionId[];
  commands: CursorCommand[];
  recent: CursorMemoryEntry[];
  projects: CursorTarget[];
  onPinCurrent: () => void;
  onUnpin: (id: string) => void;
  onClearPins: () => void;
  onSelectionMode: () => void;
  onProject: (target: CursorTarget) => void;
  onAction: (id: CursorContextActionId) => void;
  onCommand: (command: CursorCommand) => void;
  onRecent: (task: string) => void;
};

const PROJECT_KIND_LABEL: Record<string, string> = {
  text: '文本',
  image: '图像',
  video: '影像',
  voice: '声音',
  story: '故事',
};

function withoutLabel(snippet: string, label: string) {
  if (!snippet || label.length < 2) return snippet;
  return snippet.split(label).join('').replace(/\s+/g, ' ').trim();
}

/**
 * The context desk replaces "a chat box floating over the page" with the
 * pointer's actual target: one current target, optional pinned targets, and
 * actions that are valid for those targets.
 */
export function CursorContextDesk({
  current,
  pinned,
  actions,
  commands,
  recent,
  projects,
  onPinCurrent,
  onUnpin,
  onClearPins,
  onSelectionMode,
  onProject,
  onAction,
  onCommand,
  onRecent,
}: Props) {
  const currentPinned = Boolean(current && pinned.some((target) => target.id === current.id));
  const targetCount = flattenTargets(pinned).length;
  const currentSnippet = current ? withoutLabel(current.snippet, current.label) : '';

  return (
    <section className="cursor-mode-context" aria-label="AI 光标上下文">
      <div className="cursor-mode-context__head">
        <span className="cursor-mode-context__eyebrow">上下文</span>
        <span className="cursor-mode-context__scope">
          {targetCount > 0 ? `已固定 ${targetCount} 项` : '当前目标'}
        </span>
        {targetCount > 0 ? (
          <button
            type="button"
            className="cursor-mode-context__clear"
            onClick={onClearPins}
            title="清空固定项"
          >
            清空
          </button>
        ) : null}
      </div>

      {current ? (
        <div className="cursor-mode-target">
          {current.src &&
          (current.kind === 'image' || current.kind === 'project') ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className="cursor-mode-target__thumb"
              src={current.src}
              alt=""
              loading="lazy"
            />
          ) : null}
          <div className="cursor-mode-target__body">
            <div className="cursor-mode-target__kind">
              {targetKindLabel(current.kind)}
              {current.projectKind
                ? ` · ${PROJECT_KIND_LABEL[current.projectKind] ?? current.projectKind}`
                : ''}
            </div>
            <div className="cursor-mode-target__label">{current.label}</div>
            {currentSnippet && currentSnippet !== current.label ? (
              <p className="cursor-mode-target__snippet">{currentSnippet}</p>
            ) : null}
          </div>
        </div>
      ) : pinned.length > 0 ? (
        <p className="cursor-mode-context__empty">
          已固定 {targetCount} 项；下方操作会一起作用于这些对象。
        </p>
      ) : (
        <p className="cursor-mode-context__empty">
          还没有目标。点击“多选 / 框选”选择对象，或关闭菜单后重新指向页面。
        </p>
      )}

      <div className="cursor-mode-context__controls">
        <button
          type="button"
          onClick={onPinCurrent}
          disabled={!current}
          aria-pressed={currentPinned}
          title={currentPinned ? '从固定项中移除当前目标' : '把当前目标加入固定项，便于多选'}
        >
          {currentPinned ? '取消固定' : '固定当前'}
        </button>
        <button
          type="button"
          onClick={onSelectionMode}
          title="点击元素或用鼠标拖框选择多个对象"
        >
          多选 / 框选
        </button>
      </div>

      {pinned.length > 0 ? (
        <div className="cursor-mode-pinned" aria-label="已固定的上下文">
          {pinned.map((target) => (
            <span key={target.id} className="cursor-mode-pinned__chip">
              <span className="cursor-mode-pinned__text">
                {target.kind === 'region'
                  ? target.label
                  : `${targetKindLabel(target.kind)} · ${target.label}`}
              </span>
              <button
                type="button"
                aria-label={`移除 ${target.label}`}
                onClick={() => onUnpin(target.id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {actions.length > 0 ? (
        <div className="cursor-mode-actions" role="group" aria-label="上下文快捷操作">
          {actions.map((id) => (
            <button
              key={id}
              type="button"
              data-cursor-action={id}
              title={CURSOR_CONTEXT_ACTIONS[id].title}
              onClick={() => onAction(id)}
            >
              {CURSOR_CONTEXT_ACTIONS[id].label}
            </button>
          ))}
        </div>
      ) : null}

      {commands.length > 0 ? (
        <div className="cursor-mode-recent" aria-label="AI 光标快捷入口">
          <span className="cursor-mode-recent__label">快捷</span>
          {commands.map((command) => (
            <button
              key={command.id}
              type="button"
              title={command.description}
              onClick={() => onCommand(command)}
            >
              {command.label}
            </button>
          ))}
        </div>
      ) : null}

      {projects.length > 0 ? (
        <div className="cursor-mode-recent" aria-label="最近的作品">
          <span className="cursor-mode-recent__label">作品</span>
          {projects.map((project) => (
            <button
              key={project.id}
              type="button"
              title={`把作品「${project.label}」作为上下文`}
              onClick={() => onProject(project)}
            >
              {project.label}
            </button>
          ))}
        </div>
      ) : null}

      {recent.length > 0 ? (
        <div className="cursor-mode-recent" aria-label="最近的光标任务">
          <span className="cursor-mode-recent__label">最近</span>
          {recent.slice(0, 3).map((entry) => (
            <button
              key={`${entry.at}-${entry.task}`}
              type="button"
              title={entry.task}
              onClick={() => onRecent(entry.task)}
            >
              {entry.task}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
