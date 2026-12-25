'use client';

import { useEffect, useRef } from 'react';

export type CursorHandoffTab =
  | 'text'
  | 'image'
  | 'story'
  | 'chat'
  | 'voice'
  | 'video';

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
const QUEUE_KEY = 'loomscape:cursor-handoff:v2';
const EVENT = 'loomscape:cursor-handoff';
const MAX_QUEUE = 8;

function isHandoffTab(value: unknown): value is CursorHandoffTab {
  return ['text', 'image', 'story', 'chat', 'voice', 'video'].includes(String(value));
}

function isHandoff(value: unknown): value is CursorHandoff {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  if (!isHandoffTab(row.tab)) return false;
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

function readQueue(): CursorHandoff[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isHandoff);
  } catch {
    return [];
  }
}

function writeQueue(queue: CursorHandoff[]): boolean {
  try {
    if (queue.length === 0) window.sessionStorage.removeItem(QUEUE_KEY);
    else window.sessionStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE)));
    return true;
  } catch {
    return false;
  }
}

/** Hand a prepared prompt/context to a workbench after navigation. */
export function writeCursorHandoff(input: Omit<CursorHandoff, 'at'>): boolean {
  if (typeof window === 'undefined') return false;
  const record: CursorHandoff = { ...input, at: Date.now() };
  const queue = [...readQueue(), record].slice(-MAX_QUEUE);
  if (writeQueue(queue)) return true;

  // Images can push session storage over quota; keep the text handoff.
  try {
    window.sessionStorage.setItem(
      QUEUE_KEY,
      JSON.stringify(
        [...readQueue(), { ...record, images: undefined }].slice(-MAX_QUEUE),
      ),
    );
    return true;
  } catch {
    return false;
  }
}

export function consumeCursorHandoff(tab: CursorHandoffTab): CursorHandoff | null {
  if (typeof window === 'undefined') return null;
  try {
    const queue = readQueue();
    const index = queue.findIndex((row) => row.tab === tab);
    if (index >= 0) {
      const [found] = queue.splice(index, 1);
      writeQueue(queue);
      return found;
    }
  } catch {
    // The legacy slot below is still worth trying.
  }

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
