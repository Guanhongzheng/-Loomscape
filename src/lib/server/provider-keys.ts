import {
  MODEL_PROVIDERS,
  MODEL_ROUTES,
  defaultRouteFor,
  type Channel,
  type ModelProvider,
  type ModelRoute,
} from '@/lib/model-routes';

export type ProviderKeyStatus = {
  id: string;
  label: string;
  configured: boolean;
  /** Environment variable that supplied the key, not the key itself. */
  source: string | null;
  env: string[];
  openSource: boolean;
};

export type ProviderKeyInfo = {
  key: string;
  source: string | null;
};

function configuredEnv(envKeys: string[]): { key: string; source: string } | null {
  for (const name of envKeys) {
    const value = process.env[name]?.trim();
    if (value) return { key: value, source: name };
  }
  return null;
}

export function providerKey(provider: Pick<ModelProvider, 'envKeys'>): ProviderKeyInfo {
  const found = configuredEnv(provider.envKeys);
  return found ?? { key: '', source: null };
}

export function providerKeyStatus(): ProviderKeyStatus[] {
  return (Object.entries(MODEL_PROVIDERS) as Array<[Channel, ModelProvider[]]>).flatMap(
    ([, providers]) =>
      providers.map((provider) => {
        const found = configuredEnv(provider.envKeys);
        return {
          id: provider.id,
          label: provider.label,
          configured: Boolean(found),
          source: found?.source ?? null,
          env: provider.envKeys,
          openSource: provider.source === 'open-source',
        };
      }),
  );
}

export function routeProviderKey(route: ModelRoute): ProviderKeyInfo {
  return providerKey({ envKeys: route.envKeys });
}

export function providerKeyFor(channel: Channel, preset: string): ProviderKeyInfo {
  const provider = MODEL_PROVIDERS[channel].find((item) => item.id === preset);
  if (!provider) return { key: '', source: null };
  return providerKey(provider);
}

export function keyStatusByProvider(): Record<string, ProviderKeyStatus> {
  return Object.fromEntries(providerKeyStatus().map((status) => [status.id, status]));
}

export function publicModelRoutes() {
  return MODEL_ROUTES.map((route) => ({
    channel: route.channel,
    model: route.model,
    preset: route.preset,
    provider: route.providerLabel,
    baseUrl: route.baseUrl,
    source: route.source,
  }));
}

export function defaultRouteInfo() {
  return {
    text: defaultRouteFor('text'),
    image: defaultRouteFor('image'),
    embedding: defaultRouteFor('embedding'),
    speech: defaultRouteFor('speech'),
    vision: defaultRouteFor('vision'),
  };
}
