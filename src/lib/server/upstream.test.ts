import { afterEach, describe, expect, it } from 'vitest';
import {
  assertPublicUrl,
  assertPublicUrlResolved,
  originAllowed,
  resolve,
} from '@/lib/server/upstream';

const request = (headers: Record<string, string>) =>
  ({
    headers: new Headers(headers),
    nextUrl: new URL('http://localhost:3000/api/chat'),
  }) as never;

afterEach(() => {
  delete process.env.ALLOW_ORIGINLESS;
  delete process.env.ALLOWED_ORIGINS;
  delete process.env.OPEN_SOURCE_API_KEY;
  delete process.env.SILICONFLOW_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_BASE_URL;
  delete process.env.OPENAI_MODEL;
});

describe('originAllowed', () => {
  it('rejects a request with no Origin, because that is not a browser', () => {
    // curl used to be allowed through, which made every route an open relay.
    expect(originAllowed(request({}))).toBe(false);
  });

  it('can be re-opened deliberately for scripts', () => {
    process.env.ALLOW_ORIGINLESS = '1';
    expect(originAllowed(request({}))).toBe(true);
  });

  it('accepts the app’s own origin', () => {
    expect(originAllowed(request({ origin: 'http://localhost:3000' }))).toBe(true);
  });

  it('rejects a different origin', () => {
    expect(originAllowed(request({ origin: 'https://evil.example' }))).toBe(false);
  });

  it('prefers the configured allow-list over the request host', () => {
    process.env.ALLOWED_ORIGINS = 'https://a.example, https://b.example';
    expect(originAllowed(request({ origin: 'https://b.example' }))).toBe(true);
    expect(originAllowed(request({ origin: 'http://localhost:3000' }))).toBe(false);
  });
});

describe('model route resolution', () => {
  it('resolves the open-source default route from the shared key', () => {
    process.env.OPEN_SOURCE_API_KEY = 'sk-open-source-test';
    const image = resolve('image', {});
    expect(image).toMatchObject({
      baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'Kwai-Kolors/Kolors',
      source: 'env',
    });
    expect(image?.apiKey).toBe('sk-open-source-test');
    const vision = resolve('vision', {});
    expect(vision).toMatchObject({
      baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'PaddlePaddle/PaddleOCR-VL-1.5',
      source: 'env',
    });
  });

  it('keeps explicit browser connection details ahead of the route', () => {
    delete process.env.OPENAI_API_KEY;
    const text = resolve('text', {
      baseUrl: 'https://proxy.example/v1',
      apiKey: 'sk-client-test',
      model: 'custom-model',
    });
    expect(text).toMatchObject({
      baseUrl: 'https://proxy.example/v1',
      model: 'custom-model',
      source: 'client',
    });
  });

  it('returns null when neither the route nor an override has a key', () => {
    expect(resolve('text', {})).toBeNull();
  });
});

describe('assertPublicUrl', () => {
  it('keeps public https endpoints', () => {
    expect(assertPublicUrl('https://api.example.com/v1').hostname).toBe('api.example.com');
  });

  it('refuses loopback, private ranges and the metadata address', () => {
    for (const raw of [
      'http://localhost:8080/v1',
      'http://127.0.0.1/v1',
      'http://10.0.0.5/v1',
      'http://192.168.1.10/v1',
      'http://172.16.0.1/v1',
      'http://169.254.169.254/latest/meta-data',
      'http://[::1]/v1',
    ]) {
      expect(() => assertPublicUrl(raw)).toThrow(/内网地址/);
    }
  });

  it('refuses other schemes and malformed input', () => {
    expect(() => assertPublicUrl('file:///etc/passwd')).toThrow(/http/);
    expect(() => assertPublicUrl('not a url')).toThrow(/格式/);
  });

  it('requires HTTPS and still rejects literal private addresses', async () => {
    await expect(assertPublicUrlResolved('http://api.example.com/v1')).rejects.toThrow(/HTTPS/);
    await expect(assertPublicUrlResolved('https://127.0.0.1/v1')).rejects.toThrow(/内网/);
    await expect(assertPublicUrlResolved('https://[::1]/v1')).rejects.toThrow(/内网/);
  });
});
