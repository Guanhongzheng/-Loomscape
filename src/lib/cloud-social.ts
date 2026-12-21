'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Contact, Conversation, Message } from './social-types';

export type CloudProfileRow = {
  id: string;
  uid: string;
  handle: string;
  display_name: string | null;
  bio: string | null;
  avatar_url: string | null;
};

type CloudContactRow = {
  contact_id: string;
  alias: string | null;
  created_at: string;
};

type CloudConversationRow = {
  id: string;
  kind: 'direct' | 'group';
  name: string;
  code: string | null;
  announcement: string | null;
  announcement_by: string | null;
  announcement_at: string | null;
  created_at: string;
  updated_at: string;
};

type CloudMemberRow = {
  conversation_id: string;
  user_id: string;
  role: 'owner' | 'admin' | 'member';
  last_read_at: string;
  joined_at: string;
};

type CloudMessageRow = {
  id: string;
  conversation_id: string;
  author_id: string | null;
  author_uid: string;
  author_handle: string;
  text: string;
  created_at: string;
};

export type CloudConversation = Conversation & {
  /** The signed-in member's server-side read watermark. */
  lastReadAt: number;
  /** The signed-in member's role in this conversation. */
  selfRole: 'owner' | 'admin' | 'member';
};

type CloudErrorLike = { message?: string; code?: string } | null | undefined;

function toMs(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function cloudDisplayName(profile: Pick<CloudProfileRow, 'handle' | 'display_name'>) {
  return profile.display_name?.trim() || profile.handle;
}

export function mapCloudSocialError(error: CloudErrorLike): Error {
  const message = error?.message ?? '';
  if (error?.code === 'PGRST205' || /could not find the table/i.test(message)) {
    return new Error('云端数据库尚未初始化，请先执行 Supabase 迁移');
  }
  if (/uid_not_found/i.test(message)) return new Error('找不到这个 UID');
  if (/cannot_message_self/i.test(message)) return new Error('不能和自己建立会话');
  if (/group_not_found/i.test(message)) return new Error('群号不存在或已失效');
  if (/not_allowed/i.test(message)) return new Error('没有权限执行这个操作');
  if (/not_a_member/i.test(message)) return new Error('你已经不在这个会话里');
  if (/group_too_large/i.test(message)) return new Error('群成员数量超出限制');
  if (/invalid_group_name/i.test(message)) return new Error('群组名称需要 1 到 80 个字符');
  if (/invalid_message/i.test(message)) return new Error('消息不能为空，且不能超过 2000 字');
  if (/authentication_required/i.test(message)) return new Error('请先登录云端账号');
  if (/permission denied/i.test(message)) return new Error('没有权限执行这个操作');
  return new Error(message ? `云端操作失败：${message}` : '云端操作失败');
}

export function mapCloudContact(row: CloudContactRow, profile: CloudProfileRow): Contact {
  const alias = row.alias?.trim();
  return {
    uid: profile.uid,
    handle: alias || cloudDisplayName(profile),
    addedAt: toMs(row.created_at),
  };
}

export function mapCloudConversation(
  row: CloudConversationRow,
  memberRows: CloudMemberRow[],
  profiles: Map<string, CloudProfileRow>,
  viewerId: string,
): CloudConversation {
  const members = memberRows.filter((member) => member.conversation_id === row.id);
  const memberProfiles = members
    .map((member) => profiles.get(member.user_id))
    .filter((profile): profile is CloudProfileRow => Boolean(profile));

  let name = row.name;
  if (row.kind === 'direct') {
    const other = memberProfiles.find((profile) => profile.id !== viewerId);
    name = other ? cloudDisplayName(other) : '直接会话';
  } else if (!name.trim()) {
    name = '未命名群组';
  }

  const selfMember = members.find((member) => member.user_id === viewerId);
  const announcementBy = row.announcement_by ? profiles.get(row.announcement_by) : null;

  return {
    id: row.id,
    kind: row.kind,
    name,
    members: memberProfiles.map((profile) => profile.uid),
    code: row.code ?? undefined,
    announcement: row.announcement
      ? {
          text: row.announcement,
          updatedAt: toMs(row.announcement_at) || toMs(row.updated_at),
          by: announcementBy ? cloudDisplayName(announcementBy) : '',
        }
      : undefined,
    createdAt: toMs(row.created_at),
    updatedAt: toMs(row.updated_at),
    lastReadAt: toMs(selfMember?.last_read_at),
    selfRole: selfMember?.role ?? 'member',
  };
}

export function mapCloudMessage(row: CloudMessageRow): Message {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    authorUid: row.author_uid,
    authorHandle: row.author_handle,
    text: row.text,
    createdAt: toMs(row.created_at),
  };
}

