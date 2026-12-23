'use client';

import { STORES, all, byIndex, get, putMany, remove, type StoreName } from './db';
import { deleteAssetsForProject } from './assets';
import { opaqueId } from './id';
import { forgetCardsForSource } from './memory';

export type ProjectKind = 'text' | 'image' | 'video' | 'voice' | 'story';

export type ProjectShare = {
  workId: string;
  ownerUid: string;
  ownerHandle: string;
  sharedAt: number;
};

export type Project = {
  id: string;
  owner: string;
  kind: ProjectKind;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  /** Set when this record was imported from the cloud shared space. */
  shared?: ProjectShare;
};

/** The fields list screens need; media stays behind an asset id. */
export type ProjectSummary = {
  id: string;
  owner: string;
  kind: ProjectKind;
  title: string;
  summary: string;
  createdAt: number;
  updatedAt: number;
  shared?: ProjectShare;
};

export type ProjectVersion = {
  id: string;
  projectId: string;
  owner: string;
  kind: ProjectKind;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  savedAt: number;
};

export function projectSummaryOf(project: Project): ProjectSummary {
  return {
    id: project.id,
    owner: project.owner,
    kind: project.kind,
    title: project.title,
    summary: project.summary,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    shared: project.shared,
  };
}

export async function saveProject(input: {
  owner: string;
  kind: ProjectKind;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  shared?: ProjectShare;
  id?: string;
}): Promise<Project> {
  const now = Date.now();
  const id = input.id ?? opaqueId(input.kind);
  const previous = input.id ? await get<Project>(STORES.projects, input.id) : undefined;
  const record: Project = {
    id,
    owner: input.owner,
    kind: input.kind,
    title: input.title.slice(0, 120) || '未命名',
    summary: input.summary.slice(0, 240),
    payload: input.payload,
    shared: input.shared ?? previous?.shared,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };

  const entries: Array<{ store: StoreName; value: unknown }> = [
    { store: STORES.projects, value: record },
    { store: STORES.projectSummaries, value: projectSummaryOf(record) },
  ];
  if (previous) {
    entries.push({
      store: STORES.projectVersions,
      value: {
        id: opaqueId('version'),
        projectId: previous.id,
        owner: previous.owner,
        kind: previous.kind,
        title: previous.title,
        summary: previous.summary,
        payload: previous.payload,
        createdAt: previous.createdAt,
        updatedAt: previous.updatedAt,
        savedAt: now,
      } satisfies ProjectVersion,
    });
  }
  await putMany(entries);
  return record;
}

export async function getProject(id: string): Promise<Project | null> {
  try {
    return (await get<Project>(STORES.projects, id)) ?? null;
  } catch {
    return null;
  }
}

export async function listProjects(owner: string, kind?: ProjectKind): Promise<Project[]> {
  try {
    const rows = await byIndex<Project>(STORES.projects, 'owner', owner);
    return rows
      .filter((row) => !kind || row.kind === kind)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

/**
 * Overview and timeline lists use this path. If the summary store predates the
 * v5 migration, fall back to one scan and seed it so the next visit is cheap.
 */
export async function listProjectSummaries(
  owner: string,
  kind?: ProjectKind,
): Promise<ProjectSummary[]> {
  try {
    const rows = await byIndex<ProjectSummary>(STORES.projectSummaries, 'owner', owner);
    if (rows.length > 0) {
      return rows.filter((row) => !kind || row.kind === kind).sort((a, b) => b.updatedAt - a.updatedAt);
    }
  } catch {
    // fall through to the legacy read
  }
  try {
    const rows = await all<Project>(STORES.projects);
    const mine = rows.filter((row) => row.owner === owner);
    if (mine.length > 0) {
      await putMany(
        mine.map((row) => ({ store: STORES.projectSummaries, value: projectSummaryOf(row) })),
      );
    }
    return mine
      .filter((row) => !kind || row.kind === kind)
      .map(projectSummaryOf)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

/**
 * Reads only the top N payloads after sorting the lightweight summary index.
 * Archive/cursor previews need the payload, but loading every project to show
 * six thumbnails was the original full-scan cost.
 */
export async function listRecentProjects(
  owner: string,
  kind?: ProjectKind,
  limit = 6,
): Promise<Project[]> {
  const summaries = await listProjectSummaries(owner, kind);
  const rows = await Promise.all(
    summaries.slice(0, Math.max(0, limit)).map(async (summary) => {
      try {
        return (await get<Project>(STORES.projects, summary.id)) ?? null;
      } catch {
        return null;
      }
    }),
  );
  return rows.filter((row): row is Project => Boolean(row));
}

export async function listProjectVersions(projectId: string): Promise<ProjectVersion[]> {
  try {
    const rows = await byIndex<ProjectVersion>(STORES.projectVersions, 'projectId', projectId);
    return rows.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export async function restoreProjectVersion(versionId: string): Promise<Project | null> {
  const version = await get<ProjectVersion>(STORES.projectVersions, versionId);
  if (!version) return null;
  return saveProject({
    id: version.projectId,
    owner: version.owner,
    kind: version.kind,
    title: version.title,
    summary: version.summary,
    payload: version.payload,
  });
}

export async function deleteProject(id: string): Promise<void> {
  const previous = await get<Project>(STORES.projects, id);
  const versions = await listProjectVersions(id);
  await Promise.all([
    remove(STORES.projects, id).catch(() => undefined),
    remove(STORES.projectSummaries, id).catch(() => undefined),
    deleteAssetsForProject(id),
    ...versions.map((row) => remove(STORES.projectVersions, row.id).catch(() => undefined)),
  ]);
  if (previous) {
    await forgetCardsForSource(previous.owner, `project:${id}`).catch(() => undefined);
  }
}

export async function deleteProjectVersion(id: string): Promise<void> {
  await remove(STORES.projectVersions, id);
}

export function relativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return '刚刚';
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`;
  return new Date(timestamp).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
}
