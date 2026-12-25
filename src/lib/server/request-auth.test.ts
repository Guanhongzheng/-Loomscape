import type { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';
import { bearerToken, serverKeyAccessAllowed, serverKeyAuthRequired } from './request-auth';
import type { Resolved } from './upstream';

const request = (headers: Record<string, string> = {}) =>
  ({ headers: new Headers(headers) }) as unknown as NextRequest;

const serverConfig: Resolved = {
  baseUrl: 'https://api.example.com/v1',
  apiKey: 'server-key',
  model: 'demo',
  source: 'env',
};

const clientConfig: Resolved = { ...serverConfig, apiKey: 'client-key', source: 'client' };

afterEach(() => {
  delete process.env.API_REQUIRE_AUTH_FOR_SERVER_KEYS;
});

describe('server key access policy', () => {
  it('reads a bearer token from the authorization header', () => {
    expect(bearerToken(request({ authorization: 'Bearer abc.def' }))).toBe('abc.def');
    expect(bearerToken(request({ authorization: 'basic abc' }))).toBe('');
    expect(bearerToken(request())).toBe('');
  });

  it('defaults to no explicit policy outside production', () => {
    expect(serverKeyAuthRequired()).toBe(false);
    process.env.API_REQUIRE_AUTH_FOR_SERVER_KEYS = '1';
    expect(serverKeyAuthRequired()).toBe(true);
    process.env.API_REQUIRE_AUTH_FOR_SERVER_KEYS = '0';
    expect(serverKeyAuthRequired()).toBe(false);
  });

  it('allows client-supplied keys without a cloud session', async () => {
    process.env.API_REQUIRE_AUTH_FOR_SERVER_KEYS = '1';
    await expect(serverKeyAccessAllowed(request(), clientConfig)).resolves.toBe(true);
  });

  it('rejects anonymous requests that would spend a server default key', async () => {
    process.env.API_REQUIRE_AUTH_FOR_SERVER_KEYS = '1';
    await expect(serverKeyAccessAllowed(request(), serverConfig)).resolves.toBe(false);
  });

  it('allows server keys when the policy is disabled', async () => {
    process.env.API_REQUIRE_AUTH_FOR_SERVER_KEYS = '0';
    await expect(serverKeyAccessAllowed(request(), serverConfig)).resolves.toBe(true);
  });
});
