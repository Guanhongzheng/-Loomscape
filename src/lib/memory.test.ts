import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { STORES, all, clear, put, remove, resetConnection, setPref } from '@/lib/db';
import { DEFAULT_ENGINE_PREFS, findModel, useEngines } from '@/lib/engines';
import { useEndpoints } from '@/lib/endpoint-store';
import { EMPTY_ENDPOINTS } from '@/lib/providers';
import {
  MEMORY_DEPTH_POLICY,
  approximateTokens,
  apiEmbedderTag,
  backfillDocumentCards,
  contextBudgetFor,
  detectQueryIntent,
  diversifyHits,
  embedderTagFor,
  embeddingInput,
  expandHitContext,
  hybridScore,
  indexHealth,
  lexicalCoverage,
  lexicalTokens,
  listDocuments,
  listMemories,
  migrateEmbedderTags,
  remember,
  rememberDocument,
  retrieve,
  retrieveWithReport,
  setMemoryPrefs,
  setMemoryPinned,
  summarizeText,
  updateMemoryText,
  toRagSources,
  type MemoryRecord,
  type RecallHit,
} from '@/lib/memory';

describe('retrieve scope', () => {
  beforeEach(async () => {
    resetConnection();
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase('loomscape');
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
      request.onblocked = () => resolve();
    });
    await clear(STORES.memories).catch(() => undefined);
    await setMemoryPrefs({ enabled: true, depth: 'high' });
  });

  it('excludes assistant chatter when the caller asks for documents only', async () => {
    // Finished answers are stored as `note`; feeding them back as sources made
    // the model quote itself, which is what users read as repetition.
    await remember({
      owner: 'usr_1',
      kind: 'note',
      text: '旧书店只在夜里营业，晚上十点开门，凌晨两点关门。',
      tags: ['chat'],
    });
    await remember({
      owner: 'usr_1',
      kind: 'doc',
      text: '旧书店的营业时间写在门边的木牌上：夜里十点到凌晨两点。',
      tags: ['doc'],
    });

    const scoped = await retrieve('旧书店几点开门', 'usr_1', {
      topK: 4,
      kinds: ['doc', 'text', 'story'],
    });
    expect(scoped.length).toBeGreaterThan(0);
    expect(scoped.every((hit) => hit.record.kind !== 'note')).toBe(true);

    const unscoped = await retrieve('旧书店几点开门', 'usr_1', { topK: 4 });
    expect(unscoped.some((hit) => hit.record.kind === 'note')).toBe(true);
  });

  it('drops a weak match instead of feeding it to the model', async () => {
    // Measured 0.144 before the floor moved: a short arithmetic question
    // "matched" a camera-settings note, and the answer came from that note.
    await remember({
      owner: 'usr_1',
      kind: 'doc',
      text: '拍摄参数：ISO 400，快门 1/60，光圈 f/2.8，白平衡 4200K。',
    });
    const hits = await retrieve('10-3是多少', 'usr_1', { topK: 4, kinds: ['doc'] });
    expect(hits).toEqual([]);
  });

  it('keeps owners apart', async () => {
    await remember({ owner: 'usr_1', kind: 'doc', text: '夜里的旧书店十点开门。' });
    const hits = await retrieve('旧书店开门时间', 'usr_2', { topK: 4 });
    expect(hits).toEqual([]);
  });

  it('does not drop older memories before similarity ranking', async () => {
    await setMemoryPrefs({ enabled: true, depth: 'mid' });
    const old = await remember({
      owner: 'usr_1',
      kind: 'doc',
      text: '最早的唯一答案：旧书店凌晨两点关门。',
    });
    expect(old).not.toBeNull();
    await put(STORES.memories, { ...old!, createdAt: 1 });

    for (let index = 0; index < 40; index += 1) {
      await remember({
        owner: 'usr_1',
        kind: 'doc',
        text: `后来的干扰记忆 ${index}：旧书店晚上十点开门。`,
      });
    }

    const hits = await retrieve('最早的唯一答案：旧书店凌晨两点关门。', 'usr_1');
    expect(hits.some((hit) => hit.record.id === old!.id)).toBe(true);
  });

  it('keeps the original text of a long single memory', async () => {
    const text = '长'.repeat(900);
    const record = await remember({ owner: 'usr_1', kind: 'doc', text });
    expect(record?.text).toHaveLength(900);
  });

  it('maps depth to an effort budget instead of a row window', () => {
    expect(MEMORY_DEPTH_POLICY.low.topK).toBeLessThan(MEMORY_DEPTH_POLICY.mid.topK);
    expect(MEMORY_DEPTH_POLICY.mid.contextTokens).toBeGreaterThan(
      MEMORY_DEPTH_POLICY.low.contextTokens,
    );
  });

  it('ingests a document beyond the old 240-chunk ceiling', async () => {
    const blocks = Array.from(
      { length: 300 },
      (_, index) => `第${index}段：${'长'.repeat(400)}`,
    );
    const summary = await rememberDocument({
      owner: 'usr_1',
      title: '长资料',
      text: blocks.join('\n\n'),
    });
    expect(summary.chunks).toBeGreaterThan(240);

    const docs = await listDocuments('usr_1');
    expect(docs[0].chunks).toBe(summary.chunks);
    const rows = await listMemories('usr_1');
    expect(rows.some((row) => row.kind === 'card' && row.source?.docId === summary.docId)).toBe(
      true,
    );
    const cardHits = await retrieve('长资料', 'usr_1', { kinds: ['card'], topK: 2 });
    expect(cardHits.some((hit) => hit.record.kind === 'card')).toBe(true);
  });

  it('builds an extractive document summary that stays within the character budget', () => {
    const source = Array.from(
      { length: 20 },
      (_, index) => `旧书店的灯光很暖，门口有一盏黄灯。第${index}次经过下雨的街。`,
    ).join('');
    const summary = summarizeText(source, 80);
    expect(summary.length).toBeLessThanOrEqual(80);
    expect(summary).toContain('旧书店');
    expect(summary.length).toBeLessThan(source.length);
  });

  it('backfills a missing summary card for an existing document', async () => {
    const paragraph = '旧书店只在夜里营业，门口的灯很暖。'.repeat(15);
    const summary = await rememberDocument({
      owner: 'usr_1',
      title: '旧资料',
      text: `${paragraph}\n\n${paragraph}`,
    });
    expect(summary.chunks).toBe(2);

    const card = (await listMemories('usr_1')).find((row) => row.kind === 'card');
    expect(card).toBeTruthy();
    await remove(STORES.memories, card!.id);
    expect((await listDocuments('usr_1'))[0].cards).toBe(0);

    const result = await backfillDocumentCards('usr_1');
    expect(result).toEqual({ created: 1, skipped: 0, failed: 0 });
    expect((await listDocuments('usr_1'))[0].cards).toBe(1);
  });

  it('pins and unpins a memory', async () => {
    const record = await remember({
      owner: 'usr_1',
      kind: 'text',
      text: '旧书店的预告要先写雨，再写门铃。',
    });
    expect(record).not.toBeNull();

    expect(await setMemoryPinned(record!.id, true)).toBe(true);
    const pinned = await listMemories('usr_1');
    expect(pinned.find((row) => row.id === record!.id)?.pinned).toBe(true);

    expect(await setMemoryPinned(record!.id, false)).toBe(true);
    const unpinned = await listMemories('usr_1');
    expect(unpinned.find((row) => row.id === record!.id)?.pinned).toBe(false);
  });

  it('edits standalone memories but keeps source-backed fragments read-only', async () => {
    const record = await remember({
      owner: 'usr_1',
      kind: 'text',
      text: '旧书店的灯很暖。',
    });
    const edited = await updateMemoryText(record!.id, '旧书店的灯是黄色的。');
    expect(edited?.text).toBe('旧书店的灯是黄色的。');

    const paragraph = '旧书店只在夜里营业，门口的灯很暖。'.repeat(15);
    const doc = await rememberDocument({
      owner: 'usr_1',
      title: '长资料',
      text: `${paragraph}\n\n${paragraph}`,
    });
    expect(doc.chunks).toBe(2);
    const chunk = (await listMemories('usr_1')).find((row) => row.kind === 'doc');
    expect(await updateMemoryText(chunk!.id, '不能直接改写的片段内容')).toBeNull();
    expect(await updateMemoryText(record!.id, '太短')).toBeNull();
  });

  it('refreshes the owner hot index after a memory is written', async () => {
    await retrieve('旧书店', 'usr_1');
    await remember({
      owner: 'usr_1',
      kind: 'doc',
      text: '旧书店的灯是黄色的。',
    });
    const hits = await retrieve('旧书店的灯是黄色的', 'usr_1');
    expect(hits.some((hit) => hit.record.text.includes('灯是黄色'))).toBe(true);
  });

  it('applies time and tag filters before ranking', async () => {
    const old = await remember({
      owner: 'usr_1',
      kind: 'text',
      text: '旧书店的旧记忆：门口有雨。',
      tags: ['project-a'],
    });
    await put(STORES.memories, { ...old!, createdAt: 1 });
    await remember({
      owner: 'usr_1',
      kind: 'text',
      text: '旧书店的新记忆：门口有灯。',
      tags: ['project-b'],
    });

    const tagged = await retrieveWithReport('旧书店', 'usr_1', {
      kinds: ['text'],
      tags: ['project-a'],
    });
    expect(tagged.hits.length).toBeGreaterThan(0);
    expect(tagged.hits.every((hit) => hit.record.tags.includes('project-a'))).toBe(true);

    const recent = await retrieveWithReport('旧书店', 'usr_1', {
      kinds: ['text'],
      createdAfter: Date.now() - 1_000,
    });
    expect(recent.hits.every((hit) => hit.record.createdAt > 1)).toBe(true);
    expect(recent.hits.length).toBeGreaterThan(0);
  });

  it('detects recent and exact query intents', () => {
    expect(detectQueryIntent('上次我们聊到哪')).toBe('recent');
    expect(detectQueryIntent('把原文第 3 段发我')).toBe('exact');
    expect(detectQueryIntent('旧书店几点关门')).toBe('balanced');
  });

  it('reserves model output and history before spending the depth budget', () => {
    expect(contextBudgetFor('mid', { contextWindow: 32_768 })).toBe(2800);
    expect(
      contextBudgetFor('high', {
        contextWindow: 4096,
        outputTokens: 1000,
        historyTokens: 1000,
      }),
    ).toBe(1584);
    expect(contextBudgetFor('low', { contextWindow: 1024, outputTokens: 1000 })).toBe(600);
  });

  it('returns a diagnostic report for the last retrieval', async () => {
    await setMemoryPrefs({ enabled: true, depth: 'mid' });
    await remember({
      owner: 'usr_1',
      kind: 'doc',
      text: '旧书店的营业时间是夜里十点到凌晨两点。',
    });
    const result = await retrieveWithReport('旧书店几点开门', 'usr_1');

    expect(result.hits.length).toBeGreaterThan(0);
    expect(result.report.depth).toBe('mid');
    expect(result.report.depthLabel).toBe('均衡');
    expect(result.report.intent).toBe('balanced');
    expect(result.report.intentLabel).toBe('常规');
    expect(result.report.topK).toBe(MEMORY_DEPTH_POLICY.mid.topK);
    expect(result.report.contextTokens).toBe(MEMORY_DEPTH_POLICY.mid.contextTokens);
    expect(result.report.candidateCount).toBeGreaterThanOrEqual(result.hits.length);
    expect(result.report.resultCount).toBe(result.hits.length);
    expect(result.report.expandedCount).toBe(0);
    expect(result.report.durationMs).toBeGreaterThanOrEqual(0);
    expect(result.hits[0].semantic).toBeGreaterThanOrEqual(0);
    expect(result.hits[0].lexical).toBeGreaterThanOrEqual(0);
  });
});

