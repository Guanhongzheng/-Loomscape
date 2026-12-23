'use client';

import { create } from 'zustand';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { STORES, get, put } from './db';
import { opaqueId, publicUid } from './id';
import { cloudConfigured, getSupabase } from './supabase';
import { cleanupLegacyLocalAccounts } from './auth-cleanup';
import { useUnread } from './unread';

const SESSION_KEY = 'loomscape:session';
const SESSION_TTL = 1000 * 60 * 60 * 24 * 14;
const AVATAR_RE = /^data:image\/(png|jpeg|webp);base64,/;

export type Profile = {
  id: string;
  uid: string;
  handle: string;
  /** Shown instead of `handle` when set; identity still keys on id/uid. */
  displayName?: string;
  /** One line about the person. */
  bio?: string;
  /**
   * A single 256×256 image. Cloud accounts store this in `profiles.avatar_url`
   * as a data URL for now (same single-image/no-history policy as before).
   */
  avatar?: string;
  profileUpdatedAt?: number;
  /** Guests have no email, which also keeps them out of the unique index. */
  email?: string;
  createdAt: number;
  guest?: boolean;
};

type ProfilePatch = { displayName?: string; bio?: string; avatar?: string };

export function profileDisplayName(
  profile: Pick<Profile, 'displayName' | 'handle'> | null | undefined,
): string {
  return profile?.displayName?.trim() || profile?.handle || '';
}

type CloudProfileRow = {
  id: string;
  uid: string;
  handle: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
};

type AuthState = {
  user: Profile | null;
  ready: boolean;
  busy: boolean;
  cloudConfigured: boolean;
  hydrate: () => Promise<void>;
  register: (
    email: string,
    password: string,
    handle?: string,
  ) => Promise<{ needsConfirmation: boolean }>;
  login: (email: string, password: string) => Promise<void>;
  enterAsGuest: () => Promise<void>;
  updateProfile: (patch: ProfilePatch) => Promise<void>;
  logout: () => Promise<void>;
};

let hydratePromise: Promise<void> | null = null;
let authSubscription: { unsubscribe: () => void } | null = null;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** New passwords are alphanumeric only; existing accounts keep their login. */
export function passwordProblem(password: string): string | null {
  if (!/^[A-Za-z0-9]+$/.test(password)) {
    return '密码只能包含数字和字母';
  }
  if (password.length < 8) {
    return '密码至少需要 8 位字符';
  }
  return null;
}

function toError(error: { message?: string } | null | undefined): Error {
  const message = (error?.message ?? '').toLowerCase();
  if (message.includes('invalid login credentials')) return new Error('邮箱或密码不正确');
  if (message.includes('email not confirmed')) {
    return new Error('邮箱尚未验证，请先打开确认邮件');
  }
  if (message.includes('user already registered')) return new Error('该邮箱已注册');
  if (message.includes('password should be at least')) return new Error('密码至少需要 8 位字符');
  if (message.includes('rate limit')) return new Error('操作过于频繁，请稍后再试');
  if (message.includes('failed to fetch') || message.includes('networkerror')) {
    return new Error('无法连接云端服务，请检查网络后重试');
  }
  if (message.includes('database error saving new user')) {
    return new Error('云端账号创建失败，请确认 profiles 表和注册触发器已部署');
  }
  return new Error(error?.message ? `云端操作失败：${error.message}` : '云端操作失败');
}

function toMillis(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function profileFromCloudRow(row: CloudProfileRow, email?: string | null): Profile {
  return {
    id: row.id,
    uid: row.uid,
    handle: row.handle,
    displayName: row.display_name?.trim() || undefined,
    bio: row.bio?.trim() || undefined,
    avatar: row.avatar_url || undefined,
    profileUpdatedAt: toMillis(row.updated_at) || undefined,
    email: email ?? undefined,
    createdAt: toMillis(row.created_at),
  };
}

function profileFromStoredGuest(row: Profile): Profile {
  return {
    id: row.id,
    uid: row.uid,
    handle: row.handle,
    displayName: row.displayName,
    bio: row.bio,
    avatar: row.avatar,
    profileUpdatedAt: row.profileUpdatedAt,
    email: row.email,
    createdAt: row.createdAt,
    guest: true,
  };
}

function readGuestSession(): string | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { userId: string; expiresAt: number };
    if (!parsed.userId || parsed.expiresAt < Date.now()) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed.userId;
  } catch {
    return null;
  }
}

