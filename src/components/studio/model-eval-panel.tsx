'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Cpu, Play, Square, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ButtonLink } from '@/components/ui/button-link';
import { Panel } from '@/components/studio/workbench';
import { toast } from '@/components/ui/toast';
import { describeError } from '@/lib/errors';
import {
  EVAL_CASES,
  EVAL_CATEGORY_LABEL,
  EVAL_SUITE_VERSION,
  runModelEvaluation,
  type EvalCaseResult,
  type EvalProgress,
  type EvalRun,
} from '@/lib/model-eval';
import { findModel, useEngines, useModelRuntime } from '@/lib/engines';
import type { Backend, ModelDtype } from '@/lib/engines';
import { streamLocal } from '@/lib/local-runtime';

const BACKEND_LABEL: Record<Backend, string> = {
  webgpu: 'WebGPU',
  wasm: 'WASM',
};

const DTYPE_LABEL: Record<ModelDtype, string> = {
  q8: 'int8',
  fp16: 'fp16',
  q4f16: '4 位',
};

function formatMs(value: number | null) {
  if (value === null || !Number.isFinite(value)) return '—';
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
}

function CaseResultRow({ row }: { row: EvalCaseResult }) {
  const Icon = row.ok ? Check : X;
  return (
    <li className="rounded-control border border-white/55 bg-white/35 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={
            row.ok
              ? 'grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#3f6b4f]/10 text-[#3f6b4f]'
              : 'grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#b4453a]/10 text-[#b4453a]'
          }
          aria-hidden="true"
        >
          <Icon size={12} strokeWidth={2} />
        </span>
        <span className="text-small text-ink/90">{row.title}</span>
        <span className="rounded-full border border-[rgb(var(--line))]/70 px-2 py-0.5 text-micro text-muted/70">
          {EVAL_CATEGORY_LABEL[row.category]}
        </span>
        <span
          className={
            row.ok
              ? 'text-micro text-[#3f6b4f]'
              : 'text-micro text-[#b4453a]'
          }
        >
          {row.ok ? '自动检查通过' : '自动检查未通过'}
        </span>
        <span className="ml-auto font-mono text-micro text-muted/60">
          {row.firstTokenMs === null ? '首 token —' : `首 token ${formatMs(row.firstTokenMs)}`}
          {' · '}
          {formatMs(row.totalMs)} · {row.chars} 字
        </span>
      </div>
      {row.error ? (
        <p className="mt-2 text-meta leading-relaxed text-[#b4453a]">错误：{row.error}</p>
      ) : (
        <>
          <p className="mt-1.5 text-meta leading-relaxed text-muted/75">检查：{row.checkLabel}</p>
          <details className="mt-2">
            <summary className="cursor-pointer text-meta text-muted/70 hover:text-ink">
              查看输出
            </summary>
            <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-white/60 bg-white/50 p-3 font-sans text-meta leading-relaxed text-ink/80">
              {row.output.trim() || '（空输出）'}
            </pre>
          </details>
        </>
      )}
    </li>
  );
}

