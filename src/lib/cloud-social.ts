'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Contact, Conversation, FriendRequest, Message } from './social-types';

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
  recalled_at?: string | null;
  attachment_kind?: string | null;
  attachment?: unknown;
};

type CloudFriendRequestRow = {
  id: string;
  requester_id: string;
  recipient_id: string;
  requester_alias: string | null;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  updated_at: string;
  responded_at: string | null;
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
  if (error?.code === 'PGRST202' || /could not find the function/i.test(message)) {
    return new Error('云端功能尚未初始化，请先执行最新的 Supabase 迁移');
  }
  if (/uid_not_found/i.test(message)) return new Error('找不到这个 UID');
  if (/cannot_message_self/i.test(message)) return new Error('不能和自己建立会话');
  if (/cannot_add_self/i.test(message)) return new Error('不能添加自己为好友');
  if (/cannot_remove_self/i.test(message)) return new Error('不能删除自己');
  if (/already_friends/i.test(message)) return new Error('你们已经是好友了');
  if (/incoming_request_pending/i.test(message)) {
    return new Error('对方已经向你发送了好友申请，请在申请列表处理');
  }
  if (/request_not_found/i.test(message)) return new Error('这条好友申请已经失效');
  if (/alias_too_long/i.test(message)) return new Error('备注名最多 80 个字符');
  if (/message_not_found/i.test(message)) return new Error('消息不存在或已被删除');
  if (/not_message_author/i.test(message)) return new Error('只能撤回自己发送的消息');
  if (/message_already_recalled/i.test(message)) return new Error('这条消息已经撤回');
  if (/invalid_attachment_kind/i.test(message)) return new Error('不支持的分享内容类型');
  if (/invalid_attachment_title/i.test(message)) return new Error('分享标题需要 1 到 120 个字符');
  if (/invalid_attachment_summary/i.test(message)) return new Error('分享摘要不能超过 500 个字符');
  if (/invalid_attachment/i.test(message)) return new Error('分享内容无效');
  if (/attachment_too_large/i.test(message)) return new Error('分享内容超过 1.5 MB，请缩小后重试');
  if (/profile_not_found/i.test(message)) return new Error('找不到当前账号资料');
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
  const message: Message = {
    id: row.id,
    conversationId: row.conversation_id,
    authorUid: row.author_uid,
    authorHandle: row.author_handle,
    text: row.text,
    createdAt: toMs(row.created_at),
  };
  if (row.recalled_at) message.recalledAt = toMs(row.recalled_at);
  if (
    !row.recalled_at &&
    (row.attachment_kind === 'project' || row.attachment_kind === 'chat') &&
    row.attachment &&
    typeof row.attachment === 'object' &&
    !Array.isArray(row.attachment)
  ) {
    const attachment = row.attachment as Record<string, unknown>;
    const data = attachment.data;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      message.attachment = {
        kind: row.attachment_kind,
        title: typeof attachment.title === 'string' ? attachment.title : '',
        summary: typeof attachment.summary === 'string' ? attachment.summary : '',
        data: data as Record<string, unknown>,
      };
    }
  }
  return message;
}

export function mapCloudFriendRequest(
  row: CloudFriendRequestRow,
  profile: CloudProfileRow,
  viewerId: string,
): FriendRequest {
  return {
    id: row.id,
    uid: profile.uid,
    handle: cloudDisplayName(profile),
    direction: row.recipient_id === viewerId ? 'incoming' : 'outgoing',
    createdAt: toMs(row.created_at),
  };
}

