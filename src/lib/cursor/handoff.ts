'use client';

import { useEffect, useRef } from 'react';

export type CursorHandoffTab = 'text' | 'image' | 'story' | 'chat';

export type CursorHandoffImage = {
  name: string;
  url: string;
};

export type CursorHandoff = {
  tab: CursorHandoffTab;
  prompt: string;
  title?: string;
  panels?: string[];
  images?: CursorHandoffImage[];
  at: number;
};

const KEY = 'loomscape:cursor-handoff:v1';
const EVENT = 'loomscape:cursor-handoff';

function isHandoff(value: unknown): value is CursorHandoff {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  if (!['text', 'image', 'story', 'chat'].includes(String(row.tab))) return false;
  if (typeof row.prompt !== 'string' || !row.prompt.trim()) return false;
  if (row.images !== undefined) {
    if (
      !Array.isArray(row.images) ||
      !row.images.every(
        (item) =>
          item &&
          typeof item === 'object' &&
          typeof (item as { name?: unknown }).name === 'string' &&
          typeof (item as { url?: unknown }).url === 'string',
      )
    ) {
      return false;
    }
  }
  if (row.panels !== undefined) {
    if (!Array.isArray(row.panels) || !row.panels.every((item) => typeof item === 'string')) {
      return false;
    }
  }
  return typeof row.at === 'number';
}

/** Hand a prepared prompt/context to a workbench after navigation. */
export function writeCursorHandoff(input: Omit<CursorHandoff, 'at'>): boolean {
  if (typeof window === 'undefined') return false;
  const record: CursorHandoff = { ...input, at: Date.now() };
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(record));
    return true;
  } catch {
    // Images can push a session over quota; the text prompt is still useful.
    try {
      window.sessionStorage.setItem(
        KEY,
        JSON.stringify({ ...record, images: undefined }),
      );
      return true;
    } catch {
      return false;
    }
  }
}

export function consumeCursorHandoff(tab: CursorHandoffTab): CursorHandoff | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isHandoff(parsed)) {
      window.sessionStorage.removeItem(KEY);
      return null;
    }
    if (parsed.tab !== tab) return null;
    window.sessionStorage.removeItem(KEY);
    return parsed;
  } catch {
    return null;
  }
}

export function notifyCursorHandoff() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(EVENT));
}

/**
 * Consume a cursor handoff on mount, and also react to the custom event for
 * workbenches that were already mounted when the handoff was written.
 */
export function useCursorHandoff(tab: CursorHandoffTab, onHandoff: (handoff: CursorHandoff) => void) {
  const handler = useRef(onHandoff);

  useEffect(() => {
    handler.current = onHandoff;
  }, [onHandoff]);

  useEffect(() => {
    const run = () => {
      const next = consumeCursorHandoff(tab);
      if (next) handler.current(next);
    };
    run();
    window.addEventListener(EVENT, run);
    return () => window.removeEventListener(EVENT, run);
  }, [tab]);
}