describe('hybrid retrieval helpers', () => {
  const record = (id: string, vector: number[]): MemoryRecord => ({
    id,
    owner: 'usr_1',
    kind: 'doc',
    text: id,
    vector,
    embedder: 'hash',
    tags: [],
    createdAt: 1,
  });
  const hit = (id: string, vector: number[], score: number): RecallHit => ({
    record: record(id, vector),
    score,
  });

  it('tokenises CJK into bigrams and Latin words', () => {
    const tokens = lexicalTokens('旧书店 10-3 ABC');
    expect(tokens).toEqual(expect.arrayContaining(['旧书', '书店', '10', '3', 'abc']));
  });

  it('scores keyword coverage in 0..1', () => {
    expect(lexicalCoverage('旧书店几点开门', '夜里的旧书店十点开门')).toBeGreaterThan(0.5);
    expect(lexicalCoverage('旧书店几点开门', '拍摄参数：ISO 400，快门 1/60。')).toBe(0);
  });

  it('combines semantic and lexical signals', () => {
    expect(hybridScore(0.5, 0)).toBeCloseTo(0.325, 5);
    expect(hybridScore(0.5, 1)).toBeGreaterThan(hybridScore(0.5, 0));
  });

  it('gives a pinned memory a ranking bonus', () => {
    expect(hybridScore(0.5, 0, true)).toBeGreaterThan(hybridScore(0.5, 0, false));
  });

  it('prefers a diverse result over a near-duplicate', () => {
    const picked = diversifyHits(
      [hit('a', [1, 0], 0.95), hit('near-a', [0.99, 0.14], 0.94), hit('b', [0, 1], 0.75)],
      2,
    );
    expect(picked.map((item) => item.record.id)).toEqual(['a', 'b']);
  });

  it('adds adjacent document chunks as context without moving the citation anchor', () => {
    const docRecord = (id: string, chunk: number): MemoryRecord => ({
      ...record(id, [1, 0]),
      kind: 'doc',
      source: { docId: 'doc-1', docTitle: '品牌手册', chunk, total: 3 },
    });
    const rows = [docRecord('chunk-0', 0), docRecord('chunk-1', 1), docRecord('chunk-2', 2)];
    const expanded = expandHitContext([{ record: rows[1], score: 0.9 }], rows)[0];

    expect(expanded.record.id).toBe('chunk-1');
    expect(expanded.context).toContain('chunk-0');
    expect(expanded.context).toContain('chunk-2');
    const source = toRagSources([expanded])[0];
    expect(source.text).toContain('chunk-0');
    expect(source.chunk).toBe(1);
  });

  it('prepends the document summary card unless the card is already selected', () => {
    const docRecord = (id: string, chunk: number): MemoryRecord => ({
      ...record(id, [1, 0]),
      kind: 'doc',
      source: { docId: 'doc-1', docTitle: '品牌手册', chunk, total: 2 },
    });
    const card: MemoryRecord = {
      ...record('doc-card', [1, 0]),
      kind: 'card',
      text: 'doc-card text',
      source: { docId: 'doc-1', docTitle: '品牌手册', chunk: 0, total: 1, card: true },
    };
    const rows = [docRecord('chunk-0', 0), docRecord('chunk-1', 1), card];

    const expanded = expandHitContext([{ record: rows[1], score: 0.9 }], rows)[0];
    expect(expanded.context).toContain('doc-card text');
    expect(expanded.context).toContain('chunk-0');

    const withCard = expandHitContext(
      [
        { record: rows[1], score: 0.9 },
        { record: card, score: 0.8 },
      ],
      rows,
    );
    expect(withCard[0].context).not.toContain('doc-card text');
  });

  it('does not present a summary card as a verbatim chunk', () => {
    const card: RecallHit = {
      record: {
        ...record('card', [1, 0]),
        kind: 'card',
        source: { docId: 'doc-1', docTitle: '品牌手册', chunk: 0, total: 1, card: true },
      },
      score: 0.8,
    };
    const source = toRagSources([card])[0];
    expect(source.title).toBe('品牌手册');
    expect(source.chunk).toBeUndefined();
    expect(source.total).toBeUndefined();
  });
});

