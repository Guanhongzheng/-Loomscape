import { PALETTE_COOKIE } from './palette';
import { PREFERENCE_COOKIE } from './preferences';

const STORAGE_PREFIXES = ['loomscape:', 'loom:'];
const LOCAL_STORAGE_EXACT = [
  PALETTE_COOKIE,
  PREFERENCE_COOKIE,
  'loomscape-network-ledger',
];
const LOCAL_COOKIES = [PALETTE_COOKIE, PREFERENCE_COOKIE];

export function isLocalPreferenceKey(key: string): boolean {
  return STORAGE_PREFIXES.some((prefix) => key.startsWith(prefix)) || LOCAL_STORAGE_EXACT.includes(key);
}

/**
 * Clears the browser-local preferences and lifecycle records that live outside
 * IndexedDB. This intentionally includes cursor memory, cursor mode, palette,
 * accessibility preferences, drafts, unread counts, network history, guest
 * sessions and the vault marker. Cloud data is untouched.
 */
export function clearLocalPreferenceStorage(): void {
  if (typeof window !== 'undefined') {
    try {
      for (const key of Object.keys(window.localStorage)) {
        if (isLocalPreferenceKey(key)) window.localStorage.removeItem(key);
      }
    } catch {
      // Blocked storage cannot be cleared; the reload still resets memory state.
    }
    try {
      for (const name of LOCAL_COOKIES) {
        document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
      }
    } catch {
      // Cookies blocked by the browser are already absent from the client.
    }
  }
}
