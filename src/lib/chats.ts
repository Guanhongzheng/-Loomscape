'use client';

import { STORES, all, byIndex, get, putMany, remove } from './db';
import { opaqueId } from './id';
import { forgetCardsForSource, type RecallHit } from './memory';

/** Same set the workbench renders; kept here so stored and live turns agree. */
export type ChatMode = 'cloud' | 'local' | 'retrieval' | 'calc';

export type ChatTurn = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: number;
  mode?: ChatMode;
  /** Retrieval hits behind an answer, so a restored transcript still cites. */
  sources?: RecallHit[];
};

export type ChatSession = {
  id: string;
  owner: string;
  title: string;
  turns: ChatTurn[];
  createdAt: number;
  updatedAt: number;
};

export type ChatSummary = {
  id: string;
  title: string;
  updatedAt: number;
  turns: number;
};

export type ChatSummaryRecord = ChatSummary & {
  owner: string;
  /** Total turns, including user-only sessions; `turns` remains the AI answer count. */
  totalTurns: number;
};

/**
 * A transcript is rewritten whole on every save (it is a few hundred KB at
 * most), and only the tail is kept: an unbounded session would eventually make
 * every save slower and every restore heavier than the conversation is worth.
 */
const MAX_TURNS = 60;

export function newChatId(): string {
  return opaqueId('chat');
}

/** First thing the person said, flattened to one line. */
export function deriveTitle(turns: ChatTurn[]): string {
  const first = turns.find((turn) => turn.role === 'user' && turn.text.trim());
  if (!first) return '新会话';
  const flat = first.text.replace(/\s+/g, ' ').trim();
  return flat.length > 22 ? `${flat.slice(0, 22)}…` : flat;
}

export function chatSummaryOf(session: ChatSession): ChatSummaryRecord {
  return {
    id: session.id,
    owner: session.owner,
    title: session.title,
    updatedAt: session.updatedAt,
    turns: session.turns.filter((turn) => turn.role === 'assistant').length,
    totalTurns: session.turns.length,
  };
}

export async function listChats(owner: string): Promise<ChatSummary[]> {
  try {
    const rows = await byIndex<ChatSummaryRecord>(STORES.chatSummaries, 'owner', owner);
    if (rows.length > 0) {
      return rows
        .filter((row) => (row.totalTurns ?? row.turns) > 0)
        .map(({ id, title, updatedAt, turns }) => ({ id, title, updatedAt, turns }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
    }
  } catch {
    // fall through to the legacy read
  }
  try {
    const rows = await all<ChatSession>(STORES.chats);
    const mine = rows.filter((row) => row.owner === owner);
    if (mine.length > 0) {
      await putMany(
        mine.map((row) => ({ store: STORES.chatSummaries, value: chatSummaryOf(row) })),
      );
    }
    return mine
      .filter((row) => row.turns.length > 0)
      .map((row) => {
        const { id, title, updatedAt, turns } = chatSummaryOf(row);
        return { id, title, updatedAt, turns };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function loadChat(id: string): Promise<ChatSession | null> {
  try {
    return (await get<ChatSession>(STORES.chats, id)) ?? null;
  } catch {
    return null;
  }
}

/**
 * Upserts a transcript. Returns `null` for an empty one: creating a session
 * before the first message would fill the list with "新会话" rows that hold
 * nothing and can only be deleted.
 */
export async function saveChat(input: {
  id: string;
  owner: string;
  title?: string;
  turns: ChatTurn[];
}): Promise<ChatSession | null> {
  const turns = input.turns
    .filter((turn) => turn.text.trim().length > 0)
    .slice(-MAX_TURNS);
  if (turns.length === 0) return null;

  const previous = await loadChat(input.id);
  const now = Date.now();
  const session: ChatSession = {
    id: input.id,
    owner: input.owner,
    title: input.title?.trim() || deriveTitle(turns),
    turns,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };
  await putMany([
    { store: STORES.chats, value: session },
    { store: STORES.chatSummaries, value: chatSummaryOf(session) },
  ]);
  return session;
}

export async function deleteChat(id: string): Promise<void> {
  const session = await loadChat(id);
  await Promise.all([
    remove(STORES.chats, id).catch(() => undefined),
    remove(STORES.chatSummaries, id).catch(() => undefined),
  ]);
  if (session) {
    await forgetCardsForSource(session.owner, `chat:${id}`).catch(() => undefined);
  }
}
