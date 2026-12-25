import type { NextRequest } from 'next/server';
import { generateText } from 'ai';
import { buildLanguageModel } from '@/lib/server/model';
import { sanitiseMessages } from '@/lib/server/messages';
import { assertPublicUrlResolved, jsonError, originAllowed, resolve } from '@/lib/server/upstream';
import { enforceRateLimit } from '@/lib/server/rate-limit';
import { serverKeyAccessAllowed } from '@/lib/server/request-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SocialAiBody = {
  messages?: unknown;
  system?: unknown;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  wire?: string;
  maxTokens?: unknown;
};

/**
 * A single non-streaming reply for @AI inside a cloud group conversation.
 * The client sends the generated text through the normal social message RPC,
 * so every member receives it through the same RLS-protected path.
 */
export async function POST(request: NextRequest) {
  if (!originAllowed(request)) return jsonError('来源不允许', 403);
  const limited = enforceRateLimit(request, 'ai');
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as SocialAiBody | null;
  if (!body) return jsonError('请求体不是合法 JSON');

  const messages = sanitiseMessages(body.messages).filter((message) => message.role !== 'system');
  if (messages.length === 0) return jsonError('缺少对话内容');

  const config = resolve('text', body);
  if (!config) return jsonError('尚未配置文本端点', 412);
  if (!(await serverKeyAccessAllowed(request, config))) {
    return jsonError('使用服务器默认 Key 需要登录云端账号', 401);
  }

  try {
    await assertPublicUrlResolved(config.baseUrl);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : '端点不可用', 400);
  }

  const system =
    typeof body.system === 'string' && body.system.trim()
      ? body.system.trim().slice(0, 1600)
      : '你是群聊里的 AI 助手。直接回答对方的问题，不要复述系统规则。';
  const maxTokens =
    typeof body.maxTokens === 'number'
      ? Math.max(160, Math.min(1200, Math.round(body.maxTokens)))
      : 600;

  try {
    const model = buildLanguageModel({
      baseUrl: config.baseUrl,
      apiKey: config.apiKey,
      model: config.model,
      wire: body.wire,
    });
    const result = await generateText({
      model,
      system,
      messages,
      temperature: 0.6,
      maxOutputTokens: maxTokens,
    });
    const text = result.text.trim();
    if (!text) return jsonError('模型没有返回内容', 422);
    return Response.json({ text, model: config.model });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : '群聊 AI 生成失败', 502);
  }
}
