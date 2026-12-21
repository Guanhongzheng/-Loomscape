import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { STORES, all, getPref, put, resetConnection } from '@/lib/db';
import { cleanupLegacyLocalAccounts } from '@/lib/auth-cleanup';
import { useUnread } from '@/lib/unread';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => Array.from(map.keys())[index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, String(value)),
  };
}

async function dropDatabase(): Promise<void> {
  resetConnection();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('loomscape');
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
  await dropDatabase();
});

describe('legacy local-account cleanup', () => {
  it('removes old local accounts and their data but keeps guests and cloud UUID data', async () => {
    await put(STORES.users, { id: 'usr_old', handle: 'old' });
    await put(STORES.users, { id: 'usr_old_2', handle: 'old2' });
    await put(STORES.users, { id: 'guest_keep', handle: '访客', guest: true });
    await put(STORES.projects, { id: 'p_old', owner: 'usr_old' });
    await put(STORES.projects, { id: 'p_guest', owner: 'guest_keep' });
    await put(STORES.projects, { id: 'p_cloud', owner: 'c2f3b5b0-0000-4000-8000-000000000001' });
    await put(STORES.memories, { id: 'm_old', owner: 'usr_old_2' });
    await put(STORES.memories, { id: 'm_guest', owner: 'guest_keep' });
    await put(STORES.chats, { id: 'c_old', owner: 'usr_old' });
    await put(STORES.chats, { id: 'c_cloud', owner: 'c2f3b5b0-0000-4000-8000-000000000001' });

    localStorage.setItem(
      'loomscape:session',
      JSON.stringify({ userId: 'usr_old', expiresAt: Date.now() + 60_000 }),
    );
    localStorage.setItem('loomscape:signed-out', '1');
    localStorage.setItem('loomscape:unread', JSON.stringify({ counts: { old: 3 } }));
    useUnread.getState().setCount('old', 3);

    const result = await cleanupLegacyLocalAccounts();
    expect(result).toEqual({ ran: true, removedAccounts: 2, removedRecords: 3 });

    expect((await all<{ id: string }>(STORES.users)).map((row) => row.id)).toEqual(['guest_keep']);
    expect((await all<{ id: string }>(STORES.projects)).map((row) => row.id)).toEqual([
      'p_cloud',
      'p_guest',
    ]);
    expect((await all<{ id: string }>(STORES.memories)).map((row) => row.id)).toEqual(['m_guest']);
    expect((await all<{ id: string }>(STORES.chats)).map((row) => row.id)).toEqual(['c_cloud']);
    expect(localStorage.getItem('loomscape:session')).toBeNull();
    expect(localStorage.getItem('loomscape:signed-out')).toBeNull();
    expect(useUnread.getState().counts).toEqual({});
    expect(JSON.parse(localStorage.getItem('loomscape:unread') ?? '{}').counts).toEqual({});
    expect(await getPref('auth.legacy-local-accounts-cleanup', false)).toBe(true);

    expect(await cleanupLegacyLocalAccounts()).toEqual({
      ran: false,
      removedAccounts: 0,
      removedRecords: 0,
    });
  });

  it('preserves an active guest session while still removing legacy accounts', async () => {
    await put(STORES.users, { id: 'guest_keep', handle: '访客', guest: true });
    await put(STORES.users, { id: 'usr_old', handle: 'old' });
    await put(STORES.projects, { id: 'p_guest', owner: 'guest_keep' });
    await put(STORES.projects, { id: 'p_old', owner: 'usr_old' });
    localStorage.setItem(
      'loomscape:session',
      JSON.stringify({ userId: 'guest_keep', expiresAt: Date.now() + 60_000 }),
    );

    await cleanupLegacyLocalAccounts();

    const session = JSON.parse(localStorage.getItem('loomscape:session') ?? '{}') as {
      userId?: string;
    };
    expect(session.userId).toBe('guest_keep');
    expect((await all<{ id: string }>(STORES.projects)).map((row) => row.id)).toEqual(['p_guest']);
    expect((await all<{ id: string }>(STORES.users)).map((row) => row.id)).toEqual(['guest_keep']);
  });
});
