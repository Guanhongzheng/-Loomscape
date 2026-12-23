import { afterEach, describe, expect, it } from 'vitest';
import { defaultRouteInfo, providerKeyStatus, routeProviderKey } from './provider-keys';
import { defaultRouteFor } from '@/lib/model-routes';

const TOUCHED = ['OPEN_SOURCE_API_KEY', 'SILICONFLOW_API_KEY'] as const;

afterEach(() => {
  for (const name of TOUCHED) delete process.env[name];
});

describe('provider key interface', () => {
  it('resolves the shared open-source key for SiliconFlow routes', () => {
    process.env.OPEN_SOURCE_API_KEY = 'sk-open-source-test';
    const route = defaultRouteFor('image');
    expect(routeProviderKey(route)).toMatchObject({
      key: 'sk-open-source-test',
      source: 'OPEN_SOURCE_API_KEY',
    });
    expect(defaultRouteInfo().image?.preset).toBe('siliconflow-image');
  });

  it('prefers a provider-specific key over the shared fallback', () => {
    process.env.OPEN_SOURCE_API_KEY = 'sk-fallback-test';
    process.env.SILICONFLOW_API_KEY = 'sk-specific-test';
    const route = defaultRouteFor('embedding');
    expect(routeProviderKey(route).source).toBe('SILICONFLOW_API_KEY');
  });

  it('reports status without exposing the secret', () => {
    process.env.OPEN_SOURCE_API_KEY = 'sk-hidden-test';
    const siliconflow = providerKeyStatus().find((status) => status.id === 'siliconflow-image');
    expect(siliconflow).toMatchObject({
      configured: true,
      source: 'OPEN_SOURCE_API_KEY',
      openSource: true,
    });
    expect(JSON.stringify(siliconflow)).not.toContain('sk-hidden-test');
  });
});
