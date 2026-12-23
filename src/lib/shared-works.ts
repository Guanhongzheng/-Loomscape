'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { saveAssetFromDataUrl } from './assets';
import { mapCloudSocialError, type CloudProfileRow } from './cloud-social';
import { opaqueId } from './id';
import { saveProject, listProjects, type Project, type ProjectKind } from './projects';

const SHARED_KINDS: ProjectKind[] = ['text', 'image', 'video', 'voice', 'story'];
const MAX_SHARED_PAYLOAD = 1_500_000;

type CloudSharedWorkRow = {
  id: string;
  owner_id: string;
  source_project_id: string;
  kind: string;
  title: string;
  summary: string | null;
  payload: unknown;
  created_at: string;
  updated_at: string;
};

export type SharedWork = {
  id: string;
  ownerId: string;
  ownerUid: string;
  ownerHandle: string;
  ownerAvatar?: string;
  sourceProjectId: string;
  kind: ProjectKind;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
};

export type SharedWorkInput = {
  ownerId: string;
  sourceProjectId: string;
  kind: ProjectKind;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
};

function toMs(value: string | null | undefined): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isProjectKind(value: string): value is ProjectKind {
  return SHARED_KINDS.includes(value as ProjectKind);
}

function ownerName(profile: CloudProfileRow | undefined, ownerId: string): string {
  return profile?.display_name?.trim() || profile?.handle || `用户 ${ownerId.slice(0, 6)}`;
}

async function profilesById(
  supabase: SupabaseClient,
  ownerIds: string[],
): Promise<Map<string, CloudProfileRow>> {
  if (ownerIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, uid, handle, display_name, bio, avatar_url')
    .in('id', ownerIds);
  if (error) throw mapCloudSocialError(error);
  return new Map(((data ?? []) as CloudProfileRow[]).map((profile) => [profile.id, profile]));
}

function bindSharedWorks(
  rows: CloudSharedWorkRow[],
  profiles: Map<string, CloudProfileRow>,
): SharedWork[] {
  return rows.flatMap((row) => {
    if (!isProjectKind(row.kind)) return [];
    const profile = profiles.get(row.owner_id);
    return [
      {
        id: row.id,
        ownerId: row.owner_id,
        ownerUid: profile?.uid ?? '',
        ownerHandle: ownerName(profile, row.owner_id),
        ownerAvatar: profile?.avatar_url || undefined,
        sourceProjectId: row.source_project_id,
        kind: row.kind,
        title: row.title,
        summary: row.summary ?? '',
        payload:
          row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
            ? (row.payload as Record<string, unknown>)
            : {},
        createdAt: toMs(row.created_at),
        updatedAt: toMs(row.updated_at),
      },
    ];
  });
}

export function sharedWorkPreview(work: SharedWork): string {
  if (work.kind === 'image' && typeof work.payload.src === 'string') return work.payload.src;
  if (work.kind === 'story' && Array.isArray(work.payload.panels)) {
    for (const panel of work.payload.panels) {
      if (panel && typeof panel === 'object' && typeof (panel as { image?: unknown }).image === 'string') {
        return (panel as { image: string }).image;
      }
    }
  }
  return '';
}

export async function listCloudSharedWorks(
  supabase: SupabaseClient,
  options: { ownerId?: string; limit?: number } = {},
): Promise<SharedWork[]> {
  let query = supabase
    .from('shared_works')
    .select(
      'id, owner_id, source_project_id, kind, title, summary, payload, created_at, updated_at',
    )
    .order('updated_at', { ascending: false })
    .limit(Math.max(1, Math.min(options.limit ?? 80, 120)));
  if (options.ownerId) query = query.eq('owner_id', options.ownerId);

  const { data, error } = await query;
  if (error) throw mapCloudSocialError(error);
  const rows = (data ?? []) as CloudSharedWorkRow[];
  if (rows.length === 0) return [];
  const profiles = await profilesById(supabase, [...new Set(rows.map((row) => row.owner_id))]);
  return bindSharedWorks(rows, profiles);
}

export async function listCloudSharedWorksByIds(
  supabase: SupabaseClient,
  ids: string[],
): Promise<SharedWork[]> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (unique.length === 0) return [];
  const { data, error } = await supabase
    .from('shared_works')
    .select(
      'id, owner_id, source_project_id, kind, title, summary, payload, created_at, updated_at',
    )
    .in('id', unique);
  if (error) throw mapCloudSocialError(error);
  const rows = (data ?? []) as CloudSharedWorkRow[];
  if (rows.length === 0) return [];
  const profiles = await profilesById(supabase, [...new Set(rows.map((row) => row.owner_id))]);
  return bindSharedWorks(rows, profiles);
}

