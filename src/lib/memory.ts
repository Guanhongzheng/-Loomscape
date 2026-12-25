'use client';

import { STORES, all, byIndex, dbWriteEpoch, get, getPref, put, remove, setPref } from './db';
import { opaqueId } from './id';
import { findModel, useEngines, type LocalModel } from './engines';
import { embedTexts, isResident } from './local-runtime';
import { hasWeights } from './cache-status';
import { requestEmbeddings } from './api';
import { useEndpoints } from './endpoint-store';
import { hasKey } from './providers';
import { approximateTokens, chunkText, type RagSource } from './rag';

export { approximateTokens } from './rag';

export type MemoryKind = 'text' | 'image' | 'voice' | 'video' | 'story' | 'note' | 'doc' | 'card';

export type MemorySource = {
  docId: string;
  docTitle: string;
  chunk: number;
  total: number;
  /** A document-level summary card rather than a verbatim chunk. */
  card?: boolean;
  /** Generated cards link back to the project/chat/profile they summarize. */
  origin?: 'project' | 'chat' | 'profile';
};

export type MemoryRecord = {
  id: string;
  owner: string;
  kind: MemoryKind;
  text: string;
  vector: number[];
  embedder: string;
  tags: string[];
  createdAt: number;
  /** Present when the record is one chunk of an ingested document. */
  source?: MemorySource;
  /** User-pinned memories receive a ranking bonus and sort first in settings. */
  pinned?: boolean;
};

const HASH_DIM = 192;

/** Bumped when the tag format changes; see migrateEmbedderTags(). */
export const EMBED_TAG_VERSION = 2;

/** FNV-1a in base36: short, stable, no async crypto needed. */
function shortHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Vectors from two providers that both call their model "text-embedding-v3"
 * are not comparable. The tag carries the endpoint so switching providers is
 * treated as switching spaces instead of silently mixing them.
 */
export function apiEmbedderTag(endpoint: { model: string; baseUrl: string }): string {
  const base = endpoint.baseUrl.trim().replace(/\/+$/, '').toLowerCase();
  return `api:${endpoint.model}@${shortHash(base)}`;
}
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\u3040-\u30ff]/;

/**
 * Hashed character n-gram embedding. Kept as the zero-dependency fallback: it
 * runs in a few milliseconds and never leaves the browser. A real encoder plugs
 * into the same interface, so the rest of the memory layer does not care which
 * one produced the vector.
 */
export function hashEmbed(text: string): number[] {
  const vector = new Float32Array(HASH_DIM);
  const source = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!source) return Array.from(vector);

  const tokens: Array<{ token: string; weight: number }> = [];
  let latin = '';

  const flushLatin = () => {
    if (latin.length > 1) tokens.push({ token: latin, weight: 1 });
    latin = '';
  };

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (CJK.test(char)) {
      flushLatin();
      tokens.push({ token: char, weight: 0.45 });
      if (i + 1 < source.length && CJK.test(source[i + 1])) {
        tokens.push({ token: char + source[i + 1], weight: 1 });
      }
    } else if (/[a-z0-9]/.test(char)) {
      latin += char;
    } else {
      flushLatin();
    }
  }
  flushLatin();

  for (const { token, weight } of tokens) {
    let h = 2166136261;
    for (let i = 0; i < token.length; i += 1) {
      h ^= token.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const index = Math.abs(h) % HASH_DIM;
    const sign = (h & 0x80000000) === 0 ? 1 : -1;
    vector[index] += sign * weight * (1 + token.length * 0.12);
  }

  let norm = 0;
  for (let i = 0; i < HASH_DIM; i += 1) norm += vector[i] * vector[i];
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < HASH_DIM; i += 1) vector[i] /= norm;

  return Array.from(vector, (v) => Math.round(v * 1e5) / 1e5);
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) dot += a[i] * b[i];
  return dot;
}

export type EmbedderInfo = { tag: string; label: string; dims?: number };

/**
 * Picks the embedding path the settings currently ask for, and degrades to the
 * hashed encoder when the model is not downloaded or the endpoint has no key.
 */
export async function activeEmbedder(): Promise<EmbedderInfo> {
  const { prefs } = useEngines.getState();

  if (prefs.embeddingMode === 'local') {
    const model = findModel(prefs.embeddingModelId);
    // A cached model still has to be loaded before it can encode anything, and
    // only one model is resident at a time, so "local" means "currently loaded".
    if (model && isResident(model.id)) {
      return { tag: `local:${model.id}`, label: model.label, dims: model.dims };
    }
    const cached = model ? await hasWeights(model.repo) : false;
    return {
      tag: 'hash',
      label: cached ? `哈希（${model?.label ?? '本地模型'} 未加载）` : '哈希（模型未下载）',
      dims: HASH_DIM,
    };
  }

  if (prefs.embeddingMode === 'api') {
    const state = useEndpoints.getState();
    if (hasKey(state.endpoints.embedding) || state.health.embedding) {
      return {
        tag: apiEmbedderTag(state.endpoints.embedding),
        label: state.endpoints.embedding.model,
      };
    }
    return { tag: 'hash', label: '哈希（未配置嵌入端点）', dims: HASH_DIM };
  }

  return { tag: 'hash', label: '哈希', dims: HASH_DIM };
}

/**
 * One-time silent migration: older rows were tagged `api:<model>` without the
 * endpoint. Those vectors came from the currently configured endpoint, so the
 * tag can simply be completed — no re-embedding, no cost. Rows from a different
 * model are left alone; the switch gate handles those.
 */