function firstRow<T>(data: unknown): T | null {
  if (Array.isArray(data)) return (data[0] as T | undefined) ?? null;
  return (data as T | null) ?? null;
}

async function lookupProfile(supabase: SupabaseClient, uid: string): Promise<CloudProfileRow | null> {
  const { data, error } = await supabase.rpc('lookup_profile', { p_uid: uid });
  if (error) throw mapCloudSocialError(error);
  return firstRow<CloudProfileRow>(data);
}

export async function listCloudContacts(
  supabase: SupabaseClient,
  viewerId: string,
): Promise<Contact[]> {
  const { data: contactRows, error } = await supabase
    .from('contacts')
    .select('contact_id, alias, created_at')
    .eq('owner_id', viewerId)
    .order('created_at', { ascending: false });
  if (error) throw mapCloudSocialError(error);
  const rows = (contactRows ?? []) as CloudContactRow[];
  if (rows.length === 0) return [];

  const profileIds = [...new Set(rows.map((row) => row.contact_id))];
  const { data: profileRows, error: profileError } = await supabase
    .from('profiles')
    .select('id, uid, handle, display_name, bio, avatar_url')
    .in('id', profileIds);
  if (profileError) throw mapCloudSocialError(profileError);
  const profiles = new Map(
    ((profileRows ?? []) as CloudProfileRow[]).map((profile) => [profile.id, profile]),
  );

  return rows.flatMap((row) => {
    const profile = profiles.get(row.contact_id);
    return profile ? [mapCloudContact(row, profile)] : [];
  });
}

export async function addCloudContact(
  supabase: SupabaseClient,
  viewerId: string,
  rawUid: string,
  alias?: string,
): Promise<Contact> {
  const uid = rawUid.trim().toUpperCase();
  if (uid.length < 4) throw new Error('UID 至少 4 位');
  const profile = await lookupProfile(supabase, uid);
  if (!profile) throw new Error('找不到这个 UID');
  if (profile.id === viewerId) throw new Error('这是你自己的 UID');

  const aliasValue = alias?.trim();
  const { data, error } = await supabase
    .from('contacts')
    .upsert(
      {
        owner_id: viewerId,
        contact_id: profile.id,
        // Omit an empty alias so re-adding an existing contact does not erase
        // the nickname the owner set earlier.
        ...(aliasValue ? { alias: aliasValue } : {}),
      },
      { onConflict: 'owner_id,contact_id' },
    )
    .select('contact_id, alias, created_at')
    .single();
  if (error) throw mapCloudSocialError(error);
  return mapCloudContact(data as CloudContactRow, profile);
}

