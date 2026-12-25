import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { STORES, put, resetConnection } from '@/lib/db';
import { saveAssetFromDataUrl, getAssetBlob, listAssets } from '@/lib/assets';
import { saveChat, listChats } from '@/lib/chats';
import { saveProject, listProjectSummaries } from '@/lib/projects';
import { buildBackup, inspectBackup, restoreBackup } from '@/lib/backup';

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

describe('local backup', () => {
  it('round-trips projects, chats and Blob assets', async () => {
    await saveProject({
      owner: 'usr_a',
      kind: 'text',
      title: '备份项目',
      summary: '可恢复',
      payload: { text: 'hello' },
    });
    await saveChat({
      id: 'chat_backup',
      owner: 'usr_a',
      turns: [{ id: 't1', role: 'user', text: '你好', at: 1 }],
    });
    const asset = await saveAssetFromDataUrl({
      owner: 'usr_a',
      title: '备份图片',
      dataUrl: PNG,
    });
    const backup = await buildBackup();

    // A record saved after the export must disappear in replace mode.
    await saveProject({
      owner: 'usr_a',
      kind: 'image',
      title: '只在新库',
      summary: '应当被替换掉',
      payload: {},
    });

    await restoreBackup(JSON.stringify(backup), 'replace');

    expect(await listProjectSummaries('usr_a')).toHaveLength(1);
    expect((await listProjectSummaries('usr_a'))[0].title).toBe('备份项目');
    expect((await listChats('usr_a'))[0].title).toBe('你好');
    expect((await listAssets('usr_a'))[0].title).toBe('备份图片');
    const restoredBlob = await getAssetBlob(asset.id);
    expect(restoredBlob?.size).toBe(asset.size);
    expect(restoredBlob?.type).toBe('image/png');
  });

  it('omits provider API keys from exports by default', async () => {
    await put(STORES.providers, {
      channel: 'text',
      baseUrl: 'https://api.example.com/v1',
      apiKey: 'sk-secret',
      model: 'demo',
    });
    const backup = await buildBackup();
    const rows = backup[STORES.providers] as Array<{ apiKey?: string }>;
    expect(rows[0]?.apiKey).toBe('');

    const explicit = await buildBackup({ includeSecrets: true });
    const explicitRows = explicit[STORES.providers] as Array<{ apiKey?: string }>;
    expect(explicitRows[0]?.apiKey).toBe('sk-secret');
  });

  it('rejects malformed JSON before clearing anything', async () => {    await saveProject({
      owner: 'usr_a',
      kind: 'text',
      title: '还在',
      summary: '不能被坏文件清掉',
      payload: {},
    });
    await expect(restoreBackup('{bad json', 'replace')).rejects.toThrow(/JSON/);
    expect(await listProjectSummaries('usr_a')).toHaveLength(1);
  });

  it('summarizes a backup without writing to local stores', async () => {
    await saveProject({
      owner: 'usr_a',
      kind: 'text',
      title: '预览用作品',
      summary: '只是预览',
      payload: {},
    });
    await saveChat({
      id: 'chat_preview',
      owner: 'usr_a',
      turns: [{ id: 't1', role: 'user', text: '预览对话', at: 1 }],
    });
    await saveAssetFromDataUrl({ owner: 'usr_a', title: '预览图片', dataUrl: PNG });
    const backup = await buildBackup();
    const summary = inspectBackup(JSON.stringify(backup));
    expect(summary).toMatchObject({
      projects: 1,
      chats: 1,
      assets: 1,
      schemaVersion: 5,
    });
    expect(summary.exportedAt).toBeTruthy();
    expect(summary.account).toBeGreaterThanOrEqual(0);
    await expect(() => inspectBackup('{oops')).toThrow(/JSON/);
  });
});
