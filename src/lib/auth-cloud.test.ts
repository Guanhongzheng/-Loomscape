import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetConnection } from '@/lib/db';

const cloud = vi.hoisted(() => {
  type CloudSession = { user: { id: string; email: string } };
  type ProfileRow = {
    id: string;
    uid: string;
    handle: string;
    display_name: string | null;
    bio: string | null;
    avatar_url: string | null;
    created_at: string;
    updated_at: string;
  };
  type ErrorShape = { message: string };

  const id = 'cloud-user-1';
  const email = 'cloud@loom.test';
  const state: {
    session: CloudSession | null;
    signInError: ErrorShape | null;
    profileError: ErrorShape | null;
    signUpNeedsConfirmation: boolean;
    updatedFields: Record<string, string | null>;
  } = {
    session: null,
    signInError: null,
    profileError: null,
    signUpNeedsConfirmation: true,
    updatedFields: {},
  };

  const profile: ProfileRow = {
    id,
    uid: 'CLOUD123',
    handle: 'cloud-handle',
    display_name: 'Cloud Name',
    bio: 'Cloud bio',
    avatar_url: null,
    created_at: '2026-12-16T05:00:00.000Z',
    updated_at: '2026-12-16T05:01:00.000Z',
  };

  function session(): CloudSession {
    return { user: { id, email } };
  }

  function profileData(): ProfileRow {
    return {
      ...profile,
      display_name: state.updatedFields.display_name ?? profile.display_name,
      bio: state.updatedFields.bio ?? profile.bio,
      avatar_url:
        state.updatedFields.avatar_url !== undefined
          ? state.updatedFields.avatar_url
          : profile.avatar_url,
    };
  }

  const query = {
    select() {
      return query;
    },
    eq() {
      return query;
    },
    update(patch: Record<string, string | null>) {
      state.updatedFields = { ...state.updatedFields, ...patch };
      return query;
    },
    async maybeSingle() {
      return { data: state.profileError ? null : profileData(), error: state.profileError };
    },
    async single() {
      return { data: state.profileError ? null : profileData(), error: state.profileError };
    },
  };

  const client = {
    auth: {
      async getSession() {
        return { data: { session: state.session }, error: null };
      },
      onAuthStateChange() {
        return {
          data: { subscription: { unsubscribe: () => undefined } },
        };
      },
      async signInWithPassword() {
        if (state.signInError) {
          return { data: { session: null, user: null }, error: state.signInError };
        }
        state.session = session();
        return {
          data: { session: state.session, user: state.session.user },
          error: null,
        };
      },
      async signUp() {
        if (state.signUpNeedsConfirmation) {
          return { data: { session: null, user: null }, error: null };
        }
        state.session = session();
        return {
          data: { session: state.session, user: state.session.user },
          error: null,
        };
      },
      async signOut() {
        state.session = null;
        return { error: null };
      },
    },
    from() {
      return query;
    },
  };

  return { state, client, email };
});

vi.mock('@/lib/supabase', () => ({
  cloudConfigured: true,
  getSupabase: () => cloud.client,
}));

import { useAuth } from '@/lib/auth';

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
  cloud.state.session = null;
  cloud.state.signInError = null;
  cloud.state.profileError = null;
  cloud.state.signUpNeedsConfirmation = true;
  cloud.state.updatedFields = {};
  useAuth.setState({ user: null, ready: false, busy: false });
});

describe('cloud accounts', () => {
  it('signs in and maps the Supabase profile into the app profile', async () => {
    await useAuth.getState().login(cloud.email, 'password-123');
    expect(useAuth.getState().user).toMatchObject({
      id: 'cloud-user-1',
      uid: 'CLOUD123',
      handle: 'cloud-handle',
      displayName: 'Cloud Name',
      bio: 'Cloud bio',
      email: cloud.email,
      createdAt: Date.parse('2026-12-16T05:00:00.000Z'),
    });
    expect(useAuth.getState().user?.guest).toBeUndefined();
    expect(useAuth.getState().ready).toBe(true);
  });

  it('translates a bad-password login failure', async () => {
    cloud.state.signInError = { message: 'Invalid login credentials' };
    await expect(useAuth.getState().login(cloud.email, 'wrong-password')).rejects.toThrow(
      '邮箱或密码不正确',
    );
    expect(useAuth.getState().user).toBeNull();
    expect(useAuth.getState().busy).toBe(false);
  });

  it('reports a registration that is waiting for email confirmation', async () => {
    await expect(
      useAuth.getState().register(cloud.email, 'password-123', '新昵称'),
    ).resolves.toEqual({ needsConfirmation: true });
    expect(useAuth.getState().user).toBeNull();
  });

  it('logs in immediately when Supabase returns a session on sign-up', async () => {
    cloud.state.signUpNeedsConfirmation = false;
    await expect(
      useAuth.getState().register(cloud.email, 'password-123', '新昵称'),
    ).resolves.toEqual({ needsConfirmation: false });
    expect(useAuth.getState().user?.id).toBe('cloud-user-1');
  });

  it('hydrates a saved cloud session into the app profile', async () => {
    cloud.state.session = { user: { id: 'cloud-user-1', email: cloud.email } };
    await useAuth.getState().hydrate();
    expect(useAuth.getState().user?.id).toBe('cloud-user-1');
    expect(useAuth.getState().user?.uid).toBe('CLOUD123');
  });

  it('writes profile edits to the cloud profile using database column names', async () => {
    await useAuth.getState().login(cloud.email, 'password-123');
    await useAuth.getState().updateProfile({
      displayName: ' 新名字 ',
      bio: ' 新个签 ',
      avatar: 'data:image/png;base64,AAAA',
    });
    expect(cloud.state.updatedFields).toMatchObject({
      display_name: '新名字',
      bio: '新个签',
      avatar_url: 'data:image/png;base64,AAAA',
    });
    expect(useAuth.getState().user).toMatchObject({
      displayName: '新名字',
      bio: '新个签',
      avatar: 'data:image/png;base64,AAAA',
    });
  });

  it('clears the cloud identity on logout', async () => {
    await useAuth.getState().login(cloud.email, 'password-123');
    await useAuth.getState().logout();
    expect(useAuth.getState().user).toBeNull();
    expect(cloud.state.session).toBeNull();
  });
});
