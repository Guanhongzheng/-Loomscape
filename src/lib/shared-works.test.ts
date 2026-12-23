import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetConnection } from '@/lib/db';
import {
  addSharedWorkToLibrary,
  sharedWorkPreview,
  type SharedWork,
} from '@/lib/shared-works';
import { listAssetsForProject } from '@/lib/assets';
import { listProjectSummaries } from '@/lib/projects';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z2H8AAAAASUVORK5CYII=';

function work(patch: Partial<SharedWork> = {}): SharedWork {
  return {
    id: 'work-1',
    ownerId: 'other-user',
    ownerUid: 'OTHER123',
    ownerHandle: '阿织',
    sourceProjectId: 'source-1',
    kind: 'text',
    title: '夜书店',
    summary: '一段开场',
    payload: { text: '城市夜晚的开场' },
    createdAt: 10,
    updatedAt: 20,
    ...patch,
  };
}

beforeEach(async () => {
  resetConnection();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('loomscape');
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
});

describe('shared work import', () => {
  it('copies a shared text work into the local library and marks it shared', async () => {
    const project = await addSharedWorkToLibrary('me', work());
    expect(project.shared).toMatchObject({
      workId: 'work-1',
      ownerUid: 'OTHER123',
      ownerHandle: '阿织',
    });
    const summaries = await listProjectSummaries('me');
    expect(summaries).toHaveLength(1);
    expect(summaries[0].shared?.workId).toBe('work-1');
  });

  it('does not duplicate an already imported work', async () => {
    const first = await addSharedWorkToLibrary('me', work());
    const second = await addSharedWorkToLibrary('me', work());
    expect(second.id).toBe(first.id);
    expect(await listProjectSummaries('me')).toHaveLength(1);
  });

  it('finds an image preview for image works and story panels', () => {
    expect(sharedWorkPreview(work({ kind: 'image', payload: { src: PNG } }))).toBe(PNG);
    expect(
      sharedWorkPreview(
        work({
          kind: 'story',
          payload: { panels: [{ image: null }, { image: PNG }] },
        }),
      ),
    ).toBe(PNG);
    expect(sharedWorkPreview(work())).toBe('');
  });

  it('materialises an embedded image as a local asset', async () => {
    const project = await addSharedWorkToLibrary(
      'me',
      work({
        kind: 'image',
        payload: { src: PNG, aspect: '1:1', prompt: '一束夜光' },
      }),
    );
    expect(project.payload.assetId).toBeTruthy();
    const assets = await listAssetsForProject(project.id);
    expect(assets).toHaveLength(1);
    expect(assets[0].kind).toBe('image');
  });
});
