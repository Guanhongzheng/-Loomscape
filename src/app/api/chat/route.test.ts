import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/model', async () => {
  const { MockLanguageModelV4 } = await import('ai/test');
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 1, text: 1, reasoning: 0 },
  };
  const model = new MockLanguageModelV4({
    doStream: {
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: 'text-start', id: 'text-1' });
          controller.enqueue({ type: 'text-delta', id: 'text-1', delta: 'hello' });
          controller.enqueue({ type: 'text-end', id: 'text-1' });
          controller.enqueue({
            type: 'finish',
            finishReason: { unified: 'stop', raw: undefined },
            usage,
          });
          controller.close();
        },
      }),
    },
  });
  return { buildLanguageModel: () => model };
});

vi.mock('@/lib/server/upstream', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server/upstream')>();
  return {
    ...actual,
    assertPublicUrlResolved: vi.fn(async (raw: string) => new URL(raw)),
  };
});

import { POST } from './route';

afterEach(() => {
  delete process.env.API_REQUIRE_AUTH_FOR_SERVER_KEYS;
  delete process.env.API_RATE_LIMIT_DISABLED;
  delete process.env.OPENAI_API_KEY;
});

describe('POST /api/chat', () => {
  it('returns an AI SDK 7 UI message stream', async () => {
    process.env.API_RATE_LIMIT_DISABLED = '1';
    const request = new NextRequest('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
        baseUrl: 'https://api.example.com/v1',
        apiKey: 'client-key',
        model: 'demo',
      }),
    });
    const response = await POST(request);
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(body).toContain('"type":"text-delta"');
    expect(body).toContain('"delta":"hello"');
  });

  it('requires a cloud session before spending a server default key', async () => {
    process.env.API_REQUIRE_AUTH_FOR_SERVER_KEYS = '1';
    process.env.OPENAI_API_KEY = 'server-key';
    process.env.API_RATE_LIMIT_DISABLED = '1';
    const request = new NextRequest('http://localhost:3000/api/chat', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
      }),
    });
    const response = await POST(request);
    expect(response.status).toBe(401);
  });
});
