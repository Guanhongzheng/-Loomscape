import { describe, expect, it } from 'vitest';
import {
  SOCIAL_AI_PREFIX,
  aiMessageText,
  buildAiPrompt,
  isAiMention,
  isAiMessage,
  socialAiSystem,
} from './social-ai';
import type { Message } from './social-types';

const message = (patch: Partial<Message> = {}): Message => ({
  id: 'm1',
  conversationId: 'c1',
  authorUid: 'U1',
  authorHandle: '阿织',
  text: '大家好',
  createdAt: 100,
  ...patch,
});

describe('social AI helpers', () => {
  it('recognises @AI mentions without matching email addresses', () => {
    expect(isAiMention('@AI 帮我写一段开场')).toBe(true);
    expect(isAiMention('请 @ai 总结一下')).toBe(true);
    expect(isAiMention('someone@ai.example')).toBe(false);
    expect(isAiMention('普通群聊消息')).toBe(false);
  });

  it('marks and strips AI replies', () => {
    const text = aiMessageText('  这是回复  ');
    expect(text).toBe(`${SOCIAL_AI_PREFIX}这是回复`);
    expect(isAiMessage(text)).toBe(true);
    expect(isAiMessage('普通消息')).toBe(false);
  });

  it('builds a bounded prompt with history, stripping AI prefixes and pending rows', () => {
    const prompt = buildAiPrompt(
      [
        message({ id: 'm1', authorHandle: '老周', text: '先看这一条' }),
        message({
          id: 'm2',
          text: `${SOCIAL_AI_PREFIX}上次的回答`,
        }),
        message({ id: 'pending:x', text: '待发送内容' }),
        message({ id: 'm3', text: '', recalledAt: 200 }),
        message({
          id: 'm4',
          text: '分享了一件作品：夜里的光',
          attachment: {
            kind: 'project',
            title: '夜里的光',
            summary: '',
            data: { projectKind: 'text', payload: {} },
          },
        }),
      ],
      '@AI 继续',
    );
    expect(prompt).toContain('老周: 先看这一条');
    expect(prompt).toContain('AI 助手: 上次的回答');
    expect(prompt).not.toContain('待发送内容');
    expect(prompt).not.toContain('阿织:');
    expect(prompt).not.toContain('分享了一件作品');
    expect(prompt).toContain('请回答这条 @AI 消息：');
    expect(prompt).toContain('@AI 继续');
  });

  it('names the group in the system instruction', () => {
    expect(socialAiSystem('夜里的光')).toContain('夜里的光');
  });
});
