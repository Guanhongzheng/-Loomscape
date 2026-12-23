'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Cloud, Cpu, Loader2 } from 'lucide-react';
import {
  LOCAL_TEXT,
  findModel,
  formatBytes,
  useEngines,
  useModelRuntime,
  type LocalModel,
} from '@/lib/engines';
import { loadTextModelForCursor } from '@/lib/cursor/model-loader';
import { scanModelCache } from '@/lib/local-runtime';
import { cursorModelSummary } from '@/lib/cursor/model-summary';
import { InPlaceExpand } from '@/components/ui/in-place-expand';
import { cn } from '@/lib/cn';

const MODEL_META: Record<string, { tier: string; hint: string }> = {
  'gemma-3-270m': { tier: '推荐', hint: '最轻的一档，冷启动最快，适合快速动作' },
  'qwen3-0.6b': { tier: '均衡', hint: '中文问答与短句更稳' },
  'qwen3-1.7b': { tier: '中档', hint: '比 0.6B 稳；Hugging Face 源，4 位权重约 1.33GB' },
  'qwen3.5-0.8b': { tier: '多模态', hint: 'Qwen3.5 新档，当前作文本用；4 位约 617MB' },
  'gemma-4-e2b': { tier: '高配', hint: 'Gemma 4 E2B，当前作文本用；4 位约 3.15GB，建议大显存' },
  'qwen2.5-1.5b': { tier: '写作', hint: '长句更稳，适合改写与摘要' },
  'llama-3.2-3b': { tier: '英文', hint: '英文写作和指令跟随更稳' },
  'qwen3-4b': { tier: '上限', hint: '当前最强的本地文本模型' },
};

const CURSOR_TEXT_MODELS = [...LOCAL_TEXT].sort(
  (left, right) => left.sizesMB.q4f16 - right.sizesMB.q4f16,
);

function modelMeta(model: LocalModel) {
  return MODEL_META[model.id] ?? { tier: '本地', hint: model.note.slice(0, 40) };
}

function compactBytes(bytes: number) {
  return formatBytes(bytes).replace(/\.0(?=\s)/, '');
}

/**
 * Compact model switcher for the AI cursor. The important path is one click:
 * pick a local text model and it downloads/loads immediately, so selecting a
 * model no longer requires leaving the cursor for settings.
 */
