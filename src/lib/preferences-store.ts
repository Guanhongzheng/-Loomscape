'use client';

import { create } from 'zustand';
import {
  DEFAULT_APP_PREFERENCES,
  PREFERENCE_COOKIE,
  encodePreferences,
  readPreferences,
  type AppPreferences,
} from './preferences';

type PreferenceState = AppPreferences & {
  ready: boolean;
  setLowPower: (value: boolean) => void;
  setLocalOnly: (value: boolean) => void;
  adoptPreferences: (preferences: AppPreferences) => void;
};

function applyToDocument(preferences: AppPreferences) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (preferences.lowPower) root.dataset.lowPower = 'true';
  else delete root.dataset.lowPower;
  if (preferences.localOnly) root.dataset.localOnly = 'true';
  else delete root.dataset.localOnly;
}

function persist(preferences: AppPreferences) {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${PREFERENCE_COOKIE}=${encodePreferences(preferences)}; Path=/; Max-Age=31536000; SameSite=Lax`;
  } catch {
    // Storage can be unavailable; the current tab still works.
  }
  try {
    window.localStorage.setItem(PREFERENCE_COOKIE, JSON.stringify(preferences));
  } catch {
    // ignore blocked storage
  }
}

function current(state: PreferenceState): AppPreferences {
  return { lowPower: state.lowPower, localOnly: state.localOnly };
}

export const usePreferences = create<PreferenceState>((set, get) => ({
  ...DEFAULT_APP_PREFERENCES,
  ready: false,
  setLowPower: (value) => {
    const next = { ...current(get()), lowPower: value };
    applyToDocument(next);
    persist(next);
    set({ lowPower: value });
  },
  setLocalOnly: (value) => {
    const next = { ...current(get()), localOnly: value };
    applyToDocument(next);
    persist(next);
    set({ localOnly: value });
  },
  adoptPreferences: (preferences) => {
    applyToDocument(preferences);
    set({ ...preferences, ready: true });
  },
}));

/** Fallback for browsers where the cookie was unavailable during SSR. */
export function readPreferencesFromDocument(): AppPreferences {
  if (typeof document === 'undefined') return DEFAULT_APP_PREFERENCES;
  const root = document.documentElement;
  const fromCookie = readPreferences(
    document.cookie
      .split('; ')
      .find((row) => row.startsWith(`${PREFERENCE_COOKIE}=`))
      ?.slice(PREFERENCE_COOKIE.length + 1),
  );
  return {
    lowPower: root.dataset.lowPower === 'true' || fromCookie.lowPower,
    localOnly: root.dataset.localOnly === 'true' || fromCookie.localOnly,
  };
}
