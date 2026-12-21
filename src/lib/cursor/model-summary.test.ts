import { describe, expect, it } from 'vitest';
import { findModel } from '@/lib/engines';
import { cursorModelSummary } from './model-summary';

const gemma = findModel('gemma-3-270m');
const qwen = findModel('qwen3-0.6b');

describe('AI cursor model summary', () => {
  it('invites the user to choose a model when nothing is loaded', () => {
    expect(
      cursorModelSummary({
        downloading: false,
        progress: 0,
        cloudActive: false,
        apiModel: '',
      }),
    ).toEqual({
      title: '尚未加载模型',
      badge: '选择模型加载',
      tone: 'idle',
      state: 'idle',
    });
  });

  it('shows the full local model name and loaded state', () => {
    const summary = cursorModelSummary({
      downloading: false,
      progress: 0,
      cloudActive: false,
      apiModel: '',
      localActive: gemma,
    });
    expect(summary).toMatchObject({
      title: 'Gemma 3 270M',
      badge: '本地 · 已加载',
      tone: 'ready',
    });
  });

  it('shows the configured cloud model while API mode is active', () => {
    const summary = cursorModelSummary({
      downloading: false,
      progress: 0,
      cloudActive: true,
      apiModel: 'deepseek-chat',
    });
    expect(summary).toMatchObject({
      title: 'deepseek-chat',
      badge: '云端',
      tone: 'ready',
    });
  });

  it('shows a model name and percent while downloading', () => {
    const summary = cursorModelSummary({
      loadingModel: qwen,
      downloading: true,
      progress: 42,
      cloudActive: false,
      apiModel: '',
    });
    expect(summary).toMatchObject({
      title: 'Qwen3 0.6B',
      badge: '加载中 42%',
      tone: 'loading',
    });
  });

  it('shows a preparation label between click and the first progress bytes', () => {
    expect(
      cursorModelSummary({
        loadingModel: gemma,
        downloading: false,
        progress: 0,
        cloudActive: false,
        apiModel: '',
      }).badge,
    ).toBe('准备加载…');
  });
});