export async function migrateEmbedderTags(): Promise<number> {
  const version = await getPref<number>('embed.tagVersion', 1).catch(() => 1);
  if (version >= EMBED_TAG_VERSION) return 0;

  // The first visit may run before the stores hydrate; without prefs the mode
  // reads as "hash" and the migration would silently skip.
  if (!useEngines.getState().loaded) await useEngines.getState().load().catch(() => undefined);
  if (!useEndpoints.getState().loaded) await useEndpoints.getState().load().catch(() => undefined);

  const current = await activeEmbedder();
  if (!current.tag.startsWith('api:')) return 0; // nothing to map onto yet
  const currentModel = current.tag.slice(4).split('@')[0];

  let rows: MemoryRecord[] = [];
  try {
    rows = await all<MemoryRecord>(STORES.memories);
  } catch {
    return 0;
  }

  let changed = 0;
  for (const row of rows) {
    if (!row.embedder.startsWith('api:') || row.embedder.includes('@')) continue;
    if (row.embedder.slice(4) !== currentModel) continue;
    await put(STORES.memories, { ...row, embedder: current.tag });
    changed += 1;
  }

  await setPref('embed.tagVersion', EMBED_TAG_VERSION).catch(() => undefined);
  return changed;
}

/** The tag a record gets when the chosen encoder could not produce vectors. */
const HASH_FALLBACK: EmbedderInfo = { tag: 'hash', label: '哈希（嵌入失败后的回退）', dims: HASH_DIM };

/**
 * Returns one vector per text or throws. It used to fall back to hashed vectors
 * on failure, which silently mixed two spaces under one tag: the caller kept
 * the model tag, and those records could never be matched by a real query.
 * Falling back is now the caller's decision, because only it knows whether to
 * re-tag the records.
 */
/**
 * Retrieval models such as Qwen3-Embedding expect an instruction on the query,
 * but never on the stored passages. Exposing this as a pure helper keeps the
 * asymmetry testable and makes it hard to accidentally prefix a document.
 */
export function embeddingInput(model: LocalModel, text: string, query: boolean): string {
  return query && model.queryPrefix ? `${model.queryPrefix}${text}` : text;
}

async function vectorize(
  texts: string[],
  embedder: EmbedderInfo,
  options: { query?: boolean } = {},
): Promise<number[][]> {
  const { prefs } = useEngines.getState();

  if (embedder.tag.startsWith('local:')) {
    const model = findModel(prefs.embeddingModelId);
    if (!model) throw new Error('本地嵌入模型不在目录里');
    const inputs = texts.map((text) => embeddingInput(model, text, options.query === true));
    const { vectors } = await embedTexts(model, inputs, {
      source: prefs.source,
      backendPreference: prefs.backend,
      precision: prefs.gpuPrecision,
      report: false,
    });
    if (vectors.length !== texts.length) throw new Error('编码器返回的向量数量不足');
    return vectors;
  }

  if (embedder.tag.startsWith('api:')) {
    const endpoint = useEndpoints.getState().endpoints.embedding;
    const vectors = await requestEmbeddings({ endpoint, input: texts });
    if (vectors.length !== texts.length) throw new Error('编码器返回的向量数量不足');
    return vectors;
  }

  return texts.map(hashEmbed);
}

export type MemoryDepth = 'low' | 'mid' | 'high';

export type MemoryDepthPolicy = {
  label: string;
  description: string;
  topK: number;
  /** Token budget for the retrieved source block (roughly 1 token per CJK char). */
  contextTokens: number;
};

/**
 * Depth is an effort/budget choice, not a recency window. Older memories stay
 * eligible; changing depth only changes how many fragments and how much
 * context the model receives.
 */
export const MEMORY_DEPTH_POLICY: Record<MemoryDepth, MemoryDepthPolicy> = {
  low: {
    label: '轻量',
    description: '较少片段，优先响应速度',
    topK: 4,
    contextTokens: 1600,
  },
  mid: {
    label: '均衡',
    description: '覆盖与速度平衡，适合大多数问题',
    topK: 6,
    contextTokens: 2800,
  },
  high: {
    label: '深入',
    description: '更多片段与上下文，适合长周期回忆',
    topK: 9,
    contextTokens: 4600,
  },
};

export async function readMemoryPrefs(): Promise<{ enabled: boolean; depth: MemoryDepth }> {
  const enabled = await getPref('memory.enabled', true);
  const depth = await getPref<MemoryDepth>('memory.depth', 'mid');
  return { enabled, depth };
}

export async function setMemoryPrefs(patch: { enabled?: boolean; depth?: MemoryDepth }) {
  if (patch.enabled !== undefined) await setPref('memory.enabled', patch.enabled);
  if (patch.depth !== undefined) await setPref('memory.depth', patch.depth);
}

export async function remember(input: {
  owner: string;
  kind: MemoryKind;
  text: string;
  tags?: string[];
}): Promise<MemoryRecord | null> {
  const { enabled } = await readMemoryPrefs();
  if (!enabled) return null;

  const text = input.text.trim();
  if (text.length < 6) return null;

  let embedder = await activeEmbedder();
  let vector: number[];
  try {
    [vector] = await vectorize([text], embedder);
  } catch {
    embedder = HASH_FALLBACK;
    vector = hashEmbed(text);
  }

  const record: MemoryRecord = {
    id: opaqueId('mem'),
    owner: input.owner,
    kind: input.kind,
    text,
    vector,
    embedder: embedder.tag,
    tags: input.tags ?? [],
    createdAt: Date.now(),
  };

  try {
    await put(STORES.memories, record);
    return record;
  } catch {
    return null;
  }
}

export type RecallHit = {
  record: MemoryRecord;
  score: number;
  /** Cosine similarity before fusion; kept for explainability. */
  semantic?: number;
  /** Keyword coverage in 0..1; kept for explainability. */
  lexical?: number;
  /** Anchor plus immediate document neighbours, for model context only. */
  context?: string;
};