export async function shareCloudWork(
  supabase: SupabaseClient,
  input: SharedWorkInput,
): Promise<string> {
  const payload = JSON.stringify(input.payload ?? {});
  if (payload.length > MAX_SHARED_PAYLOAD) {
    throw new Error('作品内容过大，暂不支持直接分享；请缩小作品后重试');
  }
  const { data, error } = await supabase
    .from('shared_works')
    .upsert(
      {
        owner_id: input.ownerId,
        source_project_id: input.sourceProjectId,
        kind: input.kind,
        title: input.title.trim().slice(0, 160) || '未命名作品',
        summary: input.summary.trim().slice(0, 500) || null,
        payload: input.payload ?? {},
      },
      { onConflict: 'owner_id,source_project_id' },
    )
    .select('id')
    .single();
  if (error) throw mapCloudSocialError(error);
  return (data as { id: string }).id;
}

export async function removeCloudSharedWork(
  supabase: SupabaseClient,
  ownerId: string,
  sourceProjectId: string,
): Promise<void> {
  const { error } = await supabase
    .from('shared_works')
    .delete()
    .eq('owner_id', ownerId)
    .eq('source_project_id', sourceProjectId);
  if (error) throw mapCloudSocialError(error);
}

export async function lookupCloudProfileByUid(
  supabase: SupabaseClient,
  uid: string,
): Promise<CloudProfileRow | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, uid, handle, display_name, bio, avatar_url')
    .eq('uid', uid.trim().toUpperCase())
    .maybeSingle();
  if (error) throw mapCloudSocialError(error);
  return (data as CloudProfileRow | null) ?? null;
}

export async function listSharedWorksByUid(
  supabase: SupabaseClient,
  uid: string,
): Promise<{ profile: CloudProfileRow; works: SharedWork[] } | null> {
  const profile = await lookupCloudProfileByUid(supabase, uid);
  if (!profile) return null;
  return {
    profile,
    works: await listCloudSharedWorks(supabase, { ownerId: profile.id }),
  };
}

/**
 * Copy a shared snapshot into the local library. Media embedded as data URLs is
 * re-materialised as a local asset where the project type expects an asset id.
 */
export async function addSharedWorkToLibrary(owner: string, work: SharedWork): Promise<Project> {
  const existing = (await listProjects(owner)).find((project) => project.shared?.workId === work.id);
  if (existing) return existing;

  const payload = JSON.parse(JSON.stringify(work.payload ?? {})) as Record<string, unknown>;
  const projectId = opaqueId(work.kind);

  if (
    work.kind === 'image' &&
    typeof payload.src === 'string' &&
    payload.src.startsWith('data:image/')
  ) {
    const asset = await saveAssetFromDataUrl({
      owner,
      projectId,
      kind: 'image',
      title: work.title,
      dataUrl: payload.src,
      prompt: typeof payload.prompt === 'string' ? payload.prompt : undefined,
      source: `共享自 @${work.ownerHandle}`,
    });
    payload.assetId = asset.id;
  }

  return saveProject({
    id: projectId,
    owner,
    kind: work.kind,
    title: work.title,
    summary: work.summary,
    payload,
    shared: {
      workId: work.id,
      ownerUid: work.ownerUid,
      ownerHandle: work.ownerHandle,
      sharedAt: work.updatedAt,
    },
  });
}
