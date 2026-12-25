import { describe, expect, it } from 'vitest';
import { isLocalPreferenceKey } from './local-data';

describe('local preference lifecycle', () => {
  it('recognises app-owned cursor, palette and network records', () => {
    expect(isLocalPreferenceKey('loomscape:cursor-memory:v1')).toBe(true);
    expect(isLocalPreferenceKey('loom:cursor-mode')).toBe(true);
    expect(isLocalPreferenceKey('loomscape-palette')).toBe(true);
    expect(isLocalPreferenceKey('loomscape-prefs')).toBe(true);
    expect(isLocalPreferenceKey('loomscape-network-ledger')).toBe(true);
  });

  it('leaves unrelated origin storage alone', () => {
    expect(isLocalPreferenceKey('other-app-state')).toBe(false);
    expect(isLocalPreferenceKey('loomscape-notes')).toBe(false);
  });
});
