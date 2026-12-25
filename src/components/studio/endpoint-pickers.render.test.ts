import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ModelPicker, ProviderSelect } from './endpoint-pickers';

describe('endpoint pickers', () => {
  it('groups provider choices and marks the route default', () => {
    const html = renderToStaticMarkup(
      createElement(ProviderSelect, {
        channel: 'text',
        value: 'openai',
        onChange: () => undefined,
      }),
    );
    expect(html).toContain('官方 / 商业');
    expect(html).toContain('开源 / 聚合');
    expect(html).toContain('OpenAI（默认）');
  });

  it('offers custom model input when the saved model is not in the preset list', () => {
    const html = renderToStaticMarkup(
      createElement(ModelPicker, {
        models: ['deepseek-flash', 'deepseek-v4-pro'],
        value: 'my-proxy-model',
        onChange: () => undefined,
      }),
    );
    expect(html).toContain('自定义模型');
    expect(html).toContain('my-proxy-model');
  });
});
