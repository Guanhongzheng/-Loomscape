'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { mapCloudSocialError, type CloudProfileRow } from './cloud-social';
import {
  listCloudSharedWorksByIds,
  type SharedWork,
} from './shared-works';

type CloudPostRow = {
  id: string;
  owner_id: string;
  content: string;
  work_id: string | null;
  created_at: string;
  updated_at: string;
};

export type SharedPost = {
  id: string;
  ownerId: string;
  ownerUid: string;
  ownerHandle: string;
  ownerAvatar?: string;
  content: string;
  work?: SharedWork;
  createdAt: number;
  updatedAt: number;
};

export type SharedPostInput = {
  ownerId: string;
  content: string;
  workId?: string | null;
};

function toMs(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function postContent(value: string): string {
  const content = value.trim().slice(0, 2000);
  if (!content) throw new Error('动态内容不能为空');
  return content;
}

export async function listCloudPosts(
  supabase: SupabaseClient,
  options: { limit?: number; ownerId?: string } = {},
): Promise<SharedPost[]> {
  let query = supabase
    .from('shared_posts')
    .select('id, owner_id, content, work_id, created_at, updated_at')
    .order('updated_at', { ascending: false })
    .limit(Math.max(1, Math.min(options.limit ?? 60, 100)));
  if (options.ownerId) query = query.eq('owner_id', options.ownerId);

  const { data, error } = await query;
  if (error) throw mapCloudSocialError(error);
  const rows = (data ?? []) as CloudPostRow[];
  if (rows.length === 0) return [];

  const ownerIds = [...new Set(rows.map((row) => row.owner_id))];
  const { data: profileRows, error: profileError } = await supabase
    .from('profiles')
    .select('id, uid, handle, display_name, bio, avatar_url')
    .in('id', ownerIds);
  if (profileError) throw mapCloudSocialError(profileError);
  const profiles = new Map(
    ((profileRows ?? []) as CloudProfileRow[]).map((profile) => [profile.id, profile]),
  );

  const workIds = rows
    .map((row) => row.work_id)
    .filter((id): id is string => Boolean(id));
  const workRows = await listCloudSharedWorksByIds(supabase, workIds);
  const works = new Map(workRows.map((work) => [work.id, work]));

  return rows.map((row) => {
    const profile = profiles.get(row.owner_id);
    return {
      id: row.id,
      ownerId: row.owner_id,
      ownerUid: profile?.uid ?? '',
      ownerHandle:
        profile?.display_name?.trim() || profile?.handle || `用户 ${row.owner_id.slice(0, 6)}`,
      ownerAvatar: profile?.avatar_url || undefined,
      content: row.content,
      work: row.work_id ? works.get(row.work_id) : undefined,
      createdAt: toMs(row.created_at),
      updatedAt: toMs(row.updated_at),
    };
  });
}

export async function createCloudPost(
  supabase: SupabaseClient,
  input: SharedPostInput,
): Promise<void> {
  const { error } = await supabase.from('shared_posts').insert({
    owner_id: input.ownerId,
    content: postContent(input.content),
    work_id: input.workId || null,
  });
  if (error) throw mapCloudSocialError(error);
}

export async function updateCloudPost(
  supabase: SupabaseClient,
  postId: string,
  content: string,
): Promise<void> {
  const { error } = await supabase
    .from('shared_posts')
    .update({ content: postContent(content) })
    .eq('id', postId);
  if (error) throw mapCloudSocialError(error);
}

export async function deleteCloudPost(
  supabase: SupabaseClient,
  postId: string,
): Promise<void> {
  const { error } = await supabase.from('shared_posts').delete().eq('id', postId);
  if (error) throw mapCloudSocialError(error);
}
