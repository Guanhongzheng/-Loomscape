'use client';

import { STORES, all, clear, putMany, type StoreName } from './db';
import { rebuildLocalIndexes } from './data-maintenance';
import { dataUrlToBlob, type AssetBlobRecord } from './assets';

export const BACKUP_FORMAT = 'loomscape-backup';
export const BACKUP_VERSION = 1;
export type BackupMode = 'merge' | 'replace';

type BackupBlobRow = {
  id: string;
  type: string;
  dataUrl: string;
};

export type BackupFile = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  schemaVersion: number;
  exportedAt: string;
  appVersion?: string;
  [store: string]: unknown;
};

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

/**
 * JSON serialization turns Blobs into `{}`. Asset blobs are therefore encoded
 * as base64 data URLs on the way out and decoded back before writing, while
 * every other store stays plain JSON.
 */
export async function buildBackup(options: { includeSecrets?: boolean } = {}): Promise<BackupFile> {
  const backup: BackupFile = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: 5,
    exportedAt: new Date().toISOString(),
    appVersion: process.env.NEXT_PUBLIC_APP_VERSION,
  };

  for (const store of Object.values(STORES)) {
    if (store === STORES.assetBlobs) {
      const rows = await all<AssetBlobRecord>(store).catch(() => []);
      backup[store] = await Promise.all(
        rows.map(async (row): Promise<BackupBlobRow> => ({
          id: row.id,
          type: row.blob.type,
          dataUrl: await blobToDataUrl(row.blob),
        })),
      );
    } else if (store === STORES.providers && !options.includeSecrets) {
      const rows = await all<Record<string, unknown>>(store).catch(() => []);
      backup[store] = rows.map((row) => ({ ...row, apiKey: '' }));
    } else {
      backup[store] = await all(store).catch(() => []);
    }
  }
  return backup;
}

export type BackupSummary = {
  exportedAt: string;
  schemaVersion: number;
  appVersion?: string;
  projects: number;
  chats: number;
  assets: number;
  memories: number;
  providers: number;
  versions: number;
  account: number;
};

/** Parse and summarize a backup without touching any local store. */
export function inspectBackup(text: string): BackupSummary {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('备份文件不是有效的 JSON');
  }
  const backup = decodeBackup(raw);
  const count = (store: StoreName) =>
    Array.isArray(backup[store]) ? (backup[store] as unknown[]).length : 0;
  return {
    exportedAt: backup.exportedAt,
    schemaVersion: backup.schemaVersion,
    appVersion: backup.appVersion,
    projects: count(STORES.projects),
    chats: count(STORES.chats),
    assets: count(STORES.assets),
    memories: count(STORES.memories),
    providers: count(STORES.providers),
    versions: count(STORES.projectVersions),
    account: count(STORES.users),
  };
}

export async function downloadBackup(): Promise<void> {
  const backup = await buildBackup();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `loomscape-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function decodeBackup(raw: unknown): BackupFile {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('备份文件格式不正确');
  }
  const data = raw as Record<string, unknown>;
  const knownStores = new Set<string>(Object.values(STORES));
  const hasKnownStore = Object.keys(data).some((key) => knownStores.has(key));
  if (!hasKnownStore) throw new Error('备份里没有可恢复的数据');

  for (const key of Object.keys(data)) {
    if (!knownStores.has(key)) continue;
    if (!Array.isArray(data[key])) throw new Error(`备份中的 ${key} 不是数组`);
  }

  return {
    ...(data as Omit<BackupFile, 'format' | 'version' | 'schemaVersion' | 'exportedAt'>),
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: typeof data.schemaVersion === 'number' ? data.schemaVersion : 4,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : new Date().toISOString(),
  };
}

/**
 * Parses and writes a backup. Validation and Blob decoding happen before the
 * destination stores are cleared, so a malformed file cannot wipe local data.
 */
export async function restoreBackup(
  text: string,
  mode: BackupMode,
): Promise<Record<StoreName, number>> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('备份文件不是有效的 JSON');
  }
  const backup = decodeBackup(raw);
  const entries = new Map<StoreName, unknown[]>();

  for (const store of Object.values(STORES)) {
    const rows = backup[store];
    if (!Array.isArray(rows)) continue;
    if (store === STORES.assetBlobs) {
      const decoded: AssetBlobRecord[] = [];
      for (const row of rows) {
        if (!row || typeof row !== 'object') throw new Error('备份中的素材记录无效');
        const item = row as Partial<BackupBlobRow>;
        if (!item.id || typeof item.dataUrl !== 'string') {
          throw new Error('备份中的素材缺少内容');
        }
        const { blob } = dataUrlToBlob(item.dataUrl);
        decoded.push({ id: item.id, blob });
      }
      entries.set(store, decoded);
    } else {
      entries.set(store, rows);
    }
  }

  if (mode === 'replace') {
    await Promise.all(Object.values(STORES).map((store) => clear(store).catch(() => undefined)));
  }
  for (const [store, rows] of entries) {
    await putMany(rows.map((value) => ({ store, value })));
  }

  await rebuildLocalIndexes();
  return Object.fromEntries(
    Object.values(STORES).map((store) => [store, entries.get(store)?.length ?? 0]),
  ) as Record<StoreName, number>;
}
