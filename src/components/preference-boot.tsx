'use client';

import { useEffect, useLayoutEffect } from 'react';
import { readPreferencesFromDocument, usePreferences } from '@/lib/preferences-store';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Copies the server-painted `data-*` flags into the client preference store. */
export function PreferenceBoot() {
  useIsoLayoutEffect(() => {
    usePreferences.getState().adoptPreferences(readPreferencesFromDocument());
  }, []);

  return null;
}
