'use client';

import { create } from 'zustand';
import {
  DEFAULT_PALETTE_ID,
  PALETTE_COOKIE,
  isPaletteId,
  paletteById,
  paletteVars,
  type PaletteId,
} from './palette';

type PaletteState = {
  id: PaletteId;
  /** Choose a card: repaint immediately and remember it for future visits. */
  setPalette: (id: PaletteId) => void;
  /** Match the palette the server already painted, without rewriting cookies. */
  adoptPalette: (id: PaletteId) => void;
};

function applyPalette(id: PaletteId) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const vars = paletteVars(paletteById(id));
  root.dataset.palette = id;
  for (const [name, value] of Object.entries(vars)) {
    root.style.setProperty(name, value);
  }
}

function persistPalette(id: PaletteId) {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${PALETTE_COOKIE}=${encodeURIComponent(id)}; Path=/; Max-Age=31536000; SameSite=Lax`;
  } catch {
    // A blocked cookie still leaves the live palette working in this tab.
  }
  try {
    window.localStorage.setItem(PALETTE_COOKIE, id);
  } catch {
    // Private modes can reject localStorage; the cookie is the durable copy.
  }
}

export const usePalette = create<PaletteState>((set) => ({
  // Only the browser knows the server-painted palette during hydration; the
  // boot component adopts it after paint, so SSR and first client render match.
  id: DEFAULT_PALETTE_ID,
  setPalette: (id) => {
    if (!isPaletteId(id)) return;
    applyPalette(id);
    persistPalette(id);
    set({ id });
  },
  adoptPalette: (id) => {
    if (!isPaletteId(id)) return;
    applyPalette(id);
    set({ id });
  },
}));
