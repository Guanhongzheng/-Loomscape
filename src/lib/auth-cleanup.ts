'use client';

import { STORES, all, getPref, remove, setPref } from './db';
import { useUnread } from './unread';

/**
 * The product used to have browser-local password accounts. This cleanup runs
 * once per browser after the move to Supabase Auth: non-guest local accounts
 * and the works they owned are removed, while guest identities and guest data
 * are intentionally preserved.
 *
 * Owner IDs for local accounts always start with `usr_`; cloud accounts use
 * Supabase UUIDs and guests use `guest_`, so this also removes orphaned local
 * rows whose user record no longer exists.
 */
const CLEANUP_KEY = 'auth.legacy-local-accounts-cleanup';
const GUEST_SESSION_KEY = 'loomscape:session';

type UserRecord = { id: string; guest?: boolean };
type OwnedRecord = { id: string; owner?: string };

let cleanupPromise: Promise<CleanupResult> | null = null;

export type CleanupResult = {
  ran: boolean;
  removedAccounts: number;
  removedRecords: number;
};

function legacyOwner(owner: string | undefined): boolean {
  return Boolean(owner && owner.startsWith('usr_'));
}

async function readUsers(): Promise<UserRecord[]> {
  return all<UserRecord>(STORES.users);
}

function hasGuestSession(users: UserRecord[]): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const raw = localStorage.getItem(GUEST_SESSION_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { userId?: string };
    return Boolean(parsed.userId && users.some((user) => user.id === parsed.userId && user.guest));
  } catch {
    return false;
  }
}

export async function cleanupLegacyLocalAccounts(): Promise<CleanupResult> {
  if (cleanupPromise) return cleanupPromise;
  cleanupPromise = runCleanup().finally(() => {
    cleanupPromise = null;
  });
  return cleanupPromise;
}

async function runCleanup(): Promise<CleanupResult> {
  try {
    if (await getPref(CLEANUP_KEY, false)) {
      return { ran: false, removedAccounts: 0, removedRecords: 0 };
    }
  } catch {
    // A blocked preference store should not prevent the cleanup attempt.
  }

  const users = await readUsers();
  const legacyAccounts = users.filter((user) => !user.guest);
  const keepGuestSession = hasGuestSession(users);

  let removedRecords = 0;
  for (const store of [STORES.projects, STORES.memories, STORES.chats]) {
    const rows = await all<OwnedRecord>(store);
    for (const row of rows) {
      if (!legacyOwner(row.owner)) continue;
      await remove(store, row.id);
      removedRecords += 1;
    }
  }

  for (const account of legacyAccounts) {
    await remove(STORES.users, account.id);
  }

  if (typeof localStorage !== 'undefined') {
    try {
      if (!keepGuestSession) localStorage.removeItem(GUEST_SESSION_KEY);
      localStorage.removeItem('loomscape:signed-out');
      localStorage.removeItem('loomscape:unread');
    } catch {
      // private mode with blocked storage still reaches the IndexedDB cleanup
    }
  }

  // If the old local social page had persisted unread counts in memory, drop
  // them as well so the cloud social badge starts from a clean slate.
  useUnread.getState().reset();

  await setPref(CLEANUP_KEY, true);
  return { ran: true, removedAccounts: legacyAccounts.length, removedRecords };
}
