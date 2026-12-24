export const CURSOR_MODE_KEY = 'loom:cursor-mode';
export const CURSOR_MODE_EVENT = 'loomscape:cursor-mode';

export type CursorModePreference = 'auto' | 'ai' | 'off';

export function readCursorModePreference(): CursorModePreference {
  if (typeof window === 'undefined') return 'auto';
  try {
    const stored = window.localStorage.getItem(CURSOR_MODE_KEY);
    if (stored === 'ai' || stored === 'off') return stored;
  } catch {
    // Storage may be blocked; use the device default.
  }
  return 'auto';
}

/**
 * Persist the mode and notify the mounted cursor immediately. The cursor
 * itself still owns the live on/off state; this event only bridges the
 * settings panel to it.
 */
export function writeCursorModePreference(mode: CursorModePreference): void {
  if (typeof window === 'undefined') return;
  try {
    if (mode === 'auto') window.localStorage.removeItem(CURSOR_MODE_KEY);
    else window.localStorage.setItem(CURSOR_MODE_KEY, mode);
  } catch {
    // Keep the in-memory event even when storage is unavailable.
  }
  if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent(CURSOR_MODE_EVENT, { detail: mode }));
  }
}
