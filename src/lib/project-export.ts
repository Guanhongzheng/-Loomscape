'use client';

import { getAssetBlob, listAssetsForProject, type Asset } from './assets';
import {
  getProject,
  listProjectVersions,
  type Project,
  type ProjectVersion,
} from './projects';
import { blobToDataUrl } from './backup';

export type ProjectPack = {
  format: 'loomscape-project';
  version: 1;
  exportedAt: string;
  project: Project;
  assets: Array<Asset & { dataUrl: string | null }>;
  versions: ProjectVersion[];
};

/** Self-contained project handoff: metadata, version history and media data. */
export async function buildProjectPack(id: string): Promise<ProjectPack> {
  const project = await getProject(id);
  if (!project) throw new Error('作品不存在或已经删除');
  const [assets, versions] = await Promise.all([
    listAssetsForProject(id),
    listProjectVersions(id),
  ]);
  const withMedia = await Promise.all(
    assets.map(async (asset) => {
      const blob = await getAssetBlob(asset.id);
      return {
        ...asset,
        dataUrl: blob ? await blobToDataUrl(blob) : null,
      };
    }),
  );
  return {
    format: 'loomscape-project',
    version: 1,
    exportedAt: new Date().toISOString(),
    project,
    assets: withMedia,
    versions,
  };
}

export async function downloadProjectPack(id: string): Promise<void> {
  const pack = await buildProjectPack(id);
  const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `loomscape-project-${pack.project.id}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
