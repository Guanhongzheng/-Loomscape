'use client';

import { STORES, all, put } from './db';
import { isSealed, openSecret, sealSecret } from './vault';
import {
  MODEL_PROVIDERS,
  defaultEndpointFor,
  type Channel,
  type ModelProvider,
  type WireShape,
} from './model-routes';

export type { Channel, WireShape } from './model-routes';

export type Endpoint = {
  channel: Channel;
  preset: string;
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  shape: WireShape;
  updatedAt: number;
  /** A stock preset can still point at a proxy or self-hosted endpoint. */
  customBaseUrl?: boolean;
  /** The stored key is encrypted and the vault is locked; never persisted. */
  sealed?: boolean;
  /**
   * Optional model used when the message carries an image. Shares baseUrl and
   * apiKey with `model`; left empty, a vision-capable `model` is used as-is.
   */
  visionModel?: string;
};

/**
 * A cheap capability guess. It exists so someone who already runs gpt-4o does
 * not have to type a vision model before the paperclip works; it is never used
 * to block a request that names one explicitly.
 */
const VISION_MODEL =
  /gpt-4o(?!-tts)|gpt-4\.1|gpt-5|gemini|qwen.*vl|glm-4v|claude-(3|4)|doubao.*vision|internvl|llava|paddleocr|\bocr\b|deepseek.*vl/i;
const AUDIO_ONLY = /tts|audio|transcribe|embedding|rerank/i;

export function looksVisionCapable(model: string): boolean {
  const id = model.trim();
  if (!id || AUDIO_ONLY.test(id)) return false;
  return VISION_MODEL.test(id);
}

type Preset = ModelProvider;

/**
 * Presentation presets are generated from the model route configuration, so
 * adding or moving a model never requires editing a second list elsewhere.
 */
export const PRESETS: Record<Channel, Preset[]> = MODEL_PROVIDERS;

export const EMPTY_ENDPOINTS: Record<Channel, Endpoint> = {
  text: {
    channel: 'text',
    ...defaultEndpointFor('text'),
    apiKey: '',
    updatedAt: 0,
    visionModel: '',
  },
  image: {
    channel: 'image',
    ...defaultEndpointFor('image'),
    apiKey: '',
    updatedAt: 0,
  },
  embedding: {
    channel: 'embedding',
    ...defaultEndpointFor('embedding'),
    apiKey: '',
    updatedAt: 0,
  },
  speech: {
    channel: 'speech',
    ...defaultEndpointFor('speech'),
    apiKey: '',
    updatedAt: 0,
  },
  vision: {
    channel: 'vision',
    ...defaultEndpointFor('vision'),
    apiKey: '',
    updatedAt: 0,
  },
};

export function presetFor(channel: Channel, id: string): Preset | undefined {
  return PRESETS[channel].find((item) => item.id === id);
}

export function hasKey(endpoint: Endpoint): boolean {
  return endpoint.apiKey.trim().length > 8 && endpoint.baseUrl.trim().length > 0;
}

function withRouteEndpoint(endpoint: Endpoint, mode: 'load' | 'save'): Endpoint {
  const preset = presetFor(endpoint.channel, endpoint.preset);
  const base = endpoint.baseUrl.trim();
  if (!preset || preset.source === 'custom') return { ...endpoint, baseUrl: base };
  if (mode === 'save') {
    const customBaseUrl = base.length > 0 && base !== preset.baseUrl;
    return {
      ...endpoint,
      label: preset.label,
      baseUrl: base || preset.baseUrl,
      shape: preset.shape,
      customBaseUrl,
    };
  }
  return {
    ...endpoint,
    label: preset.label,
    baseUrl: endpoint.customBaseUrl ? base || preset.baseUrl : preset.baseUrl,
    shape: preset.shape,
  };
}

export async function loadEndpoints(): Promise<Record<Channel, Endpoint>> {
  const result = { ...EMPTY_ENDPOINTS };
  try {
    const rows = await all<Endpoint>(STORES.providers);
    for (const row of rows) {
      if (!row.channel) continue;
      const preset = presetFor(row.channel, row.preset);
      const merged = withRouteEndpoint({ ...EMPTY_ENDPOINTS[row.channel], ...row }, 'load');
      if (!merged.baseUrl.trim()) {
        merged.baseUrl = preset?.baseUrl ?? '';
      }
      // A sealed key needs the passphrase; while locked it reads as empty, and
      // the settings card says why instead of pretending nothing was saved.
      const sealed = isSealed(merged.apiKey ?? '');
      merged.apiKey = await openSecret(merged.apiKey ?? '');
      merged.sealed = sealed && merged.apiKey === '';
      result[row.channel] = merged;
    }
  } catch {
    // storage unavailable — defaults already represent the offline state
  }
  return result;
}

/**
 * The store is keyed by channel, so a record without one cannot be written.
 * Callers build endpoints from the preset table, which always sets it; this
 * guard keeps a hand-built record from failing deep inside IndexedDB.
 */
export async function saveEndpoint(endpoint: Endpoint): Promise<void> {
  if (!endpoint.channel) throw new Error('端点缺少渠道标识，无法保存');
  const normalised = withRouteEndpoint(
    {
      ...endpoint,
      baseUrl: endpoint.baseUrl.trim(),
      model: endpoint.model.trim(),
    },
    'save',
  );
  await put(STORES.providers, {
    ...normalised,
    // Sealed when the vault is on; throws while it is locked, so a save can
    // never silently downgrade the stored key to plaintext.
    apiKey: await sealSecret(normalised.apiKey.trim()),
    updatedAt: Date.now(),
  });
}
