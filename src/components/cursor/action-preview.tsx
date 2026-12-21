'use client';

import { CURSOR_CONTEXT_ACTIONS, type CursorContextActionId } from '@/lib/cursor/context-actions';
import type { CursorChartData, CursorTarget } from '@/lib/cursor/context';
import type { CursorHandoffImage } from '@/lib/cursor/handoff';

export type CursorPreview = {
  action: CursorContextActionId;
  targets: CursorTarget[];
  source: string;
  state: 'loading' | 'ready' | 'error';
  engine?: string;
  text?: string;
  panels?: string[];
  error?: string;
  destination?: 'chat' | 'image' | 'story' | 'text';
  prompt?: string;
  images?: CursorHandoffImage[];
  chart?: CursorChartData;
  canApply?: boolean;
  applied?: boolean;
  instruction?: string;
};

type Props = {
  preview: CursorPreview;
  canUndo: boolean;
  onClose: () => void;
  onCopy: () => void;
  onSave: () => void;
  onApply: () => void;
  onUndo: () => void;
  onSendText: () => void;
  onConfirmHandoff: () => void;
  onSettings: () => void;
};

function destinationLabel(destination: NonNullable<CursorPreview['destination']>): string {
  switch (destination) {
    case 'chat':
      return '发送到对话';
    case 'image':
      return '去图像创作';
    case 'story':
      return '发送到故事板';
    case 'text':
      return '去文本创作';
    default:
      return '继续';
  }
}

function resultText(preview: CursorPreview): string {
  if (preview.panels?.length) {
    return preview.panels.map((panel, index) => `${index + 1}. ${panel}`).join('\n');
  }
  return preview.text ?? '';
}

export function CursorActionPreview({
  preview,
  canUndo,
  onClose,
  onCopy,
  onSave,
  onApply,
  onUndo,
  onSendText,
  onConfirmHandoff,
  onSettings,
}: Props) {
  const action = CURSOR_CONTEXT_ACTIONS[preview.action];
  const hasResult =
    preview.state === 'ready' &&
    Boolean(preview.text || preview.panels?.length || preview.chart || preview.destination);
  const copyable = Boolean(preview.text || preview.panels?.length);
  const isChart = Boolean(preview.chart);
  const isHandoff = Boolean(preview.destination);
  const isStory = preview.destination === 'story' || Boolean(preview.panels?.length);

  return (
    <section
      className="cursor-mode-preview"
      aria-label="AI 光标预览"
      aria-live="polite"
      tabIndex={-1}
    >
      <div className="cursor-mode-preview__head">
        <div>
          <span className="cursor-mode-preview__eyebrow">PREVIEW</span>
          <strong>{action.label}</strong>
        </div>
        {preview.engine ? (
          <span className="cursor-mode-preview__engine" title="本次处理使用的引擎">
            {preview.engine}
          </span>
        ) : null}
      </div>

      <p className="cursor-mode-preview__source" title={preview.source}>
        {preview.source || '当前上下文'}
      </p>

      {preview.state === 'loading' ? (
        <div className="cursor-mode-preview__loading" role="status">
          <span className="cursor-mode-preview__spinner" aria-hidden="true" />
          <span>正在处理上下文…</span>
          <button type="button" onClick={onClose}>
            取消
          </button>
        </div>
      ) : null}

      {preview.state === 'error' ? (
        <div className="cursor-mode-preview__error" role="alert">
          <p>{preview.error || '处理失败'}</p>
          <div className="cursor-mode-preview__bar">
            <button type="button" onClick={onSettings}>
              高级设置
            </button>
            <button type="button" onClick={onClose}>
              返回
            </button>
          </div>
        </div>
      ) : null}

      {preview.state === 'ready' && isChart && preview.chart ? (
        <div className="cursor-mode-chart" role="img" aria-label={`${preview.chart.title} 图表`}>
          <div className="cursor-mode-chart__title">{preview.chart.title}</div>
          {preview.chart.labels.map((label, index) => {
            const value = preview.chart?.values[index] ?? 0;
            const max = Math.max(...(preview.chart?.values ?? [0]), 1);
            const width = Math.max(4, Math.round((Math.abs(value) / max) * 100));
            return (
              <div key={`${label}-${index}`} className="cursor-mode-chart__row">
                <span>{label}</span>
                <span className="cursor-mode-chart__track">
                  <i style={{ width: `${width}%` }} />
                </span>
                <b>
                  {value}
                  {preview.chart?.unit ?? ''}
                </b>
              </div>
            );
          })}
        </div>
      ) : null}

      {preview.state === 'ready' && hasResult && !isChart ? (
        <>
          {isHandoff && preview.destination === 'story' ? (
            <ol className="cursor-mode-preview__panels">
              {(preview.panels ?? []).slice(0, 8).map((panel, index) => (
                <li key={`${index}-${panel.slice(0, 16)}`}>{panel}</li>
              ))}
            </ol>
          ) : null}
          {isHandoff && preview.destination !== 'story' ? (
            <div className="cursor-mode-preview__handoff">
              {preview.images?.length ? (
                <div className="cursor-mode-preview__images">
                  {preview.images.map((image, index) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={`${image.name}-${index}`} src={image.url} alt={image.name} />
                  ))}
                </div>
              ) : null}
              {preview.prompt ? (
                <p className="cursor-mode-preview__prompt">{preview.prompt}</p>
              ) : null}
            </div>
          ) : null}
          {!isHandoff && preview.text ? (
            <pre className="cursor-mode-preview__result">{preview.text}</pre>
          ) : null}
        </>
      ) : null}

      {preview.state === 'ready' && hasResult && !isChart ? (
        <div className="cursor-mode-preview__bar">
          {isHandoff ? (
            <button
              type="button"
              className="cursor-mode-preview__primary"
              onClick={onConfirmHandoff}
            >
              {destinationLabel(preview.destination ?? 'chat')}
            </button>
          ) : null}
          {preview.canApply && !isHandoff && !isChart ? (
            preview.applied ? (
              <button type="button" onClick={onUndo} disabled={!canUndo}>
                撤销
              </button>
            ) : (
              <button type="button" className="cursor-mode-preview__primary" onClick={onApply}>
                应用到原文
              </button>
            )
          ) : null}
          {copyable ? (
            <button type="button" onClick={onCopy}>
              复制
            </button>
          ) : null}
          {preview.text || preview.panels?.length || isChart ? (
            <button type="button" onClick={onSave}>
              存素材
            </button>
          ) : null}
          {!isHandoff && preview.text && !isStory ? (
            <button type="button" onClick={onSendText}>
              去文本创作
            </button>
          ) : null}
          <button type="button" className="cursor-mode-preview__quiet" onClick={onClose}>
            返回
          </button>
        </div>
      ) : null}

      {preview.state === 'ready' && isChart ? (
        <div className="cursor-mode-preview__bar">
          <button type="button" onClick={onSave}>
            存素材
          </button>
          <button type="button" onClick={onCopy} disabled={!preview.chart}>
            复制数据
          </button>
          <button type="button" className="cursor-mode-preview__quiet" onClick={onClose}>
            返回
          </button>
        </div>
      ) : null}

      {preview.applied ? (
        <p className="cursor-mode-preview__applied">已应用到原文；点“撤销”可恢复。</p>
      ) : null}
    </section>
  );
}

export function previewCopyText(preview: CursorPreview): string {
  return resultText(preview);
}
