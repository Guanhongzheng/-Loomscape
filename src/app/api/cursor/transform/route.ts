import type { NextRequest } from 'next/server';
import { generateText } from 'ai';
import { buildLanguageModel } from '@/lib/server/model';
import { assertPublicUrl, jsonError, originAllowed, resolve } from '@/lib/server/upstream';
import {
  buildContextActionRequest,
  isCursorTextAction,
} from '@/lib/cursor/context-actions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type TransformBody = {
  action?: unknown;
  context?: unknown;
  instruction?: unknown;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  wire?: string;
};

export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return jsonError('来源不允许', 403);

  const body = (await request.json().catch(() => null)) as TransformBody | null;
  if (!body) return jsonError('请求体不是合法 JSON');

  if (!isCursorTextAction(body.action)) return jsonError('不支持的光标文本动作', 400);
  if (typeof body.context !== 'string' || !body.context.trim()) return jsonError('缺少上下文');

  const context = body.context.slice(0, 12_000);
  const instruction =
    typeof body.instruction === 'string' ? body.instruction.slice(0, 240) : '';

  const config = resolve('text', body);
  if (!config) return jsonError('尚未配置文本端点', 412);

  try {
    assertPublicUrl(config.baseUrl);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : '端点不可用', 400);
  }

  const spec = buildContextActionRequest(body.action, context, instruction);

  try {
    const model = buildLanguageModel({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      wire: body.wire,
    });
    const result = await generateText({
      model,
      system: spec.system,
      prompt: spec.prompt,
      temperature: spec.temperature,
      maxTokens: Math.min(spec.maxTokens, 900),
    });
    const text = result.text.trim();
    if (!text) return jsonError('模型没有返回内容', 422);
    return Response.json({ text, model: config.model });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : '文本处理失败', 502);
  }
}
