import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APP_PREFERENCES,
  encodePreferences,
  readPreferences,
} from '@/lib/preferences';

describe('app preferences', () => {
  it('reads encoded booleans and rejects unknown shapes', () => {
    const encoded = encodePreferences({ lowPower: true, localOnly: true });
    expect(readPreferences(encoded)).toEqual({ lowPower: true, localOnly: true });
    expect(readPreferences(null)).toEqual(DEFAULT_APP_PREFERENCES);
    expect(readPreferences('not-json')).toEqual(DEFAULT_APP_PREFERENCES);
    expect(readPreferences('{"lowPower":1,"localOnly":0}')).toEqual({
      lowPower: true,
      localOnly: false,
    });
  });
});