export function CursorModelControl({
  apiReady,
  apiModel,
  onNotice,
}: {
  apiReady: boolean;
  apiModel: string;
  onNotice: (message: string) => void;
}) {
  const prefs = useEngines((state) => state.prefs);
  const models = useModelRuntime((state) => state.models);
  const residents = useModelRuntime((state) => state.residents);
  const [expanded, setExpanded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cachedIds, setCachedIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');
  const busyRef = useRef(false);

  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    void scanModelCache(CURSOR_TEXT_MODELS)
      .then((rows) => {
        if (cancelled) return;
        setCachedIds(
          Object.fromEntries(
            Object.entries(rows).map(([id, stats]) => [
              id,
              stats.q8 || stats.fp16 || stats.q4f16,
            ]),
          ),
        );
      })
      .catch(() => {
        if (!cancelled) setCachedIds({});
      });
    return () => {
      cancelled = true;
    };
  }, [expanded]);

  const resident = residents.find((row) => row.task === 'text');
  const localModel = resident ? findModel(resident.modelId) : undefined;
  const downloading = CURSOR_TEXT_MODELS.find((model) => models[model.id]?.state === 'downloading');
  const pendingModel = busyId
    ? CURSOR_TEXT_MODELS.find((model) => model.id === busyId)
    : undefined;
  const loadingModel = downloading ?? pendingModel;
  const cloudActive = prefs.textMode === 'api' && apiReady;
  const localActive = prefs.textMode === 'local' ? localModel : undefined;
  const busy = busyId !== null || Boolean(downloading);
  const percent = downloading ? Math.round((models[downloading.id]?.progress ?? 0) * 100) : 0;

  const status = cursorModelSummary({
    loadingModel,
    downloading: Boolean(downloading),
    progress: percent,
    cloudActive,
    apiModel,
    localActive,
  });

  const selectLocal = async (model: LocalModel) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setError('');
    setBusyId(model.id);
    try {
      const result = await loadTextModelForCursor(model.id);
      if (result.ok) {
        setExpanded(false);
        onNotice(result.message);
      } else {
        setError(result.message);
      }
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  const useCloud = () => {
    if (!apiReady) return;
    void useEngines.getState().patch({ textMode: 'api' });
    setExpanded(false);
    setError('');
    onNotice('已切换到云端模型');
  };

  return (
    <section className="cursor-mode-model" aria-label="AI 光标模型">
      <button
        type="button"
        className="cursor-mode-model__bar"
        aria-expanded={expanded}
        aria-controls="cursor-mode-model-picker"
        data-state={status.state}
        onClick={() => setExpanded((current) => !current)}
      >
        <span className="cursor-mode-model__icon" aria-hidden="true">
          {loadingModel ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Cpu size={14} strokeWidth={1.8} />
          )}
        </span>
        <span className="cursor-mode-model__copy">
          <span className="cursor-mode-model__kicker">模型</span>
          <span className="cursor-mode-model__title">{status.title}</span>
        </span>
        <span className="cursor-mode-model__badge" data-tone={status.tone}>
          {status.badge}
        </span>
        <ChevronDown
          size={14}
          className={cn('cursor-mode-model__chevron', expanded && 'is-open')}
          aria-hidden="true"
        />
      </button>

      <InPlaceExpand open={expanded} id="cursor-mode-model-picker">
        <div className="cursor-mode-model__picker">
          <div className="cursor-mode-model__pickerHead">
            <span>选择模型</span>
          </div>

          <button
            type="button"
            className="cursor-mode-model__cloud"
            data-active={cloudActive ? 'true' : 'false'}
            data-disabled={apiReady ? undefined : 'true'}
            disabled={!apiReady || busy}
            onClick={useCloud}
          >
            <Cloud size={14} strokeWidth={1.8} />
            <span>
              <strong>使用 API</strong>
              <small>{apiReady ? apiModel || '已连接' : '尚未填写 API 配置'}</small>
            </span>
            <em>{apiReady ? (cloudActive ? '当前' : '使用') : '未配置'}</em>
          </button>

          <div className="cursor-mode-model__grid">
            {CURSOR_TEXT_MODELS.map((model) => {
              const meta = modelMeta(model);
              const state = models[model.id];
              const loaded = residents.some((row) => row.modelId === model.id);
              const cached = Boolean(cachedIds[model.id]);
              const active = loaded && prefs.textMode === 'local';
              const loading = state?.state === 'downloading' || busyId === model.id;
              const failed = state?.state === 'error';
              const progress =
                state?.state === 'downloading'
                  ? Math.round((state?.progress ?? 0) * 100)
                  : 0;
              return (
                <button
                  key={model.id}
                  type="button"
                  className="cursor-mode-model__tile"
                  data-active={active ? 'true' : 'false'}
                  disabled={busy || loading}
                  title={meta.hint}
                  onClick={() => void selectLocal(model)}
                >
                  <span className="cursor-mode-model__tileTop">
                    <strong>{model.label}</strong>
                    {active ? <Check size={12} aria-hidden="true" /> : null}
                  </span>
                  <span className="cursor-mode-model__tileMeta">
                    {meta.tier} · 约 {compactBytes(model.sizesMB.q4f16 * 1024 * 1024)}
                    {model.source === 'huggingface'
                      ? ' · HF 源'
                      : model.source === 'modelscope'
                        ? ' · ModelScope 源'
                        : ''}
                  </span>
                  <span className="cursor-mode-model__tileState">
                    {loading ? (
                      <>
                        <Loader2 size={11} className="animate-spin" />
                        加载中 {progress}%
                      </>
                    ) : loaded ? (
                      active ? '当前模型' : '已加载 · 点击切换'
                    ) : failed ? (
                      '加载失败 · 重试'
                    ) : cached ? (
                      '已下载 · 点击加载'
                    ) : (
                      '下载并加载'
                    )}
                  </span>
                  {loading ? (
                    <span className="cursor-mode-model__progress" aria-hidden="true">
                      <i style={{ width: `${Math.max(progress, 2)}%` }} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {error ? <p className="cursor-mode-model__error">{error}</p> : null}
          <p className="cursor-mode-model__note">
            模型只保存在浏览器缓存，加载后切换为本地引擎。
          </p>
        </div>
      </InPlaceExpand>
    </section>
  );
}
