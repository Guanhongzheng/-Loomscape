import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODEL_ROUTES,
  MODEL_PROVIDERS,
  MODEL_ROUTES,
  defaultRouteFor,
  findModelRoute,
} from './model-routes';

describe('cloud model routes', () => {
  it('gives every model ID one recorded endpoint', () => {
    for (const route of MODEL_ROUTES) {
      expect(route.baseUrl, route.model).toMatch(/^https:\/\//);
      expect(route.preset, route.model).toBeTruthy();
      expect(route.source, route.model).toMatch(/open-source|commercial/);
    }
  });

  it('derives every stock provider model from the same route table', () => {
    for (const [channel, providers] of Object.entries(MODEL_PROVIDERS)) {
      for (const provider of providers) {
        if (provider.source === 'custom') continue;
        expect(provider.baseUrl, provider.id).toMatch(/^https:\/\//);
        for (const model of provider.models) {
          const route = findModelRoute(channel as never, model);
          expect(route?.preset, `${provider.id}/${model}`).toBe(provider.id);
          expect(route?.baseUrl, `${provider.id}/${model}`).toBe(provider.baseUrl);
        }
      }
    }
  });

  it('keeps every configured default on its channel', () => {
    for (const [channel, model] of Object.entries(DEFAULT_MODEL_ROUTES)) {
      expect(defaultRouteFor(channel as never).model).toBe(model);
    }
  });

  it('keeps current DeepSeek names alongside legacy aliases', () => {
    const deepseek = MODEL_PROVIDERS.text.find((provider) => provider.id === 'deepseek');
    expect(deepseek?.models).toEqual(
      expect.arrayContaining(['deepseek-flash', 'deepseek-v4-pro', 'deepseek-chat', 'deepseek-reasoner']),
    );
  });

  it('defaults auxiliary channels to the open-source SiliconFlow route', () => {    expect(defaultRouteFor('image').preset).toBe('siliconflow-image');
    expect(defaultRouteFor('embedding').preset).toBe('siliconflow-embedding');
    expect(defaultRouteFor('speech').preset).toBe('siliconflow-audio');
    expect(defaultRouteFor('vision').preset).toBe('siliconflow-vision');
    expect(defaultRouteFor('image').model).toBe('Kwai-Kolors/Kolors');
    expect(defaultRouteFor('embedding').model).toBe('BAAI/bge-m3');
    expect(defaultRouteFor('speech').model).toBe('XingChenAGI/XingChenGSR-V1.0');
    expect(defaultRouteFor('vision').model).toBe('PaddlePaddle/PaddleOCR-VL-1.5');
    expect(defaultRouteFor('image').envKeys).toContain('OPEN_SOURCE_API_KEY');
    expect(defaultRouteFor('embedding').envKeys).toContain('OPEN_SOURCE_API_KEY');
    expect(defaultRouteFor('speech').envKeys).toContain('OPEN_SOURCE_API_KEY');
    expect(defaultRouteFor('vision').envKeys).toContain('OPEN_SOURCE_API_KEY');
  });
});
