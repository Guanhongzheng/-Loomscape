'use client';

import Link from 'next/link';
import { sourceLabel } from '@/app/studio/chat/parts';
import type { EmbedderInfo, RetrievalResult } from '@/lib/memory';

const STEPS = [
  '提问先嵌入，同时提取关键词。',
  '本地片段和摘要卡按语义与关键词融合排序，并抑制近重复片段。',
  '命中的文档片段会带出相邻片段作为上下文；摘要卡本身不再扩展。',
  '按当前检索深度和 token 预算组装带编号上下文；回答里的 [n] 与来源锚点对应。',
];

function RecentRecall({ recall }: { recall: RetrievalResult }) {
  const { report, hits } = recall;
  return (
    <div className="mt-2 rounded-control border border-[rgb(var(--line))]/55 bg-[rgb(var(--surface))]/35 px-2.5 py-2">
      <div className="text-meta text-muted">
        最近一次：候选 {report.candidateCount} → 命中 {report.resultCount} · {report.depthLabel}
        {report.intent !== 'balanced' ? ` · ${report.intentLabel}` : ''}
        <span className="text-muted/65">
          {' '}
          · TopK {report.topK} · 约 {report.contextTokens} tokens · {report.durationMs}ms
          {report.expandedCount > 0 ? ` · 相邻扩展 ${report.expandedCount}` : ''}
        </span>
      </div>
      {hits.length ? (
        <ul className="mt-1.5 space-y-1">
          {hits.slice(0, 3).map((hit, index) => (
            <li
              key={hit.record.id}
              className="flex items-baseline justify-between gap-2 text-micro text-muted/75"
            >
              <span className="truncate">
                [{index + 1}] {sourceLabel(hit)}
                {hit.record.pinned ? ' · 固定' : ''}
              </span>
              <span className="shrink-0 font-mono text-muted/60">
                语义 {Math.round((hit.semantic ?? 0) * 100)} · 关键词{' '}
                {Math.round((hit.lexical ?? 0) * 100)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-micro text-muted/60">这次没有片段通过阈值。</p>
      )}
      {hits.length > 3 ? (
        <p className="mt-1 text-micro text-muted/55">另有 {hits.length - 3} 条来源，见回答下方。</p>
      ) : null}
    </div>
  );
}

/** Read-only explanation of the retrieval chain, plus the last live recall. */
export function RetrievalDetails({
  embedder,
  recall,
}: {
  embedder: EmbedderInfo | null;
  recall?: RetrievalResult | null;
}) {
  return (
    <details className="mt-3 border-t border-[rgb(var(--line))]/60 pt-3 text-meta leading-relaxed text-muted">
      <summary className="cursor-pointer list-none text-micro text-muted/70 transition-colors hover:text-ink">
        检索链路 · {embedder?.label ?? '读取中'}
        {recall ? ` · 命中 ${recall.report.resultCount}` : ''}
      </summary>
      {recall ? <RecentRecall recall={recall} /> : null}
      <ol className="mt-2 space-y-1.5">
        {STEPS.map((step, index) => (
          <li key={step} className="flex gap-2">
            <span className="font-mono text-micro text-[rgb(var(--copper))]/85">
              {String(index + 1).padStart(2, '0')}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        <Link
          href="/studio/settings#models"
          className="inline-flex items-center gap-1 text-meta text-[rgb(var(--copper))]/90 hover:underline"
        >
          更换嵌入模型
        </Link>
        <Link
          href="/studio/settings#memory"
          className="inline-flex items-center gap-1 text-meta text-[rgb(var(--copper))]/90 hover:underline"
        >
          调整检索深度
        </Link>
      </div>
    </details>
  );
}
