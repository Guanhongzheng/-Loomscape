import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { NextRequest } from 'next/server';
import type { Resolved } from './upstream';

let authClient: SupabaseClient | null = null;
let authClientKey = '';

export function bearerToken(request: NextRequest): string {
  const header = request.headers.get('authorization')?.trim() ?? '';
  if (!header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

/**
 * Public deployments must not let anonymous visitors spend the deployment's
 * shared provider key. Set API_REQUIRE_AUTH_FOR_SERVER_KEYS=0 to explicitly
 * keep the old shared-demo behavior; development and tests default to off.
 */
export function serverKeyAuthRequired(): boolean {
  const explicit = process.env.API_REQUIRE_AUTH_FOR_SERVER_KEYS?.trim().toLowerCase();
  if (explicit === '0' || explicit === 'false') return false;
  if (explicit === '1' || explicit === 'true') return true;
  return process.env.NODE_ENV === 'production';
}

function getAuthClient(): SupabaseClient | null {
  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    process.env.SUPABASE_URL ??
    ''
  ).trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    ''
  ).trim();
  if (!url || !key) return null;
  const cacheKey = `${url}\n${key}`;
  if (!authClient || authClientKey !== cacheKey) {
    authClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    authClientKey = cacheKey;
  }
  return authClient;
}

export async function serverKeyAccessAllowed(
  request: NextRequest,
  config: Resolved | null,
): Promise<boolean> {
  if (!config || config.source !== 'env') return true;
  if (!serverKeyAuthRequired()) return true;

  const token = bearerToken(request);
  if (!token) return false;
  const client = getAuthClient();
  if (!client) return false;

  try {
    const { data, error } = await client.auth.getUser(token);
    return !error && Boolean(data.user);
  } catch {
    return false;
  }
}