function firstRow<T>(data: unknown): T | null {
  if (Array.isArray(data)) return (data[0] as T | undefined) ?? null;
  return (data as T | null) ?? null;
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

export async function listCloudFriendRequests(
  supabase: SupabaseClient,
  viewerId: string,
): Promise<FriendRequest[]> {
  const { data, error } = await supabase
    .from('friend_requests')
    .select(
      'id, requester_id, recipient_id, requester_alias, status, created_at, updated_at, responded_at',
    )
    .eq('status', 'pending')
    .or(`requester_id.eq.${viewerId},recipient_id.eq.${viewerId}`)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw mapCloudSocialError(error);
  const rows = (data ?? []) as CloudFriendRequestRow[];
  if (rows.length === 0) return [];

  const otherIds = [
    ...new Set(rows.map((row) => (row.requester_id === viewerId ? row.recipient_id : row.requester_id))),
  ];
  const { data: profileRows, error: profileError } = await supabase
    .from('profiles')
    .select('id, uid, handle, display_name, bio, avatar_url')
    .in('id', otherIds);
  if (profileError) throw mapCloudSocialError(profileError);
  const profiles = new Map(
    ((profileRows ?? []) as CloudProfileRow[]).map((profile) => [profile.id, profile]),
  );

  return rows.flatMap((row) => {
    const otherId = row.requester_id === viewerId ? row.recipient_id : row.requester_id;
    const profile = profiles.get(otherId);
    return profile ? [mapCloudFriendRequest(row, profile, viewerId)] : [];
  });
}

export async function sendCloudFriendRequest(
  supabase: SupabaseClient,
  targetUid: string,
  alias?: string,
): Promise<string> {
  const { data, error } = await supabase.rpc('send_friend_request', {
    p_uid: targetUid.trim().toUpperCase(),
    p_alias: alias?.trim() || null,
  });
  if (error) throw mapCloudSocialError(error);
  if (typeof data !== 'string') throw new Error('云端没有返回好友申请 ID');
  return data;
}

export async function respondCloudFriendRequest(
  supabase: SupabaseClient,
  requestId: string,
  accept: boolean,
): Promise<string | null> {
  const { data, error } = await supabase.rpc('respond_friend_request', {
    p_request_id: requestId,
    p_accept: accept,
  });
  if (error) throw mapCloudSocialError(error);
  return typeof data === 'string' ? data : null;
}

export async function removeCloudFriend(
  supabase: SupabaseClient,
  targetUid: string,
): Promise<void> {
  const { error } = await supabase.rpc('remove_friend', {
    p_uid: targetUid.trim().toUpperCase(),
  });
  if (error) throw mapCloudSocialError(error);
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
  viewerId?: string,
): Promise<Message[]> {
  const baseSelect =
    'id, conversation_id, author_id, author_uid, author_handle, text, created_at';
  const primary = await supabase
    .from('messages')
    .select(`${baseSelect}, recalled_at, attachment_kind, attachment`)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });

  let rows: CloudMessageRow[] = [];
  if (primary.error) {
    // A deployment that predates the recall/share migrations should still
    // render the existing timeline; the newer actions remain unavailable.
    const missingNewColumns =
      /recalled_at|attachment_kind|attachment/i.test(primary.error.message) ||
      primary.error.code === '42703';
    if (!missingNewColumns) throw mapCloudSocialError(primary.error);
    const fallback = await supabase
      .from('messages')
      .select(baseSelect)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });
    if (fallback.error) throw mapCloudSocialError(fallback.error);
    rows = (fallback.data ?? []) as CloudMessageRow[];
  } else {
    rows = (primary.data ?? []) as CloudMessageRow[];
  }

  if (rows.length > 0 && viewerId) {
    try {
      const ids = rows.map((row) => row.id);
      const { data: hiddenRows, error: hiddenError } = await supabase
        .from('message_deletions')
        .select('message_id')
        .eq('user_id', viewerId)
        .in('message_id', ids);
      if (hiddenError) throw hiddenError;
      const hidden = new Set(
        ((hiddenRows ?? []) as { message_id: string }[]).map((row) => row.message_id),
      );
      rows = rows.filter((row) => !hidden.has(row.id));
    } catch {
      // Keep the timeline readable before the optional deletion table exists.
    }
  }

  return rows.map(mapCloudMessage);
}

export async function recallCloudMessage(
  supabase: SupabaseClient,
  messageId: string,
): Promise<void> {
  const { error } = await supabase.rpc('recall_message', { p_message_id: messageId });
  if (error) throw mapCloudSocialError(error);
}

export async function hideCloudMessage(
  supabase: SupabaseClient,
  messageId: string,
): Promise<void> {
  const { error } = await supabase.rpc('hide_message', { p_message_id: messageId });
  if (error) throw mapCloudSocialError(error);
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

export async function sendCloudSharedContent(
  supabase: SupabaseClient,
  conversationId: string,
  input: {
    kind: 'project' | 'chat';
    title: string;
    summary?: string;
    data: Record<string, unknown>;
  },
): Promise<Message> {
  const { data, error } = await supabase.rpc('send_shared_content', {
    p_conversation_id: conversationId,
    p_kind: input.kind,
    p_title: input.title,
    p_summary: input.summary ?? '',
    p_data: input.data,
  });
  if (error) throw mapCloudSocialError(error);
  const row = firstRow<CloudMessageRow>(data);
  if (!row) throw new Error('云端没有返回分享消息');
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