const HYBRID_SEMANTIC_WEIGHT = 0.65;
const HYBRID_LEXICAL_WEIGHT = 0.35;

const CJK_RUN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]+/g;
const LATIN_WORD = /[a-z0-9]+/g;

/** CJK bigrams plus lower-case Latin/number words; no external tokenizer. */
export function lexicalTokens(text: string): string[] {
  const source = text.toLowerCase();
  const tokens: string[] = [];

  for (const word of source.match(LATIN_WORD) ?? []) {
    if (word.length > 1 || /\d/.test(word)) tokens.push(word);
  }
  for (const run of source.match(CJK_RUN) ?? []) {
    if (run.length === 1) {
      tokens.push(run);
      continue;
    }
    for (let index = 0; index < run.length - 1; index += 1) {
      tokens.push(run.slice(index, index + 2));
    }
  }
  return tokens;
}

/** Share of unique query tokens present in a passage, in 0..1. */
export function lexicalCoverageFromTokens(
  wanted: ReadonlySet<string>,
  present: ReadonlySet<string>,
): number {
  if (!wanted.size) return 0;
  let matched = 0;
  for (const token of wanted) {
    if (present.has(token)) matched += 1;
  }
  return matched / wanted.size;
}

export function lexicalCoverage(query: string, text: string): number {
  return lexicalCoverageFromTokens(new Set(lexicalTokens(query)), new Set(lexicalTokens(text)));
}

/**
 * Extractive summary for long documents: score sentences by the frequency of
 * their CJK bigrams/Latin words, then keep the best few in original order.
 * It is deterministic and local, so card creation never depends on a model.
 */
export function summarizeText(text: string, maxChars = 360): string {
  const source = text.replace(/\s+/g, ' ').trim();
  if (source.length <= maxChars) return source;

  const sentences =
    source
      .match(/[^。！？!?；;\n]+[。！？!?；;\n]?/g)
      ?.map((sentence) => sentence.trim())
      .filter(Boolean) ?? [];
  if (sentences.length <= 2) return source.slice(0, maxChars).trim();

  const frequency = new Map<string, number>();
  for (const token of lexicalTokens(source)) {
    frequency.set(token, (frequency.get(token) ?? 0) + 1);
  }

  const ranked = sentences
    .map((sentence, index) => {
      const tokens = lexicalTokens(sentence);
      let score = 0;
      for (const token of tokens) score += frequency.get(token) ?? 0;
      score /= Math.sqrt(Math.max(1, tokens.length));
      if (index === 0) score *= 1.15;
      return { sentence, index, score };
    })
    .sort((a, b) => b.score - a.score);

  const picked: Array<{ sentence: string; index: number; score: number }> = [];
  const seen = new Set<string>();
  let used = 0;
  for (const item of ranked) {
    const key = item.sentence.replace(/\s+/g, '');
    if (seen.has(key)) continue;
    if (used + item.sentence.length > maxChars) continue;
    seen.add(key);
    picked.push(item);
    used += item.sentence.length;
    if (picked.length >= 5) break;
  }

  if (!picked.length) return source.slice(0, maxChars).trim();
  return picked
    .sort((a, b) => a.index - b.index)
    .map((item) => item.sentence)
    .join('');
}

const PINNED_BOOST = 0.1;

export function hybridScore(semantic: number, lexical: number, pinned = false): number {
  const cosinePart = Math.max(0, Math.min(1, semantic));
  const lexicalPart = Math.max(0, Math.min(1, lexical));
  const base = cosinePart * HYBRID_SEMANTIC_WEIGHT + lexicalPart * HYBRID_LEXICAL_WEIGHT;
  return Math.min(1, base + (pinned ? PINNED_BOOST : 0));
}

/**
 * Maximal-marginal-relevance selection over an already ranked candidate list.
 * The top `topK * 6` (at least 24) are considered so a diverse but slightly
 * lower-scoring passage can still replace a near-duplicate.
 */
export function diversifyHits(hits: RecallHit[], topK: number, lambda = 0.82): RecallHit[] {
  if (topK <= 0) return [];
  const ranked = [...hits]
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(topK * 6, 24));
  if (ranked.length <= topK) return ranked;

  const safeLambda = Math.max(0, Math.min(1, lambda));
  const remaining = [...ranked];
  const selected: RecallHit[] = [];

  while (selected.length < topK && remaining.length) {
    let bestIndex = 0;
    let bestValue = -Infinity;
    for (let index = 0; index < remaining.length; index += 1) {
      const hit = remaining[index];
      let maxSimilarity = 0;
      for (const picked of selected) {
        const similarity = cosine(hit.record.vector, picked.record.vector);
        if (similarity > maxSimilarity) maxSimilarity = similarity;
      }
      const value = safeLambda * hit.score - (1 - safeLambda) * maxSimilarity;
      if (value > bestValue) {
        bestValue = value;
        bestIndex = index;
      }
    }
    selected.push(remaining.splice(bestIndex, 1)[0]);
  }
  return selected;
}

export type RetrieveOptions = {
  topK?: number;
  minScore?: number;
  kinds?: MemoryKind[];
  /** Overrides the depth policy's source-block budget. */
  contextTokens?: number;
  /** Inclusive time window applied before ranking. */
  createdAfter?: number;
  createdBefore?: number;
  /** Keep rows carrying at least one of these tags. */
  tags?: string[];
};

const SYSTEM_PROMPT_RESERVE = 512;
const DEFAULT_CONTEXT_WINDOW = 32_768;

/**
 * Leaves room for the model's current history and output before spending
 * tokens on retrieved sources. A known model window can therefore shrink the
 * depth policy; unknown/cloud windows fall back to a conservative 32K.
 */
