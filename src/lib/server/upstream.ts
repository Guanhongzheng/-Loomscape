import type { NextRequest } from 'next/server';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { defaultRouteFor, findModelRoute } from '@/lib/model-routes';
import { routeProviderKey } from './provider-keys';

/**
 * Hosts that point back into a private network. Each pattern is anchored on
 * its own: an earlier version grouped them behind a single `$`, which made
 * `127.0.0.1` match the `127.` alternative only after the end-of-string check,
 * so private addresses slipped through.
 */
const PRIVATE_HOSTS: RegExp[] = [
  /^localhost$/i,
  /^127\./,
  /^0\.0\.0\.0$/,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^::1$/,
  /^\[::1\]$/,
  /^\[?f[cd][0-9a-f]{2}:/i,
  /^\[?fe80:/i,
  /\.local$/i,
  /\.internal$/i,
];

function allowPrivateUpstream(): boolean {
  return process.env.ALLOW_PRIVATE_UPSTREAM === '1';
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return PRIVATE_HOSTS.some((pattern) => pattern.test(host));
}

/**
 * The relay accepts a caller-supplied base URL. Reject anything that resolves
 * into a private range so a deployed instance cannot be used as an SSRF hop.
 * A hostname that resolves to a private address through DNS cannot be caught
 * here; deployment should still restrict egress where that matters.
 */
export function assertPublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('服务地址格式不正确');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('只支持 http/https 协议');
  }

  if (isPrivateHost(url.hostname) && !allowPrivateUpstream()) {
    throw new Error('不允许访问内网地址');
  }

  return url;
}

const PRIVATE_ADDRESSES = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  PRIVATE_ADDRESSES.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  PRIVATE_ADDRESSES.addSubnet(network, prefix, 'ipv6');
}
// Node checks IPv4 through its IPv4-mapped IPv6 form. Keeping mapped ranges
// in the same BlockList makes every public IPv4 match, so maintain a separate
// list that is only consulted for IPv6 lookups.
const MAPPED_ADDRESSES = new BlockList();
MAPPED_ADDRESSES.addSubnet('::ffff:0:0', 96, 'ipv6');

function isPrivateAddress(address: string): boolean {
  const clean = address.replace(/^\[|\]$/g, '');
  const family = isIP(clean);
  if (family === 4) return PRIVATE_ADDRESSES.check(clean, 'ipv4');
  if (family === 6) {
    return (
      PRIVATE_ADDRESSES.check(clean, 'ipv6') || MAPPED_ADDRESSES.check(clean, 'ipv6')
    );
  }
  return true;
}

export function trimBase(base: string): string {
  return base.replace(/\/+$/, '');
}

/**
 * Additional validation before a server-side request: require HTTPS for
 * custom upstreams (unless explicitly allowed), resolve DNS and reject any
 * private/reserved answer. The sync function above remains useful for early
 * literal-host validation and tests.
 */
export async function assertPublicUrlResolved(raw: string): Promise<URL> {
  const url = assertPublicUrl(raw);
  if (process.env.ALLOW_INSECURE_UPSTREAM !== '1' && url.protocol !== 'https:') {
    throw new Error('上游端点必须使用 HTTPS');
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(hostname)) {
    if (!allowPrivateUpstream() && isPrivateAddress(hostname)) {
      throw new Error('不允许访问内网地址');
    }
    return url;
  }

  let addresses: Array<{ address: string }>;
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error('无法解析上游主机');
  }
  if (
    !allowPrivateUpstream() &&
    (addresses.length === 0 || addresses.some((row) => isPrivateAddress(row.address)))
  ) {
    throw new Error('不允许访问内网地址');
  }
  return url;
}

/**
 * Fetch for upstream calls: validate/re-resolve the target and reject all
 * redirects instead of letting a public endpoint bounce into a private one.
 */
export async function safeFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const raw =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  await assertPublicUrlResolved(raw);
  const response = await fetch(input, { ...init, redirect: 'manual' });
  if (response.status >= 300 && response.status < 400) {
    try {
      await response.body?.cancel();
    } catch {
      // The response is already being rejected; nothing else to clean up.
    }
    throw new Error('上游返回重定向，已拒绝');
  }
  return response;
}

export type Resolved = { baseUrl: string; apiKey: string; model: string; source: 'client' | 'env' };

export function resolve(
  channel: 'text' | 'image' | 'speech' | 'embedding' | 'vision',
  body: { baseUrl?: string; apiKey?: string; model?: string },
): Resolved | null {
  const prefix =
    channel === 'text'
      ? 'OPENAI'
      : channel === 'image'
        ? 'IMAGE'
        : channel === 'speech'
          ? 'SPEECH'
          : channel === 'vision'
            ? 'VISION'
            : 'EMBED';
  const envBase = process.env[`${prefix}_BASE_URL`] ?? '';
  const envKey = process.env[`${prefix}_API_KEY`] ?? '';
  const envModel = process.env[`${prefix}_MODEL`] ?? '';
  const bodyBase = body.baseUrl?.trim() ?? '';
  const bodyKey = body.apiKey?.trim() ?? '';
  const requestedModel = body.model?.trim() ?? '';
  const route = requestedModel
    ? findModelRoute(channel, requestedModel)
    : defaultRouteFor(channel);
  const routeBase = route?.baseUrl ?? '';

  const baseUrl = bodyBase || envBase || routeBase;
  let apiKey = bodyKey;
  if (!apiKey && route && baseUrl === routeBase) {
    apiKey = routeProviderKey(route).key || envKey;
  } else if (!apiKey) {
    apiKey = envKey;
  }
  const model = requestedModel || envModel || route?.model || '';

  if (!baseUrl || !apiKey || !model) return null;
  return {
    baseUrl: trimBase(baseUrl),
    apiKey,
    model,
    source: bodyKey ? 'client' : 'env',
  };
}

export function sse(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

export function jsonError(message: string, status = 400): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export function clientSignal(request: NextRequest): AbortSignal {
  return request.signal;
}

/** Origin check for mutating routes; same-origin requests have no Origin header. */
export function originAllowed(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  // No Origin means no browser: curl and server-to-server clients omit it.
  // Treating that as allowed is what turned these routes into an open relay
  // for anyone who could reach the deployment.
  if (!origin) return process.env.ALLOW_ORIGINLESS === '1';
  const allowList = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (allowList.length > 0) return allowList.includes(origin);
  try {
    // Compare full origins, not Host headers: `Host` is attacker-controlled
    // behind some proxies, while `request.nextUrl` comes from the server.
    return new URL(origin).origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}
