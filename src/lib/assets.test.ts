import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetConnection } from '@/lib/db';
import {
  dataUrlToBlob,
  deleteAsset,
  getAsset,
  getAssetBlob,
  listAssets,
  listAssetsForProject,
  saveAssetFromDataUrl,
} from '@/lib/assets';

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

describe('asset store', () => {
  it('stores metadata separately from the Blob', async () => {
    const saved = await saveAssetFromDataUrl({
      owner: 'usr_a',
      projectId: 'img_1',
      title: '夜色',
      dataUrl: PNG,
    });

    expect(saved.kind).toBe('image');
    expect(saved.mime).toBe('image/png');
    expect(saved.size).toBeGreaterThan(0);
    expect(saved.projectId).toBe('img_1');
    expect(await getAsset(saved.id)).toMatchObject({ id: saved.id, kind: 'image', title: '夜色' });

    const blob = await getAssetBlob(saved.id);
    expect(blob?.type).toBe('image/png');
    expect(blob?.size).toBe(saved.size);
  });

  it('lists by owner/project and removes both halves', async () => {
    const one = await saveAssetFromDataUrl({
      owner: 'usr_a',
      projectId: 'img_1',
      title: '一',
      dataUrl: PNG,
    });
    const two = await saveAssetFromDataUrl({
      owner: 'usr_a',
      title: '二',
      dataUrl: PNG,
    });
    await saveAssetFromDataUrl({ owner: 'usr_b', title: '别人的', dataUrl: PNG });

    expect((await listAssets('usr_a')).map((row) => row.id).sort()).toEqual(
      [one.id, two.id].sort(),
    );
    expect((await listAssetsForProject('img_1')).map((row) => row.id)).toEqual([one.id]);

    await deleteAsset(one.id);
    expect(await getAsset(one.id)).toBeNull();
    expect(await getAssetBlob(one.id)).toBeNull();
  });

  it('decodes data URLs with the right MIME type', () => {
    const { blob, mime } = dataUrlToBlob('data:text/plain;base64,aGVsbG8=');
    expect(mime).toBe('text/plain');
    expect(blob.type).toBe('text/plain');
    expect(blob.size).toBe(5);
  });
});
