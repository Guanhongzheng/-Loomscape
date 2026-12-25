import type { NextRequest } from 'next/server';

type Bucket = { count: number; resetAt: number };

const BUCKETS = new Map<string, Bucket>();
const MAX_BUCKETS = 2_000;

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function clientAddress(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded) return forwarded;
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

/**
 * In-process rate limit for a single Node server instance. Deployments with
 * multiple replicas need a shared limiter (Redis / edge platform); this is
 * still enough to stop a single client from draining a shared model budget.
 */
export function enforceRateLimit(request: NextRequest, scope = 'ai'): Response | null {
  if (process.env.API_RATE_LIMIT_DISABLED === '1') return null;

  const max = positiveInt(process.env.API_RATE_LIMIT_MAX, 60);
  const windowMs = positiveInt(process.env.API_RATE_LIMIT_WINDOW_MS, 60_000);
  const now = Date.now();
  const key = `${scope}:${clientAddress(request)}`;
  const current = BUCKETS.get(key);

  let bucket: Bucket;
  if (!current || current.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    BUCKETS.set(key, bucket);
  } else {
    bucket = current;
  }
  bucket.count += 1;

  if (BUCKETS.size > MAX_BUCKETS) {
    for (const [entryKey, entry] of BUCKETS) {
      if (entry.resetAt <= now) BUCKETS.delete(entryKey);
    }
  }

  if (bucket.count <= max) return null;

  const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  return new Response(JSON.stringify({ error: '请求过于频繁，请稍后再试' }), {
    status: 429,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'retry-after': String(retryAfter),
    },
  });
}

/** Test helper: clear the process-local bucket table. */
export function resetRateLimitBuckets(): void {
  BUCKETS.clear();
}