describe('reindex helpers', () => {
  it('counts CJK as one token per char and latin at a quarter', () => {
    expect(approximateTokens('城市夜晚')).toBe(4);
    expect(approximateTokens('city')).toBe(2);
    expect(approximateTokens('')).toBe(0);
  });

  it('tags every embedder source distinctly', () => {
    const endpoint = { model: 'text-embedding-v3', apiKey: 'sk-1234567890', baseUrl: 'https://x/v1' };
    expect(embedderTagFor('api', 'bge', endpoint)).toBe(apiEmbedderTag(endpoint));
    expect(embedderTagFor('api', 'bge', { ...endpoint, apiKey: '' })).toBe('hash');
    expect(embedderTagFor('local', 'bge-base-zh', endpoint)).toBe('local:bge-base-zh');
    expect(embedderTagFor('hash', 'bge-base-zh', endpoint)).toBe('hash');
  });

  it('prefixes Qwen3 retrieval queries but never the stored passages', () => {
    const qwen = findModel('qwen3-embedding-0.6b')!;
    const bge = findModel('bge-base-zh')!;
    expect(embeddingInput(qwen, '旧书店几点开门', true)).toBe(
      `${qwen.queryPrefix}旧书店几点开门`,
    );
    expect(embeddingInput(qwen, '旧书店只在夜里营业', false)).toBe('旧书店只在夜里营业');
    expect(embeddingInput(bge, '旧书店几点开门', true)).toBe('旧书店几点开门');
  });
});

