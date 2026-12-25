'use client';

import { getSupabase } from './supabase';

/**
 * Same-origin fetch that carries the current Supabase access token. The
 * server only uses it when a deployment opts into requiring login for shared
 * provider keys; sending it from a local/guest browser is harmless.
 */
export async function authFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(init?.headers);
  const client = getSupabase();
  if (client) {
    try {
      const { data } = await client.auth.getSession();
      const token = data.session?.access_token;
      if (token) headers.set('authorization', `Bearer ${token}`);
    } catch {
      // A locally stored key can still be used without a cloud session.
    }
  }
  return fetch(input, { ...init, headers });
}
