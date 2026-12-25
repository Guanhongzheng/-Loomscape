import type { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { enforceRateLimit, resetRateLimitBuckets } from './rate-limit';

const request = (ip: string) =>
  ({
    headers: new Headers({ 'x-forwarded-for': ip }),
  }) as unknown as NextRequest;

beforeEach(() => {
  resetRateLimitBuckets();
  delete process.env.API_RATE_LIMIT_DISABLED;
  delete process.env.API_RATE_LIMIT_MAX;
  delete process.env.API_RATE_LIMIT_WINDOW_MS;
});

afterEach(() => {
  resetRateLimitBuckets();
  delete process.env.API_RATE_LIMIT_DISABLED;
  delete process.env.API_RATE_LIMIT_MAX;
  delete process.env.API_RATE_LIMIT_WINDOW_MS;
});

describe('API rate limit', () => {
  it('rejects repeated calls from one client with retry metadata', () => {
    process.env.API_RATE_LIMIT_MAX = '2';
    process.env.API_RATE_LIMIT_WINDOW_MS = '60000';
    const client = request('203.0.113.7');

    expect(enforceRateLimit(client, 'ai')).toBeNull();
    expect(enforceRateLimit(client, 'ai')).toBeNull();
    const blocked = enforceRateLimit(client, 'ai');
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get('retry-after')).toMatch(/^\d+$/);
  });

  it('keeps separate buckets per client address', () => {
    process.env.API_RATE_LIMIT_MAX = '1';
    process.env.API_RATE_LIMIT_WINDOW_MS = '60000';

    expect(enforceRateLimit(request('203.0.113.8'), 'ai')).toBeNull();
    expect(enforceRateLimit(request('203.0.113.8'), 'ai')?.status).toBe(429);
    expect(enforceRateLimit(request('203.0.113.9'), 'ai')).toBeNull();
  });

  it('can be disabled for isolated test environments', () => {
    process.env.API_RATE_LIMIT_DISABLED = '1';
    process.env.API_RATE_LIMIT_MAX = '1';
    const client = request('203.0.113.10');
    expect(enforceRateLimit(client, 'ai')).toBeNull();
    expect(enforceRateLimit(client, 'ai')).toBeNull();
  });
});