describe('embedder tag migration', () => {
  beforeEach(async () => {
    resetConnection();
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase('loomscape');
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
    });
    resetConnection();
    await setPref('embed.tagVersion', 1);
    useEngines.setState({ loaded: true, prefs: { ...DEFAULT_ENGINE_PREFS, embeddingMode: 'api' } });
    useEndpoints.setState({
      loaded: true,
      endpoints: {
        ...EMPTY_ENDPOINTS,
        embedding: {
          ...EMPTY_ENDPOINTS.embedding,
          baseUrl: 'https://api.example.com/v1',
          apiKey: 'sk-test-123456',
          model: 'text-embedding-v3',
        },
      },
      health: { text: false, image: false, speech: false, embedding: false, vision: false },
    });
  });

  it('completes a legacy tag without touching the vector or text', async () => {
    await put(STORES.memories, {
      id: 'row-1',
      owner: 'usr_1',
      kind: 'doc',
      text: '旧的资料',
      vector: [0.1, 0.2],
      embedder: 'api:text-embedding-v3',
      tags: [],
      createdAt: 1,
      source: { docId: 'doc-1', docTitle: '资料', chunk: 0, total: 1 },
    });

    expect(await migrateEmbedderTags()).toBe(1);

    const rows = await all<MemoryRecord>(STORES.memories);
    expect(rows[0].embedder).toBe(
      apiEmbedderTag({ model: 'text-embedding-v3', baseUrl: 'https://api.example.com/v1' }),
    );
    expect(rows[0].vector).toEqual([0.1, 0.2]);
    expect(rows[0].text).toBe('旧的资料');
    expect(await migrateEmbedderTags()).toBe(0);
  });

  it('reports documents whose vectors belong to another space', async () => {
    await put(STORES.memories, {
      id: 'row-2',
      owner: 'usr_1',
      kind: 'doc',
      text: '另一批资料',
      vector: [0.3],
      embedder: 'api:text-embedding-v3@other',
      tags: [],
      createdAt: 2,
      source: { docId: 'doc-2', docTitle: '资料二', chunk: 0, total: 1 },
    });

    const health = await indexHealth('usr_1');
    expect(health.totalDocs).toBe(1);
    expect(health.pendingDocs).toBe(1);
    expect(health.pendingChunks).toBe(1);
  });

  it('keeps two providers with the same model name apart', () => {
    const a = apiEmbedderTag({ model: 'm', baseUrl: 'https://a.example.com/v1' });
    const b = apiEmbedderTag({ model: 'm', baseUrl: 'https://b.example.com/v1' });
    expect(a).not.toBe(b);
    expect(apiEmbedderTag({ model: 'm', baseUrl: 'https://A.example.com/v1/' })).toBe(a);
  });
});
