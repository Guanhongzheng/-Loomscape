import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetConnection } from '@/lib/db';
import {
  deleteProject,
  getProject,
  listProjectSummaries,
  listProjectVersions,
  restoreProjectVersion,
  saveProject,
} from '@/lib/projects';

beforeEach(async () => {
  resetConnection();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('loomscape');
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
});

describe('project summaries and versions', () => {
  it('keeps the summary lightweight and snapshots the previous save', async () => {
    const first = await saveProject({
      owner: 'usr_a',
      kind: 'text',
      title: '一',
      summary: '第一版',
      payload: { text: 'one' },
    });
    const second = await saveProject({
      id: first.id,
      owner: 'usr_a',
      kind: 'text',
      title: '二',
      summary: '第二版',
      payload: { text: 'two' },
    });

    expect(second.createdAt).toBe(first.createdAt);
    expect(await listProjectSummaries('usr_a')).toEqual([
      expect.objectContaining({ id: first.id, title: '二', summary: '第二版' }),
    ]);

    const versions = await listProjectVersions(first.id);
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ title: '一', payload: { text: 'one' } });

    const restored = await restoreProjectVersion(versions[0].id);
    expect(restored).toMatchObject({ title: '一', payload: { text: 'one' } });
    expect(await listProjectVersions(first.id)).toHaveLength(2);

    await deleteProject(first.id);
    expect(await getProject(first.id)).toBeNull();
    expect(await listProjectSummaries('usr_a')).toEqual([]);
    expect(await listProjectVersions(first.id)).toEqual([]);
  });
});
