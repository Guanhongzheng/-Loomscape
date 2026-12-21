import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CursorModelControl } from '@/components/cursor/model-control';
import {
  type EnginePrefs,
  type ModelRuntimeState,
  type ResidentInfo,
  useEngines,
  useModelRuntime,
} from '@/lib/engines';

let originalPrefs: EnginePrefs;

beforeEach(() => {
  originalPrefs = useEngines.getState().prefs;
  useModelRuntime.setState({ models: {}, residents: [] });
});

afterEach(() => {
  useEngines.setState({ prefs: originalPrefs });
  useModelRuntime.setState({ models: {}, residents: [] });
});

function prefs(patch: Partial<EnginePrefs> = {}) {
  useEngines.setState({ prefs: { ...originalPrefs, ...patch } });
}

function runtime(input: {
  models?: Record<string, Partial<ModelRuntimeState>>;
  residents?: ResidentInfo[];
}) {
  useModelRuntime.setState({
    models: Object.fromEntries(
      Object.entries(input.models ?? {}).map(([id, row]) => [
        id,
        { state: 'idle', progress: 0, ...row } as ModelRuntimeState,
      ]),
    ),
    residents: input.residents ?? [],
  });
}

function render(apiReady = false, apiModel = '') {
  return renderToStaticMarkup(
    createElement(CursorModelControl, {
      apiReady,
      apiModel,
      onNotice: () => undefined,
    }),
  );
}

describe('AI cursor model display', () => {
  it('asks for a model when none is loaded', () => {
    prefs({ textMode: 'api' });
    runtime({});
    const html = render();
    expect(html).toContain('尚未加载模型');
    expect(html).toContain('选择模型加载');
  });

  it('shows the configured cloud model when API mode is active', () => {
    prefs({ textMode: 'api' });
    runtime({});
    const html = render(true, 'deepseek-chat');
    expect(html).toContain('deepseek-chat');
    expect(html).toContain('云端');
  });
});
