'use client';

import { useEffect, useLayoutEffect } from 'react';
import { resolvePaletteId } from '@/lib/palette';
import { usePalette } from '@/lib/palette-store';

// Avoids the server-render warning that useLayoutEffect triggers during SSR.
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * The server paints the palette from a cookie before first paint. This tiny
 * bridge copies that choice into the client store after hydration, so every
 * later render (selection rings, palette-dependent JS) starts in agreement.
 */
export function PaletteBoot() {
  useIsoLayoutEffect(() => {
    const id = resolvePaletteId(document.documentElement.dataset.palette);
    usePalette.getState().adoptPalette(id);
  }, []);

  return null;
}