export function contextBudgetFor(
  depth: MemoryDepth,
  options: { contextWindow?: number; outputTokens?: number; historyTokens?: number } = {},
): number {
  const policy = MEMORY_DEPTH_POLICY[depth];
  const window = options.contextWindow ?? DEFAULT_CONTEXT_WINDOW;
  const reserve =
    (options.outputTokens ?? 0) + (options.historyTokens ?? 0) + SYSTEM_PROMPT_RESERVE;
  return Math.max(600, Math.min(policy.contextTokens, Math.floor(window - reserve)));
}

export type QueryIntent = 'balanced' | 'recent' | 'exact';

const INTENT_LABEL: Record<QueryIntent, string> = {
  balanced: '常规',
  recent: '最近优先',
  exact: '原文优先',
};

export function detectQueryIntent(query: string): QueryIntent {
  const text = query.toLowerCase();
  if (/(原话|原文|逐字|一字不差|引用|第[一二三四五六七八九十\d]+[段节])/.test(text)) {
    return 'exact';
  }
  if (/(上次|上一次|刚才|刚刚|之前|以前|当时|最近)/.test(text)) {
    return 'recent';
  }
  return 'balanced';
}

export type RetrievalReport = {
  query: string;
  owner: string;
  depth: MemoryDepth;
  depthLabel: string;
  intent: QueryIntent;
  intentLabel: string;
  topK: number;
  contextTokens: number;
  minScore: number;
  /** Rows matching owner, embedding space and kind filters. */
  candidateCount: number;
  resultCount: number;
  /** Hits that received adjacent document chunks as context. */
  expandedCount: number;
  durationMs: number;
};

export type RetrievalResult = {
  hits: RecallHit[];
  report: RetrievalReport;
};

/**
 * Adds the immediate chunks before and after a selected document chunk. The
 * original chunk stays the citation anchor; neighbours are context only.
 */
export function expandHitContext(hits: RecallHit[], rows: MemoryRecord[]): RecallHit[] {
  if (!hits.length) return [];

  const byDocument = new Map<string, MemoryRecord[]>();
  const cardsByDocument = new Map<string, MemoryRecord>();
  for (const row of rows) {
    if (!row.source) continue;
    const key = `${row.owner}|${row.embedder}|${row.source.docId}`;
    if (row.source.card) {
      if (!row.source.origin) cardsByDocument.set(key, row);
      continue;
    }
    const list = byDocument.get(key) ?? [];
    list.push(row);
    byDocument.set(key, list);
  }
  for (const list of byDocument.values()) {
    list.sort((a, b) => (a.source?.chunk ?? 0) - (b.source?.chunk ?? 0));
  }
  const selectedIds = new Set(hits.map((hit) => hit.record.id));

  return hits.map((hit) => {
    const source = hit.record.source;
    if (!source || source.card) return hit;
    const key = `${hit.record.owner}|${hit.record.embedder}|${source.docId}`;
    const siblings = byDocument.get(key);
    if (!siblings) return hit;
    const index = siblings.findIndex((row) => row.id === hit.record.id);
    if (index < 0) return hit;

    const card = cardsByDocument.get(key);
    const pieces = [
      card && !selectedIds.has(card.id) ? card.text : undefined,
      siblings[index - 1]?.text,
      hit.record.text,
      siblings[index + 1]?.text,
    ].filter((piece): piece is string => Boolean(piece));
    if (pieces.length <= 1) return hit;
    return { ...hit, context: pieces.join('\n\n') };
  });
}

/**
 * The owner index is the fast path. Legacy stores that predate it still get a
 * correct, if slower, answer instead of an empty library.
 */
async function memoryRowsForOwner(owner: string): Promise<MemoryRecord[]> {
  try {
    return await byIndex<MemoryRecord>(STORES.memories, 'owner', owner);
  } catch {
    const rows = await all<MemoryRecord>(STORES.memories);
    return rows.filter((row) => row.owner === owner);
  }
}

type MemoryHotIndex = {
  epoch: number;
  fetchedAt: number;
  rows: MemoryRecord[];
  tokenSets: Set<string>[];
};

const HOT_INDEX_TTL = 10_000;
const memoryHotIndex = new Map<string, MemoryHotIndex>();

/**
 * Owner-scoped hot index: decoded rows plus pre-tokenised keyword sets.
 * The DB write epoch invalidates it after local mutations; the TTL bounds
 * cross-tab staleness for a process that did not see the write itself.
 */
async function memoryIndexForOwner(owner: string): Promise<MemoryHotIndex> {
  const epoch = dbWriteEpoch();
  const cached = memoryHotIndex.get(owner);
  if (cached && cached.epoch === epoch && Date.now() - cached.fetchedAt < HOT_INDEX_TTL) {
    return cached;
  }
  const rows = await memoryRowsForOwner(owner);
  const entry: MemoryHotIndex = {
    epoch,
    fetchedAt: Date.now(),
    rows,
    tokenSets: rows.map((row) => new Set(lexicalTokens(row.text))),
  };
  memoryHotIndex.set(owner, entry);
  return entry;
}

/**
 * Vector + keyword search over the local memory store. The query and the
 * stored rows must share an embedder tag: comparing a hash vector with a BGE
 * vector would produce a meaningless cosine, so mismatched rows are dropped
 * rather than scored. All matching rows are ranked; depth changes TopK and the
 * caller's context budget, never a recency window.
 */
