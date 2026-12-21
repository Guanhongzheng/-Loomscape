'use client';

import { STORES, byIndex, get, putMany, remove } from './db';
import { opaqueId } from './id';

export type AssetKind = 'image' | 'audio' | 'video' | 'file';

export type Asset = {
  id: string;
  owner: string;
  projectId?: string;
  kind: AssetKind;
  mime: string;
  title: string;
  size: number;
  width?: number;
  height?: number;
  durationMs?: number;
  /** Prompt / source label for provenance when the producer can supply one. */
  prompt?: string;
  source?: string;
  createdAt: number;
};

export type AssetBlobRecord = {
  id: string;
  blob: Blob;
};

type SaveAssetBase = {
  owner: string;
  title: string;
  kind?: AssetKind;
  projectId?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  prompt?: string;
  source?: string;
};

/** Large media lives in its own Blob store; list views only read metadata. */
export async function saveAssetBlob(
  input: SaveAssetBase & { blob: Blob; mime?: string },
): Promise<Asset> {
  const id = opaqueId('asset');
  const asset: Asset = {
    id,
    owner: input.owner,
    projectId: input.projectId,
    kind: input.kind ?? kindOfMime(input.mime ?? input.blob.type),
    mime: input.mime || input.blob.type || 'application/octet-stream',
    title: input.title.trim().slice(0, 120) || '未命名素材',
    size: input.blob.size,
    width: input.width,
    height: input.height,
    durationMs: input.durationMs,
    prompt: input.prompt,
    source: input.source,
    createdAt: Date.now(),
  };
  await putMany([
    { store: STORES.assets, value: asset },
    { store: STORES.assetBlobs, value: { id, blob: input.blob } satisfies AssetBlobRecord },
  ]);
  return asset;
}

export async function saveAssetFromDataUrl(
  input: SaveAssetBase & { dataUrl: string },
): Promise<Asset> {
  const { blob, mime } = dataUrlToBlob(input.dataUrl);
  return saveAssetBlob({ ...input, blob, mime });
}

export async function getAsset(id: string): Promise<Asset | null> {
  try {
    return (await get<Asset>(STORES.assets, id)) ?? null;
  } catch {
    return null;
  }
}

export async function getAssetBlob(id: string): Promise<Blob | null> {
  try {
    const row = await get<AssetBlobRecord>(STORES.assetBlobs, id);
    return row?.blob ?? null;
  } catch {
    return null;
  }
}

export async function listAssets(owner: string): Promise<Asset[]> {
  try {
    const rows = await byIndex<Asset>(STORES.assets, 'owner', owner);
    return rows.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function listAssetsForProject(projectId: string): Promise<Asset[]> {
  try {
    const rows = await byIndex<Asset>(STORES.assets, 'projectId', projectId);
    return rows.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function deleteAsset(id: string): Promise<void> {
  await Promise.all([
    remove(STORES.assets, id).catch(() => undefined),
    remove(STORES.assetBlobs, id).catch(() => undefined),
  ]);
}

export async function deleteAssetsForProject(projectId: string): Promise<void> {
  const rows = await listAssetsForProject(projectId);
  await Promise.all(rows.map((row) => deleteAsset(row.id)));
}

export function dataUrlToBlob(dataUrl: string): { blob: Blob; mime: string } {
  const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(dataUrl);
  if (!match) throw new Error('无法解析图片数据');
  const mime = match[1] || 'application/octet-stream';
  const binary = match[2] ? atob(match[3]) : decodeURIComponent(match[3]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return { blob: new Blob([bytes], { type: mime }), mime };
}

function kindOfMime(mime: string): AssetKind {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  return 'file';
}
