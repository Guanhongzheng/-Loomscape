import { describe, expect, it } from 'vitest';
import {
  EVAL_CASES,
  extractJsonObject,
  runModelEvaluation,
  type EvalCase,
  type EvalModelInfo,
} from '@/lib/model-eval';

const model: EvalModelInfo = { id: 'test-model', label: 'Test model', backend: 'wasm', dtype: 'q8' };

function caseFor(id: string, check: (output: string) => boolean): EvalCase {
  return {
    id,
    category: 'qa',
    title: id,
    system: 'system',
    prompt: `prompt-${id}`,
    maxTokens: 16,
    checkLabel: 'check',
    check,
  };
}

describe('model eval checks', () => {
  it('accepts fenced and prose-wrapped JSON objects', () => {
    expect(extractJsonObject('```json\n{"action":"openTool","tool":"text"}\n```')).toEqual({
      action: 'openTool',
      tool: 'text',
    });
    expect(extractJsonObject('结果是 {"action":"openTool","tool":"text"}。')).toEqual({
      action: 'openTool',
      tool: 'text',
    });
    expect(extractJsonObject('not json')).toBeNull();
  });

  it('has a passing and failing path for every shipped prompt', () => {
    const samples: Record<string, { pass: string; fail: string }> = {
      summary: {
        pass: '旧书店藏在安静巷子里，只在夜里营业，客人喜欢慢慢翻书。',
        fail: '这是一段文字。',
      },
      rewrite: {
        pass: '建议重新评估这个方案，看看是否有更合适的做法。',
        fail: '这个方案不行，重做。',
      },
      translate: {
        pass: 'The old bookstore is open only at night and opens at ten.',
        fail: '旧书店只在夜里营业。',
      },
      storyboard: {
        pass: '镜头1：雨夜街道\n镜头2：推门进店\n镜头3：翻书特写',
        fail: '雨夜，一个人走进旧书店。',
      },
      qa: { pass: '晚上十点。', fail: '不知道。' },
      json: {
        pass: '{"action":"openTool","tool":"text"}',
        fail: '{"action":"askPage"}',
      },
    };
    for (const item of EVAL_CASES) {
      const sample = samples[item.id];
      expect(sample, item.id).toBeDefined();
      expect(item.check(sample.pass), `${item.id} pass`).toBe(true);
      expect(item.check(sample.fail), `${item.id} fail`).toBe(false);
    }
  });
});

describe('runModelEvaluation', () => {
  it('measures first token, total time, speed, and check outcomes', async () => {
    const pass = caseFor('pass', (output) => output.includes('ok'));
    const fail = caseFor('fail', (output) => output.includes('never'));
    let clock = 0;
    const run = await runModelEvaluation({
      model,
      cases: [pass, fail],
      now: () => {
        clock += 10;
        return clock;
      },
      generate: async (item, onToken) => {
        onToken('first');
        return item.id === 'pass' ? 'ok' : 'no';
      },
    });

    expect(run.results.map((row) => row.ok)).toEqual([true, false]);
    expect(run.results[0].firstTokenMs).not.toBeNull();
    expect(run.summary).toMatchObject({ total: 2, passed: 1, errors: 0 });
    expect(run.summary.charsPerSecond).toBeGreaterThan(0);
  });

  it('records an error and keeps going', async () => {
    const first = caseFor('first', () => true);
    const second = caseFor('second', () => true);
    const seen: string[] = [];
    const run = await runModelEvaluation({
      model,
      cases: [first, second],
      generate: async (item) => {
        seen.push(item.id);
        if (item.id === 'first') throw new Error('boom');
        return 'fine';
      },
    });
    expect(seen).toEqual(['first', 'second']);
    expect(run.results[0].error).toBe('boom');
    expect(run.results[1].ok).toBe(true);
    expect(run.summary.errors).toBe(1);
  });

  it('reports cancellation and does not launch another case', async () => {
    const controller = new AbortController();
    const seen: string[] = [];
    const run = await runModelEvaluation({
      model,
      cases: [caseFor('one', () => true), caseFor('two', () => true)],
      signal: controller.signal,
      generate: async (item) => {
        seen.push(item.id);
        controller.abort();
        throw new Error('stopped');
      },
    });
    expect(seen).toEqual(['one']);
    expect(run.cancelled).toBe(true);
    expect(run.results).toHaveLength(0);
  });
});