export async function retrieveWithReport(
  query: string,
  owner: string,
  options: RetrieveOptions = {},
): Promise<RetrievalResult> {
  const started = Date.now();
  const now = started;
  const { enabled, depth } = await readMemoryPrefs();
  const policy = MEMORY_DEPTH_POLICY[depth];
  const intent = detectQueryIntent(query);
  const topK = options.topK ?? policy.topK;
  // 0.12 let junk through: a short question like "10-3是多少" scored 0.144
  // against a camera-settings note, and a 0.5B model then answered from that
  // note instead of from arithmetic. Genuine matches measure 0.4 and up.
  const minScore = options.minScore ?? 0.2;

  const reportWith = (candidateCount: number, hits: RecallHit[]): RetrievalResult => ({
    hits,
    report: {
      query,
      owner,
      depth,
      depthLabel: policy.label,
      intent,
      intentLabel: INTENT_LABEL[intent],
      topK,
      contextTokens: options.contextTokens ?? policy.contextTokens,
      minScore,
      candidateCount,
      resultCount: hits.length,
      expandedCount: hits.filter((hit) => Boolean(hit.context)).length,
      durationMs: Date.now() - started,
    },
  });

  if (!enabled || !query.trim()) return reportWith(0, []);

  let index: MemoryHotIndex;
  try {
    index = await memoryIndexForOwner(owner);
  } catch {
    return reportWith(0, []);
  }
  const rows = index.rows;

  const embedder = await activeEmbedder();
  const pool = index.rows
    .map((record, position) => ({ record, tokens: index.tokenSets[position] }))
    .filter(({ record }) => record.owner === owner && record.embedder === embedder.tag)
    .filter(({ record }) => !options.kinds || options.kinds.includes(record.kind))
    .filter(
      ({ record }) => options.createdAfter === undefined || record.createdAt >= options.createdAfter,
    )
    .filter(
      ({ record }) =>
        options.createdBefore === undefined || record.createdAt <= options.createdBefore,
    )
    .filter(
      ({ record }) =>
        !options.tags?.length || options.tags.some((tag) => record.tags.includes(tag)),
    );

  if (!pool.length) return reportWith(0, []);

  let probe: number[];
  try {
    [probe] = await vectorize([query], embedder, { query: true });
  } catch {
    // The encoder is unavailable; an empty context is honest, comparing the
    // query in another space would return noise with confident scores.
    return reportWith(pool.length, []);
  }

  const queryTokens = new Set(lexicalTokens(query));
  const hits = diversifyHits(
    pool
      .map(({ record, tokens }) => {
        const semantic = Math.max(0, Math.min(1, cosine(probe, record.vector)));
        const lexical = lexicalCoverageFromTokens(queryTokens, tokens);
        const base = hybridScore(semantic, lexical, record.pinned === true);
        const age = Math.max(0, now - record.createdAt);
        const recency =
          intent === 'recent'
            ? Math.exp(-age / (90 * 24 * 60 * 60 * 1000))
            : 0;
        const score = Math.min(
          1,
          base + recency * 0.12 + (intent === 'exact' ? lexical * 0.15 : 0),
        );
        return {
          record,
          score,
          semantic,
          lexical,
        };
      })
      // Preserve the old semantic-only floor while letting strong keyword
      // matches enter even when their vector similarity is modest.
      .filter((hit) => hit.score > minScore || hit.semantic > minScore)
      .sort((a, b) => b.score - a.score),
    topK,
  );

  return reportWith(pool.length, expandHitContext(hits, rows));
}

export async function retrieve(
  query: string,
  owner: string,
  options: RetrieveOptions = {},
): Promise<RecallHit[]> {
  return (await retrieveWithReport(query, owner, options)).hits;
}

export function recall(query: string, owner: string, topK = 4): Promise<RecallHit[]> {
  return retrieve(query, owner, { topK });
}

/* ------------------------------------------------------------------ */
/* Reindexing: switching the embedder strands every stored vector, so the */
/* library needs to be re-embedded. Chunk text is persisted, which is what */
/* makes this possible without asking the user to paste anything again.    */
/* ------------------------------------------------------------------ */

/** Tag the active embedder would get for a prospective configuration. */
export function embedderTagFor(
  mode: 'api' | 'local' | 'hash',
  localModelId: string,
  endpoint: { model: string; apiKey: string; baseUrl: string } | undefined,
): string {
  if (mode === 'api' && endpoint && endpoint.apiKey.trim().length > 8 && endpoint.baseUrl.trim()) {
    return apiEmbedderTag(endpoint);
  }
  if (mode === 'local') return `local:${localModelId}`;
  return 'hash';
}

export type ReindexEstimate = {
  targetTag: string;
  targetLabel: string;
  docs: number;
  chunks: number;
  chars: number;
  tokens: number;
};

/**
 * What a reindex would touch: only rows whose tag differs from the target.
 * Pure local read, no network and no model call.
 */
export async function estimateReindex(owner: string, targetTag?: string): Promise<ReindexEstimate> {
  const embedder = await activeEmbedder();
  const tag = targetTag ?? embedder.tag;
  let rows: MemoryRecord[] = [];
  try {
    rows = await memoryRowsForOwner(owner);
  } catch {
    rows = [];
  }
  const pending = rows.filter(
    (row) => row.owner === owner && row.source && row.embedder !== tag,
  );
  const docs = new Set(pending.map((row) => row.source!.docId));
  const chars = pending.reduce((sum, row) => sum + row.text.length, 0);
  const tokens = pending.reduce((sum, row) => sum + approximateTokens(row.text), 0);
  return {
    targetTag: tag,
    targetLabel: tag === embedder.tag ? embedder.label : tag.replace(/^(api|local):/, ''),
    docs: docs.size,
    chunks: pending.length,
    chars,
    tokens,
  };
}

export type IndexHealth = {
  tag: string;
  label: string;
  totalDocs: number;
  pendingDocs: number;
  pendingChunks: number;
  pendingChars: number;
};

/**
 * "Is the library searchable right now?" — the knowledge panel shows this so a
 * stale index is visible instead of discovered when a citation goes missing.
 */
