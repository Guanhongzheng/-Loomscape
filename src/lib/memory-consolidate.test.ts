import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetConnection } from '@/lib/db';
import { saveChat, deleteChat } from '@/lib/chats';
import { saveProject, deleteProject } from '@/lib/projects';
import { consolidateMemory } from '@/lib/memory-consolidate';
import {
  remember,
  setMemoryPinned,
  setMemoryPrefs,
  listMemories,
  type MemoryRecord,
} from '@/lib/memory';

async function resetDb(): Promise<void> {
  resetConnection();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('loomscape');
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
  await setMemoryPrefs({ enabled: true, depth: 'mid' });
}

const cardFor = (rows: MemoryRecord[], origin: string) =>
  rows.find((row) => row.source?.card && row.source.origin === origin);

describe('consolidateMemory', () => {
  beforeEach(resetDb);

  it('creates project, chat and profile cards and reuses them on the next run', async () => {
    const project = await saveProject({
      owner: 'usr_1',
      kind: 'text',
      title: '旧书店品牌手册',
      summary: '克制的开业预告，先写雨，再写门铃。',
      payload: {},
    });
    await saveChat({
      id: 'chat-1',
      owner: 'usr_1',
      title: '旧书店语气讨论',
      turns: [
        { id: 't1', role: 'user', text: '旧书店的语气怎么定？', at: 1 },
        { id: 't2', role: 'assistant', text: '先写雨，再写门铃，最后写灯。', at: 2 },
      ],
    });
    const pinned = await remember({
      owner: 'usr_1',
      kind: 'text',
      text: '我喜欢克制的短句，不喜欢夸张的广告语。',
    });
    expect(pinned).not.toBeNull();
    await setMemoryPinned(pinned!.id, true);

    const first = await consolidateMemory('usr_1');
    expect(first.projects.created).toBe(1);
    expect(first.chats.created).toBe(1);
    expect(first.profile.created).toBe(1);

    const rows = await listMemories('usr_1');
    expect(cardFor(rows, 'project')?.text).toContain('旧书店品牌手册');
    expect(cardFor(rows, 'chat')?.text).toContain('旧书店语气讨论');
    expect(cardFor(rows, 'profile')?.text).toContain('克制');
    expect(cardFor(rows, 'profile')?.pinned).toBe(true);

    const second = await consolidateMemory('usr_1');
    expect(second.projects.unchanged).toBe(1);
    expect(second.chats.unchanged).toBe(1);
    expect(second.profile.unchanged).toBe(1);

    await deleteProject(project.id);
    expect(cardFor(await listMemories('usr_1'), 'project')).toBeUndefined();

    await deleteChat('chat-1');
    expect(cardFor(await listMemories('usr_1'), 'chat')).toBeUndefined();
  });
});
