'use client';

import { create } from 'zustand';

export type NetworkLedgerEntry = {
  id: string;
  at: number;
  method: string;
  host: string;
  path: string;
  source: 'api' | 'external';
  status: number;
  ok: boolean;
  durationMs: number;
};

type LedgerState = {
  entries: NetworkLedgerEntry[];
  hydrated: boolean;
  hydrate: () => void;
  add: (entry: NetworkLedgerEntry) => void;
  clear: () => void;
};

const LEDGER_KEY = 'loomscape-network-ledger';
const MAX_ENTRIES = 80;
let installed = false;

function persist(entries: NetworkLedgerEntry[]) {
  try {
    window.localStorage.setItem(LEDGER_KEY, JSON.stringify(entries));
  } catch {
    // The ledger still updates in memory when storage is unavailable.
  }
}

export const useNetworkLedger = create<LedgerState>((set, get) => ({
  entries: [],
  hydrated: false,
  hydrate: () => {
    if (get().hydrated) return;
    let entries: NetworkLedgerEntry[] = [];
    try {
      const raw = window.localStorage.getItem(LEDGER_KEY);
      if (raw) entries = (JSON.parse(raw) as NetworkLedgerEntry[]).slice(0, MAX_ENTRIES);
    } catch {
      entries = [];
    }
    set({ entries, hydrated: true });
  },
  add: (entry) => {
    const entries = [entry, ...get().entries].slice(0, MAX_ENTRIES);
    persist(entries);
    set({ entries, hydrated: true });
  },
  clear: () => {
    persist([]);
    set({ entries: [], hydrated: true });
  },
}));

/**
 * Records outbound HTTP traffic after the fact. Only method, host/path, status
 * and duration are kept; request bodies, headers and query strings never are.
 * WebSocket traffic (Supabase Realtime) is not covered by fetch interception.
 */
export function installNetworkLedger(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const original = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let url: URL | null = null;
    try {
      const raw =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      url = new URL(raw, window.location.href);
    } catch {
      url = null;
    }
    const method =
      init?.method?.toUpperCase() ??
      (typeof input === 'object' && 'method' in input ? input.method.toUpperCase() : 'GET');
    const sameOrigin = url?.origin === window.location.origin;
    const isApi = Boolean(sameOrigin && url?.pathname.startsWith('/api/'));
    const isExternal = Boolean(
      url && !sameOrigin && (url.protocol === 'https:' || url.protocol === 'http:'),
    );
    const record = Boolean(
      url &&
        (isApi || isExternal) &&
        url.pathname !== '/api/health' &&
        !url.pathname.startsWith('/_next/'),
    );
    const started = performance.now();

    try {
      const response = await original(input, init);
      if (record && url) {
        useNetworkLedger.getState().add({
          id: `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
          at: Date.now(),
          method,
          host: isApi ? 'self' : url.host,
          path: isApi ? url.pathname : url.pathname === '/' ? '/' : url.pathname,
          source: isApi ? 'api' : 'external',
          status: response.status,
          ok: response.ok,
          durationMs: Math.round(performance.now() - started),
        });
      }
      return response;
    } catch (error) {
      if (record && url) {
        useNetworkLedger.getState().add({
          id: `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
          at: Date.now(),
          method,
          host: isApi ? 'self' : url.host,
          path: isApi ? url.pathname : url.pathname,
          source: isApi ? 'api' : 'external',
          status: 0,
          ok: false,
          durationMs: Math.round(performance.now() - started),
        });
      }
      throw error;
    }
  };
}
