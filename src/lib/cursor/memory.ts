import { useAuth } from '../auth';
import type { CursorAction } from './actions';

const KEY = 'loomscape:cursor-memory:v1';
const MAX_ENTRIES = 8;
export const CURSOR_MEMORY_EVENT = 'loomscape:cursor-memory';

export type CursorMemoryEntry = {
  task: string;
  actions: string[];
  path: string;
  at: number;
  /** Browser-local identity that produced the task; legacy rows have none. */
  owner?: string;
};

function currentOwner(): string {
  return useAuth.getState().user?.id ?? 'local';
}

function readAll(): CursorMemoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is CursorMemoryEntry => {
      if (!item || typeof item !== 'object') return false;
      const row = item as Record<string, unknown>;
      return typeof row.task === 'string' && Array.isArray(row.actions);
    });
  } catch {
    return [];
  }
}

function readRaw(owner = currentOwner()): CursorMemoryEntry[] {
  return readAll()
    .filter((row) => typeof row.owner !== 'string' || row.owner === owner)
    .slice(0, MAX_ENTRIES);
}

export function readCursorMemory(): CursorMemoryEntry[] {
  return readRaw();
}

export function cursorMemoryCount(): number {
  return readRaw().length;
}

export function cursorMemoryLines(limit = 4): string[] {
  return readRaw()
    .slice(0, limit)
    .map((entry) => `${entry.task}${entry.actions.length ? `（${entry.actions.join(' → ')}）` : ''}`)
    .map((line) => line.slice(0, 180));
}

function storeCursorTask(task: string, actions: string[], path: string): CursorMemoryEntry | null {
  if (typeof window === 'undefined') return null;
  const clean = task.replace(/\s+/g, ' ').trim().slice(0, 220);
  if (!clean) return null;
  const owner = currentOwner();
  const entry: CursorMemoryEntry = {
    task: clean,
    actions: actions.map((action) => action.slice(0, 80)).slice(0, 5),
    path: path.slice(0, 120),
    at: Date.now(),
    owner,
  };
  try {
    const all = readAll();
    const mine = all
      .filter((row) => typeof row.owner !== 'string' || row.owner === owner)
      .map((row) => (row.owner ? row : { ...row, owner }));
    const others = all.filter((row) => typeof row.owner === 'string' && row.owner !== owner);
    const next = [
      entry,
      ...mine.filter((row) => row.task !== clean),
    ].slice(0, MAX_ENTRIES);
    localStorage.setItem(KEY, JSON.stringify([...next, ...others]));
    if (typeof window.dispatchEvent === 'function' && typeof Event === 'function') {
      window.dispatchEvent(new Event(CURSOR_MEMORY_EVENT));
    }
    return entry;
  } catch {
    return null;
  }
}

export function rememberCursorTask(task: string, actions: CursorAction[], path = ''): CursorMemoryEntry | null {
  return storeCursorTask(
    task,
    actions.map((action) => action.action),
    path,
  );
}

/** Context actions are not planner steps; they still belong in recent cursor tasks. */
export function rememberCursorAction(task: string, actions: string[], path = ''): CursorMemoryEntry | null {
  return storeCursorTask(task, actions, path);
}

export function clearCursorMemory() {
  if (typeof window === 'undefined') return;
  const owner = currentOwner();
  try {
    const remaining = readAll().filter(
      (row) => typeof row.owner === 'string' && row.owner !== owner,
    );
    if (remaining.length) localStorage.setItem(KEY, JSON.stringify(remaining));
    else localStorage.removeItem(KEY);
  } catch {
    // storage may be blocked; nothing else to clear
  }
  if (typeof window.dispatchEvent === 'function' && typeof Event === 'function') {
    window.dispatchEvent(new Event(CURSOR_MEMORY_EVENT));
  }
}
