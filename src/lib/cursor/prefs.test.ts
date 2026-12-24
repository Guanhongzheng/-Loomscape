import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CURSOR_MODE_EVENT,
  CURSOR_MODE_KEY,
  readCursorModePreference,
  writeCursorModePreference,
} from './prefs';

const store = new Map<string, string>();
let events: Array<{ type: string; detail?: unknown }> = [];

beforeEach(() => {
  store.clear();
  events = [];
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
    dispatchEvent: (event: { type: string; detail?: unknown }) => {
      events.push(event);
      return true;
    },
  });
  vi.stubGlobal(
    'CustomEvent',
    class {
      type: string;
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cursor mode preferences', () => {
  it('uses auto on a fresh device and ignores unknown stored values', () => {
    expect(readCursorModePreference()).toBe('auto');
    store.set(CURSOR_MODE_KEY, 'weird');
    expect(readCursorModePreference()).toBe('auto');
  });

  it('persists ai/off and notifies the live cursor', () => {
    writeCursorModePreference('ai');
    expect(store.get(CURSOR_MODE_KEY)).toBe('ai');
    expect(readCursorModePreference()).toBe('ai');
    expect(events[events.length - 1]).toMatchObject({
      type: CURSOR_MODE_EVENT,
      detail: 'ai',
    });

    writeCursorModePreference('off');
    expect(store.get(CURSOR_MODE_KEY)).toBe('off');
    expect(events[events.length - 1]).toMatchObject({
      type: CURSOR_MODE_EVENT,
      detail: 'off',
    });
  });

  it('removes the override when returning to auto', () => {
    writeCursorModePreference('ai');
    writeCursorModePreference('auto');
    expect(store.has(CURSOR_MODE_KEY)).toBe(false);
    expect(readCursorModePreference()).toBe('auto');
    expect(events[events.length - 1]).toMatchObject({
      type: CURSOR_MODE_EVENT,
      detail: 'auto',
    });
  });
});
