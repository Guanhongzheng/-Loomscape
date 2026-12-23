import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORES, all, get, put, resetConnection } from '@/lib/db';

vi.mock('@/lib/supabase', () => ({
  cloudConfigured: false,
  getSupabase: () => null,
}));

import { passwordProblem, profileDisplayName, useAuth } from '@/lib/auth';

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
  useAuth.setState({ user: null, ready: false, busy: false });
});

describe('password policy', () => {
  it('accepts letters and digits of at least eight characters', () => {
    expect(passwordProblem('NightShift2026')).toBeNull();
    expect(passwordProblem('OnlyDigits123')).toBeNull();
    expect(passwordProblem('short1')).toBe('密码至少需要 8 位字符');
  });

  it('rejects Chinese characters and symbols', () => {
    expect(passwordProblem('夜里的灯光123')).toBe('密码只能包含数字和字母');
    expect(passwordProblem('Night-Shift-2026')).toBe('密码只能包含数字和字母');
  });
});

describe('profile display name', () => {
  it('prefers the edited display name and falls back to the handle', () => {
    expect(profileDisplayName({ displayName: '新名字', handle: 'old-handle' })).toBe('新名字');
    expect(profileDisplayName({ displayName: '  ', handle: 'old-handle' })).toBe('old-handle');
    expect(profileDisplayName(null)).toBe('');
  });
});

describe('guest identity', () => {
  it('creates a second guest after the first one signed out', async () => {
    await useAuth.getState().enterAsGuest();
    const first = useAuth.getState().user;
    expect(first?.guest).toBe(true);
    expect(first?.uid).toMatch(/^[A-Z0-9]{8}$/);

    await useAuth.getState().logout();
    await expect(useAuth.getState().enterAsGuest()).resolves.toBeUndefined();
    const second = useAuth.getState().user;
    expect(second?.guest).toBe(true);
    expect(second?.uid).not.toBe(first?.uid);

    const rows = await all<{ id: string; email?: string; guest?: boolean }>(STORES.users);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.email === undefined)).toBe(true);
    expect(rows.every((row) => row.guest)).toBe(true);
  });

  it('restores the active guest from its local session', async () => {
    await useAuth.getState().enterAsGuest();
    const first = useAuth.getState().user;
    useAuth.setState({ user: null, ready: false });
    await useAuth.getState().hydrate();
    expect(useAuth.getState().user?.id).toBe(first?.id);
    expect(useAuth.getState().user?.guest).toBe(true);
  });

  it('does not revive a legacy local password account', async () => {
    await put(STORES.users, { id: 'usr_legacy', handle: '旧账号', createdAt: 1 });
    localStorage.setItem(
      'loomscape:session',
      JSON.stringify({ userId: 'usr_legacy', expiresAt: Date.now() + 60_000 }),
    );
    useAuth.setState({ user: null, ready: false });
    await useAuth.getState().hydrate();
    expect(useAuth.getState().user).toBeNull();
    expect(await get(STORES.users, 'usr_legacy')).toBeUndefined();
  });

  it('updates a guest profile locally, including removing the avatar', async () => {
    await useAuth.getState().enterAsGuest();
    const guestId = useAuth.getState().user!.id;
    await useAuth.getState().updateProfile({
      displayName: ' 夜班 ',
      bio: ' 一句话 ',
      avatar: 'data:image/png;base64,AAAA',
    });
    expect(useAuth.getState().user).toMatchObject({
      displayName: '夜班',
      bio: '一句话',
      avatar: 'data:image/png;base64,AAAA',
    });
    await useAuth.getState().updateProfile({ avatar: '' });
    expect(useAuth.getState().user?.avatar).toBeUndefined();
    expect((await get<{ avatar?: string }>(STORES.users, guestId))?.avatar).toBeUndefined();
  });

  it('rejects cloud login and registration when Supabase is not configured', async () => {
    await expect(
      useAuth.getState().login('editor@loom.test', 'loomscape-2026'),
    ).rejects.toThrow(/云端账号未配置/);
    await expect(
      useAuth.getState().register('editor@loom.test', 'loomscape2026', '编辑'),
    ).rejects.toThrow(/云端账号未配置/);
    expect(useAuth.getState().user).toBeNull();
  });

  it('starts signed out after a guest logs out', async () => {
    await useAuth.getState().enterAsGuest();
    await useAuth.getState().logout();
    expect(localStorage.getItem('loomscape:session')).toBeNull();
    useAuth.setState({ user: null, ready: false });
    await useAuth.getState().hydrate();
    expect(useAuth.getState().user).toBeNull();
  });
});