export async function listCloudConversations(
  supabase: SupabaseClient,
  viewerId: string,
): Promise<CloudConversation[]> {
  const { data: conversationRows, error } = await supabase
    .from('conversations')
    .select(
      'id, kind, name, code, announcement, announcement_by, announcement_at, created_at, updated_at',
    )
    .order('updated_at', { ascending: false });
  if (error) throw mapCloudSocialError(error);
  const rows = (conversationRows ?? []) as CloudConversationRow[];
  if (rows.length === 0) return [];

  const conversationIds = rows.map((row) => row.id);
  const { data: memberRows, error: memberError } = await supabase
    .from('conversation_members')
    .select('conversation_id, user_id, role, last_read_at, joined_at')
    .in('conversation_id', conversationIds);
  if (memberError) throw mapCloudSocialError(memberError);
  const members = (memberRows ?? []) as CloudMemberRow[];

  const profileIds = new Set<string>();
  for (const member of members) profileIds.add(member.user_id);
  for (const row of rows) {
    if (row.announcement_by) profileIds.add(row.announcement_by);
  }
  profileIds.add(viewerId);

  const { data: profileRows, error: profileError } = await supabase
    .from('profiles')
    .select('id, uid, handle, display_name, bio, avatar_url')
    .in('id', [...profileIds]);
  if (profileError) throw mapCloudSocialError(profileError);
  const profiles = new Map(
    ((profileRows ?? []) as CloudProfileRow[]).map((profile) => [profile.id, profile]),
  );

  return rows.map((row) => mapCloudConversation(row, members, profiles, viewerId));
}

export async function ensureCloudDirect(
  supabase: SupabaseClient,
  targetUid: string,
): Promise<string> {
  const { data, error } = await supabase.rpc('ensure_direct_conversation', {
    p_uid: targetUid.trim().toUpperCase(),
  });
  if (error) throw mapCloudSocialError(error);
  if (typeof data !== 'string') throw new Error('云端没有返回会话 ID');
  return data;
}

export async function createCloudGroup(
  supabase: SupabaseClient,
  name: string,
  memberUids: string[],
): Promise<string> {
  const { data, error } = await supabase.rpc('create_group_conversation', {
    p_name: name,
    p_member_uids: memberUids,
  });
  if (error) throw mapCloudSocialError(error);
  if (typeof data !== 'string') throw new Error('云端没有返回群组 ID');
  return data;
}

export async function joinCloudGroupByCode(
  supabase: SupabaseClient,
  code: string,
): Promise<string> {
  const { data, error } = await supabase.rpc('join_group_by_code', {
    p_code: code.trim().toUpperCase(),
  });
  if (error) throw mapCloudSocialError(error);
  if (typeof data !== 'string') throw new Error('云端没有返回群组 ID');
  return data;
}

export async function listCloudMessages(
  supabase: SupabaseClient,
  conversationId: string,
): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages')
    .select('id, conversation_id, author_id, author_uid, author_handle, text, created_at')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });
  if (error) throw mapCloudSocialError(error);
  return ((data ?? []) as CloudMessageRow[]).map(mapCloudMessage);
}

export async function sendCloudMessage(
  supabase: SupabaseClient,
  conversationId: string,
  text: string,
): Promise<Message> {
  const { data, error } = await supabase.rpc('send_message', {
    p_conversation_id: conversationId,
    p_text: text,
  });
  if (error) throw mapCloudSocialError(error);
  const row = firstRow<CloudMessageRow>(data);
  if (!row) throw new Error('云端没有返回消息');
  return mapCloudMessage(row);
}

export async function setCloudAnnouncement(
  supabase: SupabaseClient,
  conversationId: string,
  text: string,
): Promise<void> {
  const { error } = await supabase.rpc('set_group_announcement', {
    p_conversation_id: conversationId,
    p_text: text,
  });
  if (error) throw mapCloudSocialError(error);
}

export async function markCloudConversationRead(
  supabase: SupabaseClient,
  conversationId: string,
): Promise<void> {
  const { error } = await supabase.rpc('mark_conversation_read', {
    p_conversation_id: conversationId,
  });
  if (error) throw mapCloudSocialError(error);
}

export async function countCloudUnread(
  supabase: SupabaseClient,
  conversations: CloudConversation[],
  viewerUid: string,
): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  await Promise.all(
    conversations.map(async (conversation) => {
      let query = supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('conversation_id', conversation.id)
        .neq('author_uid', viewerUid);
      if (conversation.lastReadAt > 0) {
        query = query.gt('created_at', new Date(conversation.lastReadAt).toISOString());
      }
      const { count, error } = await query;
      if (error) throw mapCloudSocialError(error);
      counts[conversation.id] = count ?? 0;
    }),
  );
  return counts;
}
