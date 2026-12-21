import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetConnection } from '@/lib/db';
import {
  enqueueSocialMessage,
  isOfflineError,
  listSocialOutbox,
  removeSocialOutboxItem,
} from '@/lib/social-outbox';

beforeEach(async () => {
  resetConnection();
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('loomscape');
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
});

describe('social outbox', () => {
  it('queues messages per owner and removes sent rows', async () => {
    const first = await enqueueSocialMessage({
      owner: 'usr_a',
      conversationId: 'conv_1',
      text: '第一条',
    });
    await new Promise((resolve) => setTimeout(resolve, 2));
    const second = await enqueueSocialMessage({
      owner: 'usr_a',
      conversationId: 'conv_1',
      text: '第二条',
    });
    await enqueueSocialMessage({ owner: 'usr_b', conversationId: 'conv_2', text: '别人的' });

    expect((await listSocialOutbox('usr_a')).map((row) => row.id)).toEqual([first.id, second.id]);
    await removeSocialOutboxItem(first.id);
    expect((await listSocialOutbox('usr_a')).map((row) => row.text)).toEqual(['第二条']);
  });

  it('recognises common offline failures', () => {
    expect(isOfflineError(new Error('Failed to fetch'))).toBe(true);
    expect(isOfflineError(new Error('permission denied'))).toBe(false);
  });
});
