import { describe, expect, it } from 'vitest';
import {
  ALL_LOCAL_MODELS,
  DEFAULT_ENGINE_PREFS,
  EMBED_THREAD_ARENA_MB,
  GPU_BASE_MB,
  LOCAL_EMBEDDINGS,
  LOCAL_TEXT,
  RETIRED_MODELS,
  RUNTIME_BASE_MB,
  THREAD_ARENA_MB,
  WASM_BUDGET_MB,
  MAX_FILE_MB,
  MAX_SHARD_MB,
  canRun,
  dtypeFor,
  exceedsWeightLimit,
  findModel,
  fitsTogether,
  formatBytes,
  normalisePrefs,
  poolPeakMB,
  roomFor,
  sessionPeakMB,
  sizeFor,
  sourceFor,
  splitOf,
  useModelRuntime,
  usedPools,
} from '@/lib/engines';

describe('local catalogue', () => {
  it('keeps ids unique and each task in its own list', () => {
    const ids = ALL_LOCAL_MODELS.map((model) => model.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(LOCAL_TEXT.every((model) => model.task === 'text')).toBe(true);
    expect(LOCAL_EMBEDDINGS.every((model) => model.task === 'embedding')).toBe(true);
  });

  it('points the defaults at models that exist', () => {
    expect(findModel(DEFAULT_ENGINE_PREFS.textModelId)?.task).toBe('text');
    expect(findModel(DEFAULT_ENGINE_PREFS.embeddingModelId)?.task).toBe('embedding');
  });

  it('quotes real weight sizes, never a fp32 graph', () => {
    for (const model of ALL_LOCAL_MODELS) {
      // Some repos publish only 4-bit/int8; at least one WebGPU precision has
      // to exist or the download button would have nothing to fetch.
      expect(model.sizesMB.fp16 > 0 || model.sizesMB.q4f16 > 0).toBe(true);
      if (model.sizesMB.q8 === 0) {
        // Some repos publish no int8 file at all; those must not offer WASM.
        expect(canRun(model, 'wasm')).toBe(false);
        continue;
      }
      if (model.sizesMB.fp16 > 0) {
        // fp16 must not be smaller than int8; that would be the fp32 figure.
        expect(model.sizesMB.fp16).toBeGreaterThanOrEqual(model.sizesMB.q8);
      }
    }
  });

  it('keeps the Qwen3-Embedding metadata the retrieval path needs', () => {
    const model = findModel('qwen3-embedding-0.6b');
    expect(model?.task).toBe('embedding');
    expect(model?.dims).toBe(1024);
    expect(model?.pooling).toBe('last_token');
    expect(model?.queryPrefix).toContain('retrieve relevant passages');
  });

  it('keeps explicit component counts aligned with the catalogue', () => {
    for (const model of ALL_LOCAL_MODELS) {
      for (const dtype of ['q8', 'fp16', 'q4f16'] as const) {
        const listed = model.weightFiles?.[dtype];
        if (!listed) continue;
        expect(listed).toHaveLength(model.weightSplit?.[dtype]?.files ?? 0);
      }
    }
  });

  it('can pin a model to the host that actually carries its files', () => {
    expect(sourceFor(findModel('qwen3-1.7b')!, 'modelscope')).toBe('huggingface');
    expect(sourceFor(findModel('qwen3-0.6b')!, 'modelscope')).toBe('modelscope');
    expect(sourceFor(findModel('qwen3-0.6b')!, 'huggingface')).toBe('huggingface');
  });

  it('retires the repos it stopped listing, so their weights stay removable', () => {
    const live = new Set(ALL_LOCAL_MODELS.map((model) => model.id));
    for (const model of RETIRED_MODELS) {
      expect(live.has(model.id)).toBe(false);
      expect(model.repo).toMatch(/.+\/.+/);
    }
    expect(RETIRED_MODELS.some((model) => model.id === DEFAULT_ENGINE_PREFS.textModelId)).toBe(
      false,
    );
  });
});

describe('sizeFor', () => {
  const model = LOCAL_TEXT[0];

  it('charges the precision that will be fetched', () => {
    expect(sizeFor(model, 'wasm')).toBe(model.sizesMB.q8);
    expect(sizeFor(model, 'auto')).toBe(model.sizesMB.q8);
    expect(sizeFor(model, 'webgpu')).toBe(model.sizesMB.fp16);
  });
});

describe('normalisePrefs', () => {
  it('replaces a retired model id with the default', () => {
    const prefs = normalisePrefs({ textModelId: 'qwen2.5-0.5b', embeddingModelId: 'e5-small' });
    expect(prefs.textModelId).toBe(DEFAULT_ENGINE_PREFS.textModelId);
    expect(prefs.embeddingModelId).toBe(DEFAULT_ENGINE_PREFS.embeddingModelId);
  });

  it('rejects a text id pointed at an embedding model', () => {
    expect(normalisePrefs({ textModelId: 'bge-m3' }).textModelId).toBe(
      DEFAULT_ENGINE_PREFS.textModelId,
    );
  });

  it('keeps a valid choice untouched', () => {
    const prefs = normalisePrefs({
      textModelId: 'qwen3-0.6b',
      embeddingModelId: 'bge-small-zh',
      textMode: 'local',
      backend: 'webgpu',
      source: 'huggingface',
    });
    expect(prefs.textModelId).toBe('qwen3-0.6b');
    expect(prefs.embeddingModelId).toBe('bge-small-zh');
    expect(prefs.textMode).toBe('local');
    expect(prefs.backend).toBe('webgpu');
    expect(prefs.source).toBe('huggingface');
  });

  it('repairs values that are not in the union', () => {
    const prefs = normalisePrefs({
      textMode: 'cloud' as never,
      embeddingMode: 'vector' as never,
      backend: 'cuda' as never,
      source: 'cdn' as never,
    });
    expect(prefs.textMode).toBe('api');
    expect(prefs.embeddingMode).toBe('hash');
    expect(prefs.backend).toBe('auto');
    expect(prefs.source).toBe('modelscope');
  });

  it('survives an empty store', () => {
    expect(normalisePrefs(null)).toEqual(DEFAULT_ENGINE_PREFS);
  });
});

describe('backend requirements', () => {
  it('offers a WASM path only where the int8 file fits the heap', () => {
    const light = findModel('qwen3-0.6b')!;
    const heavy = findModel('qwen2.5-1.5b')!;
    expect(canRun(light, 'wasm')).toBe(true);
    expect(canRun(light, 'webgpu')).toBe(true);
    // 1.5GB × 3 would be 5GB against a 3.4GB heap; the model is WebGPU-only.
    expect(canRun(heavy, 'wasm')).toBe(false);
    expect(canRun(heavy, 'webgpu')).toBe(true);
  });

  it('keeps every WebGPU-only model inside the GPU budget at 4 bits', () => {
    for (const model of LOCAL_TEXT.filter((row) => row.requires === 'webgpu')) {
      expect(model.sizesMB.q4f16).toBeGreaterThan(0);
      expect(fitsTogether([model], 'webgpu', 'q4f16')).toBe(true);
      // The card must not advertise a WASM path it cannot take. That is a
      // harder rule than the heap budget: the 270M would fit numerically, but
      // its external-data build fails to create a session on that path.
      expect(canRun(model, 'wasm')).toBe(false);
    }
  });

  it('drops the 3B decoder to 4 bits instead of downloading 5.9GB of fp16', () => {
    const llama = findModel('llama-3.2-3b')!;
    // fp16 shards fit the per-file ceiling but not the 6GB GPU pool, so the
    // loader has to resolve to the 4-bit file before the download starts.
    expect(exceedsWeightLimit(llama, 'fp16')).toBe(false);
    expect(dtypeFor(llama, 'webgpu')).toBe('q4f16');
    expect(splitOf(llama, 'q4f16')).toEqual({ files: 3, largestMB: 1999 });
    // 2.24GB × 1.15 + 128 + base still leaves room for an embedder beside it.
    expect(roomFor([], llama, 'webgpu', 'q4f16')).toBe(true);
  });

  it('falls back to 4-bit when the repo publishes no fp16 pair', () => {
    const mid = findModel('qwen3-1.7b')!;
    expect(mid.sizesMB.fp16).toBe(0);
    expect(dtypeFor(mid, 'webgpu')).toBe('q4f16');
    expect(sizeFor(mid, 'webgpu')).toBe(mid.sizesMB.q4f16);
    expect(dtypeFor(mid, 'webgpu', 'q4f16')).toBe('q4f16');
    // The external-data copy exists because the 1.4GB single-file graph aborts;
    // int8 on the WASM heap would still be too heavy for the scheduling budget.
    expect(canRun(mid, 'wasm')).toBe(false);
  });

  it('keeps the Qwen3.5 conditional class and its component files explicit', () => {
    const qwen = findModel('qwen3.5-0.8b')!;
    expect(qwen.conditionalClass).toBe('Qwen3_5ForConditionalGeneration');
    expect(qwen.weightFiles?.q4f16).toHaveLength(6);
    expect(qwen.weightFiles?.q4f16).toContain('vision_encoder_q4f16.onnx_data');
    expect(qwen.weightSplit?.q4f16?.files).toBe(6);
    expect(canRun(qwen, 'wasm')).toBe(false);
    expect(dtypeFor(qwen, 'webgpu', 'q4f16')).toBe('q4f16');
    expect(fitsTogether([qwen], 'webgpu', 'q4f16')).toBe(true);
  });

  it('adds Gemma 4 E2B as a high-memory conditional text model', () => {
    const gemma = findModel('gemma-4-e2b')!;
    expect(gemma.conditionalClass).toBe('Gemma4ForConditionalGeneration');
    expect(gemma.weightFiles?.q4f16).toHaveLength(8);
    expect(gemma.weightFiles?.q4f16).toContain('audio_encoder_q4f16.onnx_data');
    expect(gemma.sizesMB.q4f16).toBe(3225);
    expect(canRun(gemma, 'wasm')).toBe(false);
    // fp16 has a 4.48GB shard and can never load; the WebGPU path must resolve
    // directly to the 4-bit component set instead of downloading fp16 first.
    expect(dtypeFor(gemma, 'webgpu')).toBe('q4f16');
    expect(sizeFor(gemma, 'webgpu')).toBe(gemma.sizesMB.q4f16);
    expect(fitsTogether([gemma], 'webgpu', 'q4f16')).toBe(true);
  });
});

describe('weight ceiling', () => {
  it('never resolves a model to a file the runtime cannot open', () => {
    // 1.17GB loads, 1.36GB dies inside ORT; every default must stay under it.
    for (const model of ALL_LOCAL_MODELS) {
      for (const backend of ['wasm', 'webgpu'] as const) {
        // A pair the card does not offer cannot download anything, so it is
        // out of scope: canRun() already refuses it before the fetch.
        if (!canRun(model, backend)) continue;
        for (const precision of ['fp16', 'q4f16'] as const) {
          const dtype = dtypeFor(model, backend, precision);
          expect(exceedsWeightLimit(model, dtype)).toBe(false);
        }
      }
    }
  });

  it('measures the largest shard, not the sum of them', () => {
    const split = {
      ...findModel('qwen3-0.6b')!,
      sizesMB: { q8: 1600, fp16: 1600, q4f16: 1600 },
      weightSplit: { q8: { files: 4, largestMB: 400 } },
    };
    // 1.6GB total in four 400MB shards is fine; the same bytes in one file is not.
    expect(MAX_SHARD_MB).toBeGreaterThan(MAX_FILE_MB);
    expect(exceedsWeightLimit(split, 'q8')).toBe(false);
    expect(exceedsWeightLimit({ ...split, weightSplit: undefined }, 'q8')).toBe(true);
  });

  it('drops to 4-bit when fp16 alone would exceed the ceiling', () => {
    const heavy = findModel('qwen2.5-1.5b')!;
    // fp16 is 2.96GB; the 4-bit file is 1.17GB and is what actually loads.
    expect(exceedsWeightLimit(heavy, 'fp16')).toBe(true);
    expect(dtypeFor(heavy, 'webgpu', 'fp16')).toBe('q4f16');
    expect(exceedsWeightLimit(heavy, 'q4f16')).toBe(false);
  });
});

describe('memory budget', () => {
  const text = findModel('qwen3-0.6b')!;
  const small = findModel('bge-small-zh')!;
  const base = findModel('bge-base-zh')!;
  const m3 = findModel('bge-m3')!;

  const row = (model: typeof text, backend: 'wasm' | 'webgpu') => ({
    modelId: model.id,
    task: model.task,
    backend,
    threads: 2,
    peakMB: sessionPeakMB(model, backend),
  });

  it('fits a decoder and an embedder in the wasm heap', () => {
    expect(fitsTogether([text, small], 'wasm')).toBe(true);
    expect(fitsTogether([text, base], 'wasm')).toBe(true);
  });

  it('fits the Qwen3 embedder in both pools before offering it', () => {
    const qwen = findModel('qwen3-embedding-0.6b')!;
    expect(fitsTogether([qwen], 'wasm')).toBe(true);
    expect(fitsTogether([qwen], 'webgpu')).toBe(true);
  });

  it('refuses the wasm pair that would blow the 4GB ceiling', () => {
    // 0.6B + M3 leaves under 100MB between the estimate and 4GB.
    expect(fitsTogether([text, m3], 'wasm')).toBe(false);
  });

  it('allows the same pair on WebGPU, where sessions do not share that heap', () => {
    // Regression: 3× the fp16 weights (3.4GB) used to be charged against the
    // wasm budget, so a WebGPU decoder looked like it could not coexist with
    // anything — even though its weights sit in GPU buffers.
    expect(fitsTogether([text], 'webgpu')).toBe(true);
    expect(fitsTogether([text, base], 'webgpu')).toBe(true);
    expect(fitsTogether([text, m3], 'webgpu')).toBe(true);
  });

  it('estimates WebGPU from the buffers it actually allocates', () => {
    // fp16 weights are larger than int8, but they are uploaded once, not tripled.
    expect(sessionPeakMB(text, 'webgpu')).toBeGreaterThan(sizeFor(text, 'webgpu'));
    expect(sessionPeakMB(text, 'webgpu')).toBeLessThan(sessionPeakMB(text, 'wasm'));
  });

  it('charges each pool its own overhead exactly once', () => {
    expect(poolPeakMB([], 'wasm')).toBe(RUNTIME_BASE_MB);
    expect(poolPeakMB([], 'gpu')).toBe(GPU_BASE_MB);

    const residents = [row(text, 'wasm'), row(base, 'wasm')];
    expect(poolPeakMB(residents, 'wasm')).toBeLessThanOrEqual(WASM_BUDGET_MB);
    // A wasm session must not show up in the GPU figure.
    expect(poolPeakMB(residents, 'gpu')).toBe(GPU_BASE_MB);
    expect(usedPools(residents)).toEqual(['wasm']);
  });

  it('reads each resident backend instead of one global preference', () => {
    // A wasm embedder joins a GPU decoder: different pools, no eviction.
    expect(roomFor([row(text, 'webgpu')], base, 'wasm')).toBe(true);
    // The same pair the other way round still has to fit the wasm pool.
    expect(roomFor([row(text, 'wasm')], m3, 'wasm')).toBe(false);
  });

  it('lets a same-task load replace a session instead of counting both', () => {
    expect(roomFor([row(m3, 'wasm')], m3, 'wasm')).toBe(true);
  });

  it('charges one arena per worker, so threads raise the peak', () => {
    // The formula used to be blind to threads: `throughput` asked for four
    // instead of two and the estimate did not move.
    const two = sessionPeakMB(text, 'wasm', 'fp16', 2);
    const four = sessionPeakMB(text, 'wasm', 'fp16', 4);
    expect(four - two).toBe(THREAD_ARENA_MB * 2);

    // An embedder's arena is smaller, and no threads means no charge.
    expect(sessionPeakMB(base, 'wasm', 'fp16', 4) - sessionPeakMB(base, 'wasm', 'fp16', 0)).toBe(
      EMBED_THREAD_ARENA_MB * 4,
    );
    expect(sessionPeakMB(text, 'wasm')).toBe(sessionPeakMB(text, 'wasm', 'fp16', 0));
  });

  it('refuses a load once its own arenas no longer fit', () => {
    expect(fitsTogether([text], 'wasm', 'fp16', { text: 2 })).toBe(true);
    // 40 threads is unrealistic; it proves the argument reaches the decision
    // instead of being silently dropped.
    expect(fitsTogether([text], 'wasm', 'fp16', { text: 40 })).toBe(false);
    expect(roomFor([], text, 'wasm', 'fp16', 0)).toBe(true);
    expect(roomFor([], text, 'wasm', 'fp16', 40)).toBe(false);
  });
});

describe('runtime store', () => {
  const resident = (modelId: string, task: 'text' | 'embedding', peakMB: number) => ({
    modelId,
    task,
    backend: 'wasm' as const,
    threads: 2,
    peakMB,
  });

  it('keeps one session per task and swaps the old one out', () => {
    const store = useModelRuntime.getState();
    store.clearResident();
    store.setResident(resident('qwen3-0.6b', 'text', 1767));
    store.setResident(resident('bge-base-zh', 'embedding', 294));
    expect(useModelRuntime.getState().residents).toHaveLength(2);

    store.setResident(resident('bge-small-zh', 'embedding', 69));
    expect(useModelRuntime.getState().residents.map((row) => row.modelId)).toEqual([
      'qwen3-0.6b',
      'bge-small-zh',
    ]);
  });

  it('drops a single session without touching the pair', () => {
    const store = useModelRuntime.getState();
    store.clearResident();
    store.setResident(resident('qwen3-0.6b', 'text', 1767));
    store.setResident(resident('bge-base-zh', 'embedding', 294));
    store.dropResident('bge-base-zh');
    expect(useModelRuntime.getState().residents.map((row) => row.modelId)).toEqual(['qwen3-0.6b']);
  });
});

describe('formatBytes', () => {
  it('keeps small files visible instead of rounding them to 0 KB', () => {
    expect(formatBytes(320)).toBe('320 B');
    expect(formatBytes(1536)).toBe('2 KB');
    expect(formatBytes(0)).toBe('—');
  });
});