export function ModelEvalPanel() {
  const residents = useModelRuntime((state) => state.residents);
  const textResident = residents.find((row) => row.task === 'text');
  const model = textResident ? findModel(textResident.modelId) : undefined;

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<EvalProgress | null>(null);
  const [partial, setPartial] = useState<EvalCaseResult[]>([]);
  const [result, setResult] = useState<EvalRun | null>(null);
  const [error, setError] = useState('');
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const run = async () => {
    if (!textResident || !model || running) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setRunning(true);
    setProgress(null);
    setPartial([]);
    setResult(null);
    setError('');

    // Use the resident record rather than the latest settings. If the user
    // switches precision after loading, this still measures the weights that
    // are actually in memory instead of downloading another copy.
    const precision = textResident.dtype === 'q4f16' ? 'q4f16' : 'fp16';
    try {
      const finished = await runModelEvaluation({
        model: {
          id: model.id,
          label: model.label,
          backend: textResident.backend,
          dtype: textResident.dtype,
        },
        generate: (item, onToken, signal) =>
          streamLocal({
            model,
            source: useEngines.getState().prefs.source,
            backendPreference: textResident.backend,
            precision,
            system: item.system,
            turns: [{ role: 'user', content: item.prompt }],
            maxTokens: item.maxTokens,
            temperature: 0.3,
            onToken,
            signal,
          }),
        onProgress: (next) => {
          setProgress(next);
          if (next.result) setPartial((previous) => [...previous, next.result!]);
        },
        signal: controller.signal,
      });
      setResult(finished);
      setPartial(finished.results);
    } catch (caught) {
      if (!controller.signal.aborted) setError(describeError(caught));
    } finally {
      controllerRef.current = null;
      setRunning(false);
    }
  };

  const stop = () => controllerRef.current?.abort();

  const copyResult = async () => {
    if (!result) return;
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable');
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
      toast('评测结果已复制', 'success');
    } catch {
      toast('复制失败：浏览器不允许访问剪贴板', 'error');
    }
  };

  const rows = result?.results ?? partial;
  const completed = result?.results.length ?? progress?.completed ?? partial.length;
  const total = result?.planned ?? EVAL_CASES.length;
  const progressPercent = total > 0 ? Math.min(100, (completed / total) * 100) : 0;
  const showResults = running || Boolean(result) || partial.length > 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel
          title="评测准备"
          hint="只评测已经加载到内存的本地文本模型；不会自动下载权重。"
          className="h-full"
        >
          {textResident && model ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 rounded-control border border-white/60 bg-white/40 px-3.5 py-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[rgb(var(--line))]/60 bg-white/65 text-[rgb(var(--copper))]">
                  <Cpu size={15} strokeWidth={1.7} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body text-ink/90">{model.label}</p>
                  <p className="mt-0.5 text-micro text-muted/65">
                    {BACKEND_LABEL[textResident.backend]} ·{' '}
                    {textResident.dtype ? DTYPE_LABEL[textResident.dtype] : '未知精度'}
                    {textResident.threads ? ` · ${textResident.threads} 线程` : ''}
                  </p>
                </div>
                <span className="flex items-center gap-1.5 text-micro text-[#3f6b4f]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#3f6b4f]" />
                  已加载
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {running ? (
                  <Button variant="soft" onClick={stop}>
                    <Square size={13} />
                    停止评测
                  </Button>
                ) : (
                  <Button variant="primary" onClick={() => void run()} disabled={running}>
                    <Play size={13} />
                    {result ? '重新评测' : '开始评测'}
                  </Button>
                )}
                <span className="text-meta leading-relaxed text-muted/65">
                  {EVAL_CASES.length} 条任务，逐条生成；温度固定为 0.3。
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-small leading-relaxed text-muted/85">
                {textResident
                  ? '当前驻留的模型已不在本地模型目录里，请到设置里重新选择并加载。'
                  : '还没有加载本地文本模型。'}
              </p>
              <p className="text-meta leading-relaxed text-muted/70">
                评测只运行已经驻留在内存里的模型。先去设置里加载一个模型，再回来开始评测；已下载的权重不会重复下载。
              </p>
              <ButtonLink href="/studio/settings#models" variant="outline" size="sm">
                去设置加载模型
              </ButtonLink>
            </div>
          )}

          {error ? (
            <p className="mt-3 rounded-control border border-[#b4453a]/20 bg-[#b4453a]/5 px-3 py-2.5 text-meta leading-relaxed text-[#b4453a]">
              评测失败：{error}
            </p>
          ) : null}
        </Panel>

        <Panel
          title="评测集"
          hint={`${EVAL_CASES.length} 条固定中文任务 · ${EVAL_SUITE_VERSION}`}
          className="h-full"
        >
          <ol className="space-y-3">
            {EVAL_CASES.map((item, index) => (
              <li key={item.id} className="flex gap-3">
                <span className="mt-0.5 w-5 shrink-0 font-mono text-micro text-muted/45">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-small text-ink/85">{item.title}</span>
                    <span className="rounded-full border border-[rgb(var(--line))]/70 px-2 py-0.5 text-micro text-muted/65">
                      {EVAL_CATEGORY_LABEL[item.category]}
                    </span>
                  </div>
                  <p className="mt-1 text-meta leading-relaxed text-muted/65">{item.checkLabel}</p>
                </div>
              </li>
            ))}
          </ol>
        </Panel>
      </div>

      {showResults ? (
        <Panel
          title="评测结果"
          hint="自动检查用于发现明显退化；完整输出仍保留在下面，方便人工判断质量。"
          action={
            <Button variant="ghost" size="sm" onClick={() => void copyResult()} disabled={!result}>
              <Copy size={12} />
              复制 JSON
            </Button>
          }
        >
          <div className="mb-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-meta text-muted/75">
              <span>
                {running
                  ? progress?.current
                    ? `正在评测：${progress.current.title}`
                    : '正在准备评测…'
                  : result?.cancelled
                    ? `已停止，完成 ${completed} / ${result.planned} 条`
                    : `完成 ${completed} / ${total} 条`}
              </span>
              <span className="font-mono text-micro text-muted/60">
                {completed} / {total}
              </span>
            </div>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-[rgb(var(--line))]/40"
              role="progressbar"
              aria-label="评测进度"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={completed}
            >
              <div
                className="h-full rounded-full bg-[rgb(var(--accent))] transition-[width] duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {result ? (
            <p className="mb-3 text-meta text-muted/65">
              本次模型：{result.model.label}
              {result.model.backend ? ` · ${BACKEND_LABEL[result.model.backend]}` : ''}
              {result.model.dtype ? ` · ${DTYPE_LABEL[result.model.dtype]}` : ''}
            </p>
          ) : null}

          {result ? (
            <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              <div className="rounded-control border border-white/55 bg-white/35 px-3.5 py-3">
                <p className="text-micro text-muted/60">自动检查</p>
                <p className="mt-1 text-subtitle font-medium text-ink/90">
                  {result.summary.passed}
                  <span className="text-meta font-normal text-muted/60">
                    {' '}
                    / {result.summary.total}
                  </span>
                </p>
              </div>
              <div className="rounded-control border border-white/55 bg-white/35 px-3.5 py-3">
                <p className="text-micro text-muted/60">平均首 token</p>
                <p className="mt-1 text-subtitle font-medium text-ink/90">
                  {formatMs(result.summary.averageFirstTokenMs)}
                </p>
              </div>
              <div className="rounded-control border border-white/55 bg-white/35 px-3.5 py-3">
                <p className="text-micro text-muted/60">平均耗时</p>
                <p className="mt-1 text-subtitle font-medium text-ink/90">
                  {formatMs(result.summary.averageTotalMs)}
                </p>
              </div>
              <div className="rounded-control border border-white/55 bg-white/35 px-3.5 py-3">
                <p className="text-micro text-muted/60">输出速度</p>
                <p className="mt-1 text-subtitle font-medium text-ink/90">
                  {result.summary.charsPerSecond.toFixed(1)}
                  <span className="text-meta font-normal text-muted/60"> 字/秒</span>
                </p>
              </div>
              {result.summary.errors > 0 ? (
                <p className="col-span-2 text-meta leading-relaxed text-[#b4453a] md:col-span-4">
                  {result.summary.errors} 条用例执行失败，详见下方错误信息。
                </p>
              ) : null}
            </div>
          ) : null}

          {rows.length > 0 ? (
            <ul className="space-y-2.5">
              {rows.map((row) => (
                <CaseResultRow key={row.caseId} row={row} />
              ))}
            </ul>
          ) : (
            <p className="text-meta text-muted/65">还没有完成的用例。</p>
          )}
        </Panel>
      ) : null}
    </div>
  );
}
