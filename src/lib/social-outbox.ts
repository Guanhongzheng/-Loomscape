'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { STORES, byIndex, put, remove } from './db';
import { opaqueId } from './id';
import { sendCloudMessage } from './cloud-social';

export type SocialOutboxItem = {
  id: string;
  owner: string;
  conversationId: string;
  text: string;
  createdAt: number;
};

export async function enqueueSocialMessage(input: {
  owner: string;
  conversationId: string;
  text: string;
}): Promise<SocialOutboxItem> {
  const item: SocialOutboxItem = {
    id: opaqueId('outbox'),
    owner: input.owner,
    conversationId: input.conversationId,
    text: input.text,
    createdAt: Date.now(),
  };
  await put(STORES.outbox, item);
  return item;
}

export async function listSocialOutbox(owner: string): Promise<SocialOutboxItem[]> {
  try {
    const rows = await byIndex<SocialOutboxItem>(STORES.outbox, 'owner', owner);
    return rows.sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export async function removeSocialOutboxItem(id: string): Promise<void> {
  await remove(STORES.outbox, id).catch(() => undefined);
}

export function isOfflineError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const message = error instanceof Error ? error.message : String(error);
  return /failed to fetch|fetch failed|network|offline|load failed|timeout/i.test(message);
}

let flushing: Promise<{ sent: number; failed: number }> | null = null;

/**
 * Sends queued messages oldest-first. A network failure leaves the rest for the
 * next `online` event; a server rejection also leaves it for manual inspection
 * rather than silently dropping the user's words.
 */
export async function flushSocialOutbox(
  client: SupabaseClient,
  owner: string,
): Promise<{ sent: number; failed: number }> {
  if (flushing) return flushing;
  flushing = (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { sent: 0, failed: 0 };
    }
    const items = await listSocialOutbox(owner);
    let sent = 0;
    let failed = 0;
    for (const item of items) {
      try {
        await sendCloudMessage(client, item.conversationId, item.text);
        await removeSocialOutboxItem(item.id);
        sent += 1;
      } catch {
        failed += 1;
        break;
      }
    }
    return { sent, failed };
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}
