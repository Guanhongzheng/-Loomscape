import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';
import { messageImageUrls, messageTime, textOf } from './chat-parts';

describe('AI SDK 7 UI message helpers', () => {
  it('reads text from parts and timestamps from metadata', () => {
    const message: UIMessage = {
      id: 'a',
      role: 'assistant',
      parts: [
        { type: 'text', text: '你' },
        { type: 'text', text: '好' },
      ],
      metadata: { createdAt: 1234 },
    };
    expect(textOf(message)).toBe('你好');
    expect(messageTime(message)).toBe(1234);
  });

  it('keeps legacy content and createdAt readable', () => {
    const message = {
      id: 'legacy',
      role: 'user',
      content: '旧消息',
      createdAt: new Date(5678),
    } as unknown as UIMessage;
    expect(textOf(message)).toBe('旧消息');
    expect(messageTime(message)).toBe(5678);
  });

  it('collects uploaded images from file parts', () => {
    const image = 'data:image/png;base64,iVBORw0KGgo=';
    const message = {
      id: 'image',
      role: 'user',
      parts: [{ type: 'file', mediaType: 'image/png', url: image }],
    } as UIMessage;
    expect(messageImageUrls(message)).toEqual([image]);
  });
});
