'use client';

import { STORES, all, getPref, putMany, setPref } from './db';
import { projectSummaryOf, type Project } from './projects';
import { chatSummaryOf, type ChatSession } from './chats';

const INDEX_FLAG = 'local-index-v5';

/**
 * One-time v5 backfill. Existing browsers already have projects and chats but
 * no summaries, and reading their payloads on every list is exactly the cost
 * the summary stores were added to remove.
 */
export async function ensureLocalIndexes(): Promise<void> {
  try {
    if (await getPref(INDEX_FLAG, false)) return;
  } catch {
    return;
  }
  await rebuildLocalIndexes();
}

export async function rebuildLocalIndexes(): Promise<void> {
  const [projects, chats] = await Promise.all([
    all<Project>(STORES.projects).catch(() => []),
    all<ChatSession>(STORES.chats).catch(() => []),
  ]);
  const entries: Array<{ store: typeof STORES.projectSummaries | typeof STORES.chatSummaries; value: unknown }> = [];
  for (const project of projects) {
    entries.push({ store: STORES.projectSummaries, value: projectSummaryOf(project) });
  }
  for (const chat of chats) {
    if (chat.turns.length > 0) {
      entries.push({ store: STORES.chatSummaries, value: chatSummaryOf(chat) });
    }
  }
  await putMany(entries);
  await setPref(INDEX_FLAG, true);
}

export function resetLocalIndexFlag(): void {
  void setPref(INDEX_FLAG, false).catch(() => undefined);
}