export async function indexHealth(owner: string): Promise<IndexHealth> {
  const embedder = await activeEmbedder();
  const [docs, estimate] = await Promise.all([
    listDocuments(owner).catch(() => []),
    estimateReindex(owner, embedder.tag).catch(() => null),
  ]);
  return {
    tag: embedder.tag,
    label: embedder.label,
    totalDocs: docs.length,
    pendingDocs: estimate?.docs ?? 0,
    pendingChunks: estimate?.chunks ?? 0,
    pendingChars: estimate?.chars ?? 0,
  };
}

export type ReindexProgress = {
  totalDocs: number;
  totalChunks: number;
  doneDocs: number;
  doneChunks: number;
  failedDocs: number;
};

export type ReindexResult = ReindexProgress & { cancelled: boolean };

const REINDEX_BATCH = 16;
const REINDEX_RETRIES = 3;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Re-embeds documents whose tag differs from the active embedder.
 *
 * Per document: compute every chunk vector first, then write in one go, so a
 * failure or cancel can never leave a document half in the new space. Old
 * vectors are only overwritten after the new ones exist, and the text itself
 * is never touched — the worst case is "temporarily unsearchable", not data
 * loss.
 */
export async function reindexDocuments(
  owner: string,
  options: {
    onProgress?: (progress: ReindexProgress) => void;
    shouldCancel?: () => boolean;
    batchSize?: number;
  } = {},
): Promise<ReindexResult> {
  const embedder = await activeEmbedder();
  const batchSize = options.batchSize ?? REINDEX_BATCH;

  let rows: MemoryRecord[] = [];
  try {
    rows = await memoryRowsForOwner(owner);
  } catch {
    rows = [];
  }

  const pending = rows.filter(
    (row) => row.owner === owner && row.source && row.embedder !== embedder.tag,
  );
  const byDoc = new Map<string, MemoryRecord[]>();
  for (const row of pending) {
    const key = row.source!.docId;
    const list = byDoc.get(key) ?? [];
    list.push(row);
    byDoc.set(key, list);
  }
  for (const list of byDoc.values()) list.sort((a, b) => (a.source!.chunk ?? 0) - (b.source!.chunk ?? 0));

  const progress: ReindexProgress = {
    totalDocs: byDoc.size,
    totalChunks: pending.length,
    doneDocs: 0,
    doneChunks: 0,
    failedDocs: 0,
  };
  const report = () => options.onProgress?.({ ...progress });
  report();

  let cancelled = false;

  for (const chunks of byDoc.values()) {
    if (options.shouldCancel?.()) {
      cancelled = true;
      break;
    }
    // A second switch mid-run would mix two spaces under one tag.
    const current = await activeEmbedder();
    if (current.tag !== embedder.tag) {
      cancelled = true;
      break;
    }

    let aborted = false;
    const vectors: number[][] = [];
    try {
      for (let i = 0; i < chunks.length; i += batchSize) {
        if (options.shouldCancel?.()) {
          aborted = true;
          cancelled = true;
          break;
        }
        const slice = chunks.slice(i, i + batchSize);
        let attempt = 0;
        let batch: number[][] | null = null;
        while (!batch) {
          try {
            batch = await vectorize(slice.map((row) => row.text), embedder);
          } catch (error) {
            attempt += 1;
            if (attempt >= REINDEX_RETRIES) throw error;
            await wait(600 * 2 ** (attempt - 1));
          }
        }
        vectors.push(...batch);
        progress.doneChunks += slice.length;
        report();
        await wait(0);
      }
    } catch {
      progress.failedDocs += 1;
      report();
      continue;
    }

    if (aborted || vectors.length !== chunks.length) continue;

    for (let i = 0; i < chunks.length; i += 1) {
      await put(STORES.memories, { ...chunks[i], vector: vectors[i], embedder: embedder.tag });
    }
    progress.doneDocs += 1;
    report();
  }

  return { ...progress, cancelled };
}

export type DocumentSummary = {
  docId: string;
  title: string;
  chunks: number;
  cards: number;
  chars: number;
  createdAt: number;
};

/** Guards against a paste of several megabytes turning into thousands of rows. */
const MAX_CHUNKS = 1200;

/** Embed long documents in modest batches so an API/local encoder is not asked to swallow 1200 chunks at once. */
const EMBED_BATCH = 16;

export async function rememberDocument(input: {
  owner: string;
  title: string;
  text: string;
}): Promise<DocumentSummary> {
  const body = input.text.trim();
  if (body.length < 20) throw new Error('内容太短，至少需要 20 个字');

  const chunks = chunkText(body);
  if (!chunks.length) throw new Error('没有可入库的内容');
  if (chunks.length > MAX_CHUNKS) {
    throw new Error(`文档过长（${chunks.length} 段，上限 ${MAX_CHUNKS} 段），请拆分后再入库`);
  }

  const docId = opaqueId('doc');
  const title = input.title.trim().slice(0, 80) || `未命名资料 ${new Date().toLocaleDateString('zh-CN')}`;
  const includeCard = chunks.length > 1;
  const cardText = includeCard ? `${title}：${summarizeText(body)}` : '';
  const texts = [...chunks.map((chunk) => chunk.text), ...(includeCard ? [cardText] : [])];

  // The whole document goes into one space: either every chunk is encoded by
  // the selected encoder, or all of them fall back to hash and are tagged so.
  let embedder = await activeEmbedder();
  let vectorsFinal: number[][] = [];
  try {
    for (let start = 0; start < texts.length; start += EMBED_BATCH) {
      const batch = texts.slice(start, start + EMBED_BATCH);
      const encoded = await vectorize(batch, embedder);
      vectorsFinal.push(...encoded);
    }
    if (vectorsFinal.length !== texts.length) {
      throw new Error('编码器返回的向量数量不足');
    }
  } catch {
    embedder = HASH_FALLBACK;
    vectorsFinal = texts.map((text) => hashEmbed(text));
  }

  const now = Date.now();

  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];
    const record: MemoryRecord = {
      id: opaqueId('mem'),
      owner: input.owner,
      kind: 'doc',
      text: chunk.text.slice(0, 1200),
      vector: vectorsFinal[index] ?? hashEmbed(chunk.text),
      embedder: embedder.tag,
      tags: ['rag', title],
      createdAt: now + index,
      source: { docId, docTitle: title, chunk: chunk.index, total: chunks.length },
    };
    await put(STORES.memories, record);
  }

  if (includeCard) {
    await put(STORES.memories, {
      id: opaqueId('mem'),
      owner: input.owner,
      kind: 'card',
      text: cardText,
      vector: vectorsFinal[chunks.length] ?? hashEmbed(cardText),
      embedder: embedder.tag,
      tags: ['rag', 'card', title],
      createdAt: now + chunks.length,
      source: { docId, docTitle: title, chunk: 0, total: 1, card: true },
    });
  }

  return {
    docId,
    title,
    chunks: chunks.length,
    cards: includeCard ? 1 : 0,
    chars: body.length,
    createdAt: now,
  };
}

