import type { LocalModel } from '@/lib/engines';

export type CursorModelSummaryInput = {
  loadingModel?: LocalModel | null;
  downloading: boolean;
  progress: number;
  cloudActive: boolean;
  apiModel: string;
  localActive?: LocalModel | null;
};

export type CursorModelSummary = {
  title: string;
  badge: string;
  tone: 'idle' | 'loading' | 'ready';
  state: 'idle' | 'loading' | 'ready';
};

/**
 * The compact state shown in the AI box. Kept pure so the cursor can be tested
 * against local, cloud and in-flight states without a live WebGPU session.
 */
export function cursorModelSummary(input: CursorModelSummaryInput): CursorModelSummary {
  if (input.loadingModel) {
    return {
      title: input.loadingModel.label,
      badge: input.downloading ? `加载中 ${input.progress}%` : '准备加载…',
      tone: 'loading',
      state: 'loading',
    };
  }
  if (input.cloudActive) {
    return {
      title: input.apiModel || '云端模型',
      badge: '云端',
      tone: 'ready',
      state: 'ready',
    };
  }
  if (input.localActive) {
    return {
      title: input.localActive.label,
      badge: '本地 · 已加载',
      tone: 'ready',
      state: 'ready',
    };
  }
  return {
    title: '尚未加载模型',
    badge: '选择模型加载',
    tone: 'idle',
    state: 'idle',
  };
}
