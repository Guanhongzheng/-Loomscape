import type { Backend, ModelDtype } from '@/lib/engines';

/**
 * A small, repeatable browser-model baseline. The starter suite measures the
 * tasks Loomscape actually does (summary, rewrite, translation, storyboard,
 * reading comprehension and structured cursor-style output) rather than raw
 * benchmark leaderboard numbers. Results include latency, speed and a simple
 * automatic check; the full output is kept so a human can judge beyond pass/fail.
 */
export const EVAL_SUITE_VERSION = '2026.12-v1';

export type EvalCategory =
  | 'summary'
  | 'rewrite'
  | 'translate'
  | 'storyboard'
  | 'qa'
  | 'json';

export const EVAL_CATEGORY_LABEL: Record<EvalCategory, string> = {
  summary: '摘要',
  rewrite: '改写',
  translate: '翻译',
  storyboard: '分镜',
  qa: '问答',
  json: '结构化',
};

export type EvalCase = {
  id: string;
  category: EvalCategory;
  title: string;
  system: string;
  prompt: string;
  maxTokens: number;
  checkLabel: string;
  check: (output: string) => boolean;
};

const CJK = /[\u3400-\u9fff]/;

function trimmed(output: string) {
  return output.trim();
}

/**
 * Models sometimes wrap JSON in a fenced block or add a short prelude. The
 * checker is about the data the model produced, not about perfect formatting.
 */
export function extractJsonObject(output: string): Record<string, unknown> | null {
  const text = output.trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim();
  const candidate = fenced ?? text;
  const attempts = [candidate];
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) attempts.push(candidate.slice(start, end + 1));
  for (const attempt of attempts) {
    try {
      const parsed = JSON.parse(attempt);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // try the next shape
    }
  }
  return null;
}

function checkSummary(output: string) {
  const text = trimmed(output);
  if (!text || text.length > 120) return false;
  const hits = ['旧书店', '营业', '夜', '客人'].filter((word) => text.includes(word));
  return hits.length >= 2;
}

function checkRewrite(output: string) {
  const text = trimmed(output);
  return (
    text.includes('方案') &&
    !text.includes('不行') &&
    /(请|建议|考虑|能否|可以|重新评估|重新调整|重新安排)/.test(text)
  );
}

function checkTranslate(output: string) {
  const text = trimmed(output);
  return /bookstore/i.test(text) && /(night|evening)/i.test(text) && !CJK.test(text);
}

function checkStoryboard(output: string) {
  const text = trimmed(output);
  return [
    /镜头\s*1\s*[：:]/,
    /镜头\s*2\s*[：:]/,
    /镜头\s*3\s*[：:]/,
  ].every((pattern) => pattern.test(text));
}

function checkQa(output: string) {
  const text = trimmed(output);
  return /(十点|10\s*点|10:00|22:00|晚上\s*10)/.test(text);
}

function checkJson(output: string) {
  const parsed = extractJsonObject(output);
  return parsed?.action === 'openTool' && parsed?.tool === 'text';
}

export const EVAL_CASES: EvalCase[] = [
  {
    id: 'summary',
    category: 'summary',
    title: '中文摘要',
    system: '你是中文编辑。只输出最终答案，不要解释过程。',
    prompt:
      '请用不超过 60 字概括下面这段文字：\n\n旧书店藏在城市一条安静的巷子里，只在夜里营业。晚上十点开门，凌晨两点关门。店主说，夜里来的客人更愿意慢慢翻书，也更容易聊起自己的故事。',
    maxTokens: 128,
    checkLabel: '不超过 120 字，且包含至少两个关键信息',
    check: checkSummary,
  },
  {
    id: 'rewrite',
    category: 'rewrite',
    title: '礼貌改写',
    system: '你是中文编辑。只输出最终答案，不要解释过程。',
    prompt: '把下面这句话改写得更礼貌、更专业，只输出改写后的句子：\n\n这个方案不行，重新做。',
    maxTokens: 96,
    checkLabel: '保留「方案」，去掉「不行」，并带有礼貌表达',
    check: checkRewrite,
  },
  {
    id: 'translate',
    category: 'translate',
    title: '中译英',
    system: '你是翻译。只输出英文译文，不要解释。',
    prompt: 'Translate into English:\n\n旧书店只在夜里营业，晚上十点开门。',
    maxTokens: 128,
    checkLabel: '英文输出，包含 bookstore 与 night/evening',
    check: checkTranslate,
  },
  {
    id: 'storyboard',
    category: 'storyboard',
    title: '三镜分镜',
    system: '你是分镜编辑。只输出分镜，不要解释。',
    prompt:
      '为「雨夜，一个人走进旧书店」写 3 个分镜，每个镜头单独一行，必须分别以「镜头1：」「镜头2：」「镜头3：」开头。',
    maxTokens: 192,
    checkLabel: '包含镜头 1、2、3 三段',
    check: checkStoryboard,
  },
  {
    id: 'qa',
    category: 'qa',
    title: '依据资料问答',
    system: '你是细致的助手。只输出答案，不要解释。',
    prompt:
      '根据资料回答：旧书店几点开门？\n资料：旧书店只在夜里营业，晚上十点开门，凌晨两点关门。',
    maxTokens: 48,
    checkLabel: '答出晚上十点',
    check: checkQa,
  },
  {
    id: 'json',
    category: 'json',
    title: '结构化光标输出',
    system: '你是严格的结构化数据助手，只输出 JSON，不要 Markdown 代码块。',
    prompt:
      '把下面的请求转成 JSON，只包含 action 和 tool 两个字段：\n用户说：“打开文本创作，写一段城市夜晚的提纲。”\naction 必须是 "openTool"，tool 必须是 "text"。',
    maxTokens: 96,
    checkLabel: '返回合法 JSON，且 action/tool 正确',
    check: checkJson,
  },
];

