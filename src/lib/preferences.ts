/**
 * Small, server-readable display and network preferences. Kept free of React
 * and browser globals so middleware and the root layout can read the same
 * cookie value before first paint.
 */

export const PREFERENCE_COOKIE = 'loomscape-prefs';

export type AppPreferences = {
  lowPower: boolean;
  localOnly: boolean;
};

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  lowPower: false,
  localOnly: false,
};

export function readPreferences(raw: string | null | undefined): AppPreferences {
  if (!raw) return DEFAULT_APP_PREFERENCES;
  try {
    let value = raw;
    try {
      value = decodeURIComponent(raw);
    } catch {
      // Next may already have decoded the cookie; use it as-is.
    }
    const parsed = JSON.parse(value) as Partial<AppPreferences>;
    return {
      lowPower: Boolean(parsed.lowPower),
      localOnly: Boolean(parsed.localOnly),
    };
  } catch {
    return DEFAULT_APP_PREFERENCES;
  }
}

export function encodePreferences(preferences: AppPreferences): string {
  return encodeURIComponent(JSON.stringify(preferences));
}