function writeGuestSession(userId: string): void {
  try {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ userId, expiresAt: Date.now() + SESSION_TTL }),
    );
  } catch {
    // private mode without storage still works in memory
  }
}

function clearGuestSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore a blocked storage; the in-memory store is authoritative
  }
}

async function loadGuest(): Promise<Profile | null> {
  const userId = readGuestSession();
  if (!userId) return null;
  try {
    const row = await get<Profile>(STORES.users, userId);
    if (row?.guest) return profileFromStoredGuest(row);
  } catch {
    // fall through and clear an unusable session
  }
  clearGuestSession();
  return null;
}

async function readCloudProfile(client: SupabaseClient, session: Session): Promise<Profile> {
  const { data, error } = await client
    .from('profiles')
    .select('id, uid, handle, display_name, bio, avatar_url, created_at, updated_at')
    .eq('id', session.user.id)
    .maybeSingle();

  if (error) throw toError(error);
  if (!data) {
    throw new Error('云端资料未就绪，请确认数据库迁移和注册触发器已部署');
  }
  return profileFromCloudRow(data as CloudProfileRow, session.user.email);
}

function confirmationRedirect(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const path = window.location.pathname;
  const next = path.startsWith('/auth/') ? '/studio' : `${path}${window.location.search}`;
  return `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
}

async function adoptCloudSession(session: Session): Promise<Profile | null> {
  const client = getSupabase();
  if (!client) return null;
  const profile = await readCloudProfile(client, session);
  // A sign-out may have happened while the profile query was in flight.
  // getSession() reads the local auth state; never install a stale profile.
  const { data } = await client.auth.getSession();
  if (data.session?.user.id !== session.user.id) return null;
  clearGuestSession();
  useAuth.setState({ user: profile, ready: true });
  return profile;
}

function ensureAuthSubscription(client: SupabaseClient): void {
  if (authSubscription) return;
  const { data } = client.auth.onAuthStateChange((event, session) => {
    if (session) {
      void adoptCloudSession(session).catch((error) => {
        console.error('[auth] failed to load profile for auth event', error);
      });
      return;
    }
    // An empty INITIAL_SESSION is normal during startup. Only an explicit
    // sign-out should tear down a cloud identity; hydrate handles the former.
    if (event === 'SIGNED_OUT' && useAuth.getState().user && !useAuth.getState().user?.guest) {
      useAuth.setState({ user: null, ready: true });
    }
  });
  authSubscription = data.subscription;
}

export const useAuth = create<AuthState>((set, getState) => ({
  user: null,
  ready: false,
  busy: false,
  cloudConfigured,

  hydrate: async () => {
    if (getState().ready) return;
    if (hydratePromise) return hydratePromise;

    hydratePromise = (async () => {
      await cleanupLegacyLocalAccounts().catch((error) => {
        console.warn('[auth] legacy local cleanup failed', error);
      });

      const client = getSupabase();
      if (client) {
        ensureAuthSubscription(client);
        const { data } = await client.auth.getSession();
        if (data.session) {
          try {
            const profile = await adoptCloudSession(data.session);
            if (profile) return;
          } catch (error) {
            console.error('[auth] failed to load cloud profile', error);
          }
          // A session exists but its profile could not be read. Do not fall
          // back to a guest session while a cloud session is active.
          set({ user: null, ready: true });
          return;
        }
      }

      const guest = await loadGuest();
      set({ user: guest, ready: true });
    })().finally(() => {
      hydratePromise = null;
    });

    return hydratePromise;
  },

  register: async (email, password, handle) => {
    const address = normalizeEmail(email);
    if (!validEmail(address)) throw new Error('请输入有效的邮箱地址');
    const issue = passwordProblem(password);
    if (issue) throw new Error(issue);

    const client = getSupabase();
    if (!client) throw new Error('云端账号未配置，当前只能使用访客模式');
    await cleanupLegacyLocalAccounts().catch((error) => {
      console.warn('[auth] legacy local cleanup failed', error);
    });
    ensureAuthSubscription(client);

    set({ busy: true });
    try {
      const { data, error } = await client.auth.signUp({
        email: address,
        password,
        options: {
          data: handle?.trim() ? { handle: handle.trim().slice(0, 40) } : undefined,
          emailRedirectTo: confirmationRedirect(),
        },
      });
      if (error) throw toError(error);

      if (data.session) {
        await adoptCloudSession(data.session);
        useUnread.getState().reset();
        return { needsConfirmation: false };
      }
      return { needsConfirmation: true };
    } finally {
      set({ busy: false });
    }
  },

  login: async (email, password) => {
    const address = normalizeEmail(email);
    if (!validEmail(address)) throw new Error('请输入有效的邮箱地址');

    const client = getSupabase();
    if (!client) throw new Error('云端账号未配置，当前只能使用访客模式');
    await cleanupLegacyLocalAccounts().catch((error) => {
      console.warn('[auth] legacy local cleanup failed', error);
    });
    ensureAuthSubscription(client);

    set({ busy: true });
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: address,
        password,
      });
      if (error) throw toError(error);
      if (!data.session) throw new Error('云端没有返回登录会话');
      await adoptCloudSession(data.session);
      useUnread.getState().reset();
    } finally {
      set({ busy: false });
    }
  },

  enterAsGuest: async () => {
    set({ busy: true });
    try {
      await cleanupLegacyLocalAccounts().catch((error) => {
        console.warn('[auth] legacy local cleanup failed', error);
      });
      const client = getSupabase();
      if (client) {
        try {
          // Local first: the device must be able to leave the cloud account
          // even if the revocation request is slow or offline.
          await client.auth.signOut({ scope: 'local' });
        } catch {
          // A failed network sign-out must not stop a local guest session.
        }
      }
      clearGuestSession();

      const profile: Profile = {
        id: opaqueId('guest'),
        uid: publicUid(),
        handle: '访客',
        createdAt: Date.now(),
        guest: true,
      };
      await put(STORES.users, profile);
      writeGuestSession(profile.id);
      useUnread.getState().reset();
      set({ user: profile, ready: true, busy: false });
    } catch (error) {
      set({ busy: false });
      throw error;
    }
  },

  updateProfile: async (patch) => {
    const current = getState().user;
    if (!current) throw new Error('请先登录或使用访客身份');

    if (!current.guest) {
      const client = getSupabase();
      if (!client) throw new Error('云端账号未配置');
      const changes: Record<string, string | null> = {};

      if (patch.displayName !== undefined) {
        const value = patch.displayName.trim().slice(0, 24);
        changes.display_name = value || null;
      }
      if (patch.bio !== undefined) {
        const value = patch.bio.trim().slice(0, 40);
        changes.bio = value || null;
      }
      if (patch.avatar !== undefined) {
        if (!patch.avatar) {
          changes.avatar_url = null;
        } else if (AVATAR_RE.test(patch.avatar) && patch.avatar.length <= 400_000) {
          changes.avatar_url = patch.avatar;
        } else {
          throw new Error('头像数据无效');
        }
      }
      if (Object.keys(changes).length === 0) return;

      const { data, error } = await client
        .from('profiles')
        .update(changes)
        .eq('id', current.id)
        .select('id, uid, handle, display_name, bio, avatar_url, created_at, updated_at')
        .single();
      if (error) throw toError(error);
      set({ user: profileFromCloudRow(data as CloudProfileRow, current.email) });
      return;
    }

    const stored = await get<Profile>(STORES.users, current.id);
    if (!stored) throw new Error('找不到当前访客记录');
    const next: Profile = { ...stored };

    if (patch.displayName !== undefined) {
      const value = patch.displayName.trim().slice(0, 24);
      if (value) next.displayName = value;
      else delete next.displayName;
    }
    if (patch.bio !== undefined) {
      const value = patch.bio.trim().slice(0, 40);
      if (value) next.bio = value;
      else delete next.bio;
    }
    if (patch.avatar !== undefined) {
      if (!patch.avatar) {
        delete next.avatar;
      } else if (AVATAR_RE.test(patch.avatar) && patch.avatar.length <= 400_000) {
        next.avatar = patch.avatar;
      } else {
        throw new Error('头像数据无效');
      }
    }
    next.profileUpdatedAt = Date.now();

    await put(STORES.users, next);
    set({ user: profileFromStoredGuest(next) });
  },

  logout: async () => {
    clearGuestSession();
    useUnread.getState().reset();
    set({ user: null, ready: true, busy: false });
    const client = getSupabase();
    if (client) {
      await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    }
  },
}));