export async function listDocuments(owner: string): Promise<DocumentSummary[]> {
  const rows = await listMemories(owner);
  const grouped = new Map<string, DocumentSummary>();
  const cardCounts = new Map<string, number>();

  for (const row of rows) {
    if (!row.source) continue;
    if (row.source.card) {
      cardCounts.set(row.source.docId, (cardCounts.get(row.source.docId) ?? 0) + 1);
      continue;
    }
    const existing = grouped.get(row.source.docId);
    if (existing) {
      existing.chunks += 1;
      existing.chars += row.text.length;
    } else {
      grouped.set(row.source.docId, {
        docId: row.source.docId,
        title: row.source.docTitle,
        chunks: 1,
        cards: 0,
        chars: row.text.length,
        createdAt: row.createdAt,
      });
    }
  }

  for (const [docId, cards] of cardCounts) {
    const summary = grouped.get(docId);
    if (summary) summary.cards = cards;
  }

  return Array.from(grouped.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export type CardBackfillResult = { created: number; skipped: number; failed: number };

export type MemoryCardOrigin = 'project' | 'chat' | 'profile';

export type MemoryCardSpec = {
  /** Full source id, such as `project:<id>`, `chat:<id>` or `profile:<owner>`. */
  sourceId: string;
  title: string;
  text: string;
  tags: string[];
  origin: MemoryCardOrigin;
  createdAt: number;
  pinned?: boolean;
};

export type CardSyncResult = {
  created: number;
  updated: number;
  unchanged: number;
  failed: number;
};

/** Removes only summary cards belonging to one generated source. */
export async function forgetCardsForSource(owner: string, sourceId: string): Promise<number> {
  const rows = await listMemories(owner);
  const cards = rows.filter((row) => row.source?.card && row.source.docId === sourceId);
  await Promise.all(cards.map((row) => remove(STORES.memories, row.id)));
  return cards.length;
}

/**
 * Upserts generated project/chat/profile cards in the active embedding space.
 * Unchanged text keeps its existing vector; changed text is embedded in
 * batches. If the active encoder fails, no partial cards are written.
 */
export async function upsertMemoryCards(
  owner: string,
  specs: MemoryCardSpec[],
): Promise<CardSyncResult> {
  if (!specs.length) return { created: 0, updated: 0, unchanged: 0, failed: 0 };

  const embedder = await activeEmbedder();
  const rows = await listMemories(owner);
  const existingCards = new Map<string, MemoryRecord>();
  for (const row of rows) {
    if (row.kind === 'card' && row.source) existingCards.set(row.source.docId, row);
  }

  const work = specs.map((spec) => {
    const existing = existingCards.get(spec.sourceId);
    const needsVector =
      !existing || existing.text !== spec.text || existing.embedder !== embedder.tag;
    return { spec, existing, needsVector };
  });

  const pending = work.filter((item) => item.needsVector);
  const vectors: number[][] = [];
  if (pending.length) {
    try {
      for (let start = 0; start < pending.length; start += EMBED_BATCH) {
        const encoded = await vectorize(
          pending.slice(start, start + EMBED_BATCH).map((item) => item.spec.text),
          embedder,
        );
        vectors.push(...encoded);
      }
      if (vectors.length !== pending.length) throw new Error('编码器返回的向量数量不足');
    } catch {
      return {
        created: 0,
        updated: 0,
        unchanged: work.filter((item) => !item.needsVector).length,
        failed: pending.length,
      };
    }
  }

  let created = 0;
  let updated = 0;
  let unchanged = 0;
  let failed = 0;
  let vectorIndex = 0;
  for (const item of work) {
    const { spec, existing, needsVector } = item;
    const vector = needsVector ? vectors[vectorIndex++] : existing?.vector;
    if (!vector) {
      failed += 1;
      continue;
    }
    try {
      await put(STORES.memories, {
        id: existing?.id ?? opaqueId('mem'),
        owner,
        kind: 'card',
        text: spec.text,
        vector,
        embedder: embedder.tag,
        tags: spec.tags,
        createdAt: spec.createdAt,
        pinned: existing?.pinned ?? spec.pinned ?? false,
        source: {
          docId: spec.sourceId,
          docTitle: spec.title,
          chunk: 0,
          total: 1,
          card: true,
          origin: spec.origin,
        },
      } satisfies MemoryRecord);
      if (existing) {
        if (needsVector) updated += 1;
        else unchanged += 1;
      } else {
        created += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return { created, updated, unchanged, failed };
}

/**
 * Creates missing summary cards for existing multi-chunk documents. Only
 * documents whose chunks all belong to the active embedding space are touched;
 * switching models still requires a reindex, so cards never silently mix
 * spaces.
 */
export async function backfillDocumentCards(owner: string): Promise<CardBackfillResult> {
  const rows = await listMemories(owner);
  const byDocument = new Map<
    string,
    { docId: string; title: string; chunks: MemoryRecord[]; hasCard: boolean; createdAt: number }
  >();

  for (const row of rows) {
    if (!row.source) continue;
    const existing = byDocument.get(row.source.docId) ?? {
      docId: row.source.docId,
      title: row.source.docTitle,
      chunks: [],
      hasCard: false,
      createdAt: row.createdAt,
    };
    if (row.source.card) existing.hasCard = true;
    else existing.chunks.push(row);
    existing.createdAt = Math.max(existing.createdAt, row.createdAt);
    byDocument.set(row.source.docId, existing);
  }

  const candidates = Array.from(byDocument.values()).filter(
    (entry) => entry.chunks.length > 1 && !entry.hasCard,
  );
  if (!candidates.length) return { created: 0, skipped: 0, failed: 0 };

  const embedder = await activeEmbedder();
  const eligible = candidates.filter((entry) =>
    entry.chunks.every((row) => row.embedder === embedder.tag),
  );
  const skipped = candidates.length - eligible.length;
  if (!eligible.length) return { created: 0, skipped, failed: 0 };

  const pending = eligible.map((entry) => {
    const body = [...entry.chunks]
      .sort((a, b) => (a.source?.chunk ?? 0) - (b.source?.chunk ?? 0))
      .map((row) => row.text)
      .join('\n');
    return { entry, text: `${entry.title}：${summarizeText(body)}` };
  });

  const vectors: number[][] = [];
  try {
    for (let start = 0; start < pending.length; start += EMBED_BATCH) {
      const encoded = await vectorize(
        pending.slice(start, start + EMBED_BATCH).map((item) => item.text),
        embedder,
      );
      vectors.push(...encoded);
    }
    if (vectors.length !== pending.length) throw new Error('编码器返回的向量数量不足');
  } catch {
    return { created: 0, skipped, failed: pending.length };
  }

  let created = 0;
  let failed = 0;
  for (let index = 0; index < pending.length; index += 1) {
    const { entry, text } = pending[index];
    try {
      await put(STORES.memories, {
        id: opaqueId('mem'),
        owner,
        kind: 'card',
        text,
        vector: vectors[index],
        embedder: embedder.tag,
        tags: ['rag', 'card', entry.title],
        createdAt: Date.now() + index,
        source: { docId: entry.docId, docTitle: entry.title, chunk: 0, total: 1, card: true },
      });
      created += 1;
    } catch {
      failed += 1;
    }
  }

  return { created, skipped, failed };
}

export async function forgetDocument(owner: string, docId: string): Promise<void> {
  const rows = await listMemories(owner);
  await Promise.all(
    rows.filter((row) => row.source?.docId === docId).map((row) => remove(STORES.memories, row.id)),
  );
}

export async function listMemories(owner: string): Promise<MemoryRecord[]> {
  try {
    const rows = await memoryRowsForOwner(owner);
    return rows
      .filter((row) => row.owner === owner)
      .sort(
        (a, b) =>
          Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.createdAt - a.createdAt,
      );
  } catch {
    return [];
  }
}

/** Pins or unpins one memory; used by the memory list in settings. */
export async function setMemoryPinned(id: string, pinned: boolean): Promise<boolean> {
  try {
    const row = await get<MemoryRecord>(STORES.memories, id);
    if (!row) return false;
    await put(STORES.memories, { ...row, pinned });
    return true;
  } catch {
    return false;
  }
}

/**
 * Edits a standalone memory and re-embeds it. Source-backed chunks and cards
 * are read-only because their text is tied to a document or generated card.
 */
export async function updateMemoryText(id: string, nextText: string): Promise<MemoryRecord | null> {
  const text = nextText.trim();
  if (text.length < 6) return null;
  try {
    const row = await get<MemoryRecord>(STORES.memories, id);
    if (!row || row.source) return null;
    if (row.text === text) return row;

    const embedder = await activeEmbedder();
    let vector: number[];
    try {
      [vector] = await vectorize([text], embedder);
    } catch {
      return null;
    }
    const record: MemoryRecord = { ...row, text, vector, embedder: embedder.tag };
    await put(STORES.memories, record);
    return record;
  } catch {
    return null;
  }
}

export async function forget(id: string): Promise<void> {
  await remove(STORES.memories, id);
}

export async function forgetAll(owner: string): Promise<void> {
  const rows = await listMemories(owner);
  await Promise.all(rows.map((row) => remove(STORES.memories, row.id)));
}

/** Compact block appended to the system prompt so recall stays cheap. */
export function memoryContext(hits: RecallHit[]): string {
  if (!hits.length) return '';
  const lines = hits.map((hit, index) => `${index + 1}. [${hit.record.kind}] ${hit.record.text}`);
  return ['以下是这个人过去留下的偏好与上下文，保持连贯但不要生硬复述：', ...lines].join('\n');
}

/** Adapts retrieval hits to the numbered form the prompt builder expects. */
export function toRagSources(hits: RecallHit[]): RagSource[] {
  return hits.map((hit, index) => {
    const source = hit.record.source;
    const isCard = source?.card === true;
    return {
      order: index + 1,
      text: hit.context ?? hit.record.text,
      title: source?.docTitle,
      chunk: isCard ? undefined : source?.chunk,
      total: isCard ? undefined : source?.total,
      score: hit.score,
    };
  });
}
