import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetConnection } from '@/lib/db';
import { saveAssetFromDataUrl } from '@/lib/assets';
import { saveProject } from '@/lib/projects';
import { buildProjectPack } from '@/lib/project-export';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

beforeEach(async () => {
  resetConnection();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('loomscape');
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
});

describe('project export pack', () => {
  it('bundles the latest project, versions and asset bytes', async () => {
    const project = await saveProject({
      owner: 'usr_a',
      kind: 'image',
      title: '图册',
      summary: '第一版',
      payload: { text: 'old' },
    });
    await saveAssetFromDataUrl({
      owner: 'usr_a',
      projectId: project.id,
      title: '夜色',
      dataUrl: PNG,
      prompt: '夜色',
      source: 'test-model',
    });
    await saveProject({
      id: project.id,
      owner: 'usr_a',
      kind: 'image',
      title: '图册',
      summary: '第二版',
      payload: { text: 'new' },
    });

    const pack = await buildProjectPack(project.id);
    expect(pack.format).toBe('loomscape-project');
    expect(pack.project.payload).toEqual({ text: 'new' });
    expect(pack.versions).toHaveLength(1);
    expect(pack.assets).toHaveLength(1);
    expect(pack.assets[0]).toMatchObject({ prompt: '夜色', source: 'test-model' });
    expect(pack.assets[0].dataUrl).toMatch(/^data:image\/png;base64,/);
  });
});
