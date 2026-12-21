'use client';

import {
  canRun,
  dtypeFor,
  findModel,
  formatBytes,
  sizeFor,
  useEngines,
  useModelRuntime,
} from '@/lib/engines';
import { describeError } from '@/lib/errors';
import { detectBackend, loadModel, scanModelCache } from '@/lib/local-runtime';
import { roomFor, storageUsage } from '@/lib/storage';

export type CursorModelLoadResult = { ok: boolean; message: string };

/**
 * Load a local text model directly from the AI cursor. The settings page still
 * owns cache management and scheduling; this is the one-click path for the
 * cursor's own model button.
 */
export async function loadTextModelForCursor(modelId: string): Promise<CursorModelLoadResult> {
  if (typeof window === 'undefined') return { ok: false, message: '当前环境不能加载本地模型。' };

  const model = findModel(modelId);
  if (!model || model.task !== 'text') {
    return { ok: false, message: '找不到这个本地文本模型。' };
  }

  const engines = useEngines.getState();
  if (!engines.loaded) await engines.load();
  const prefs = useEngines.getState().prefs;
  const runtime = useModelRuntime.getState();

  if (runtime.models[model.id]?.state === 'downloading') {
    return { ok: false, message: '模型正在加载，请稍候。' };
  }

  if (runtime.residents.some((row) => row.modelId === model.id)) {
    await useEngines.getState().patch({ textMode: 'local', textModelId: model.id });
    return { ok: true, message: `已切换到 ${model.label}` };
  }

  const backend = await detectBackend(prefs.backend);
  if (!canRun(model, backend)) {
    const message = `${model.label} 需要 WebGPU 后端；当前配置是 ${backend.toUpperCase()}。`;
    useModelRuntime.getState().set(model.id, { state: 'error', progress: 0, backend, message });
    return { ok: false, message };
  }

  const dtype = dtypeFor(model, backend, prefs.gpuPrecision);
  const cache = await scanModelCache([model]);
  if (!cache[model.id]?.[dtype]) {
    const usage = await storageUsage();
    const need = sizeFor(model, backend, prefs.gpuPrecision) * 1024 * 1024;
    if (!roomFor(usage, need)) {
      const message = `存储空间不足：${model.label} 还需要约 ${formatBytes(need)}。`;
      useModelRuntime.getState().set(model.id, { state: 'error', progress: 0, message });
      return { ok: false, message };
    }
  }

  useModelRuntime.getState().set(model.id, {
    state: 'downloading',
    progress: 0,
    file: undefined,
    loaded: undefined,
    total: undefined,
    message: undefined,
  });

  try {
    await loadModel(model, {
      source: prefs.source,
      backendPreference: prefs.backend,
      precision: prefs.gpuPrecision,
      report: true,
    });
    await useEngines.getState().patch({ textMode: 'local', textModelId: model.id });
    return { ok: true, message: `已加载 ${model.label}` };
  } catch (error) {
    const current = useModelRuntime.getState().models[model.id];
    const message = describeError(error);
    useModelRuntime.getState().set(model.id, {
      state: 'error',
      progress: current?.progress ?? 0,
      file: current?.file,
      loaded: current?.loaded,
      total: current?.total,
      message,
    });
    return { ok: false, message: `${model.label} 加载失败：${message}` };
  }
}