export type EvalModelInfo = {
  id: string;
  label: string;
  backend?: Backend;
  dtype?: ModelDtype;
};

export type EvalCaseResult = {
  caseId: string;
  category: EvalCategory;
  title: string;
  checkLabel: string;
  output: string;
  ok: boolean;
  error?: string;
  firstTokenMs: number | null;
  totalMs: number;
  chars: number;
};

export type EvalSummary = {
  total: number;
  passed: number;
  errors: number;
  averageTotalMs: number;
  averageFirstTokenMs: number | null;
  charsPerSecond: number;
};

export type EvalRun = {
  suiteVersion: string;
  model: EvalModelInfo;
  startedAt: number;
  finishedAt: number;
  cancelled: boolean;
  planned: number;
  results: EvalCaseResult[];
  summary: EvalSummary;
};

export type EvalProgress = {
  completed: number;
  total: number;
  current?: EvalCase;
  result?: EvalCaseResult;
};

export type EvalGenerator = (
  item: EvalCase,
  onToken: (text: string) => void,
  signal: AbortSignal,
) => Promise<string>;

export type EvalRunInput = {
  model: EvalModelInfo;
  generate: EvalGenerator;
  cases?: readonly EvalCase[];
  signal?: AbortSignal;
  onProgress?: (progress: EvalProgress) => void;
  /** Injectable monotonic clock for deterministic duration tests. */
  now?: () => number;
};

export async function runModelEvaluation(input: EvalRunInput): Promise<EvalRun> {
  const cases = input.cases ?? EVAL_CASES;
  const now = input.now ?? (() => performance.now());
  const signal = input.signal ?? new AbortController().signal;
  const startedAt = Date.now();
  const results: EvalCaseResult[] = [];
  let cancelled = false;

  for (let index = 0; index < cases.length; index += 1) {
    if (signal.aborted) {
      cancelled = true;
      break;
    }
    const item = cases[index];
    input.onProgress?.({ completed: index, total: cases.length, current: item });
    const started = now();
    let firstTokenMs: number | null = null;
    let output = '';
    let error: string | undefined;

    try {
      output = await input.generate(
        item,
        (text) => {
          if (firstTokenMs === null && text.length > 0) firstTokenMs = now() - started;
        },
        signal,
      );
    } catch (caught) {
      if (signal.aborted) {
        cancelled = true;
        break;
      }
      error = caught instanceof Error ? caught.message : String(caught);
    }
    if (signal.aborted) {
      cancelled = true;
      break;
    }

    const totalMs = Math.max(0, now() - started);
    const chars = output.trim().length;
    let ok = false;
    if (!error) {
      try {
        ok = item.check(output);
      } catch {
        error = '自动检查执行失败';
      }
    }
    const result: EvalCaseResult = {
      caseId: item.id,
      category: item.category,
      title: item.title,
      checkLabel: item.checkLabel,
      output,
      ok,
      error,
      firstTokenMs,
      totalMs,
      chars,
    };
    results.push(result);
    input.onProgress?.({
      completed: index + 1,
      total: cases.length,
      result,
    });
  }

  const finishedAt = Date.now();
  const totalChars = results.reduce((sum, row) => sum + row.chars, 0);
  const totalMs = results.reduce((sum, row) => sum + row.totalMs, 0);
  const firstTokens = results
    .map((row) => row.firstTokenMs)
    .filter((value): value is number => value !== null);
  return {
    suiteVersion: EVAL_SUITE_VERSION,
    model: input.model,
    startedAt,
    finishedAt,
    cancelled: cancelled || signal.aborted,
    planned: cases.length,
    results,
    summary: {
      total: results.length,
      passed: results.filter((row) => row.ok).length,
      errors: results.filter((row) => row.error).length,
      averageTotalMs: results.length ? totalMs / results.length : 0,
      averageFirstTokenMs: firstTokens.length
        ? firstTokens.reduce((sum, value) => sum + value, 0) / firstTokens.length
        : null,
      charsPerSecond: totalMs > 0 ? totalChars / (totalMs / 1000) : 0,
    },
  };
}
