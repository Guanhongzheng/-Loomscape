'use client';

import { listChats, loadChat } from './chats';
import { listProjectSummaries } from './projects';
import {
  backfillDocumentCards,
  forgetCardsForSource,
  listMemories,
  summarizeText,
  upsertMemoryCards,
  type CardBackfillResult,
  type CardSyncResult,
  type MemoryCardSpec,
} from './memory';

const PROJECT_KIND_LABEL: Record<string, string> = {
  text: '文本',
  image: '图像',
  video: '影像',
  voice: '声音',
  story: '故事',
};

export type MemoryConsolidationResult = {
  documents: CardBackfillResult;
  projects: CardSyncResult;
  chats: CardSyncResult;
  profile: CardSyncResult;
  profileCleared: boolean;
};

/**
 * Manual memory consolidation: fills missing document cards, creates or
 * updates project and chat cards, and rebuilds a long-term profile card from
 * pinned memories. Deterministic and local; no model is required.
 */
export async function consolidateMemory(owner: string): Promise<MemoryConsolidationResult> {
  const documents = await backfillDocumentCards(owner);

  const projects = await listProjectSummaries(owner);
  const projectSpecs: MemoryCardSpec[] = projects.map((project) => ({
    sourceId: `project:${project.id}`,
    title: project.title,
    text: `${project.title}\n类型：${PROJECT_KIND_LABEL[project.kind] ?? project.kind}\n${
      project.summary || '还没有摘要。'
    }`,
    tags: ['rag', 'card', 'project', project.kind],
    origin: 'project',
    createdAt: project.updatedAt,
  }));
  const projectResult = await upsertMemoryCards(owner, projectSpecs);

  const chats = await listChats(owner);
  const chatSpecs: MemoryCardSpec[] = [];
  for (const chat of chats) {
    const session = await loadChat(chat.id);
    if (!session || !session.turns.length) continue;
    const transcript = session.turns
      .slice(-12)
      .map((turn) => `${turn.role === 'user' ? '用户' : '助手'}：${turn.text}`)
      .join('\n');
    const summary = summarizeText(transcript, 360);
    if (!summary) continue;
    chatSpecs.push({
      sourceId: `chat:${chat.id}`,
      title: session.title,
      text: `${session.title}\n${summary}`,
      tags: ['rag', 'card', 'chat'],
      origin: 'chat',
      createdAt: session.updatedAt,
    });
  }
  const chatResult = await upsertMemoryCards(owner, chatSpecs);

  const pinned = (await listMemories(owner)).filter(
    (row) => row.pinned && row.source?.origin !== 'profile',
  );
  let profile: CardSyncResult = { created: 0, updated: 0, unchanged: 0, failed: 0 };
  let profileCleared = false;
  if (pinned.length) {
    const summary = summarizeText(pinned.map((row) => row.text).join('\n'), 420);
    profile = await upsertMemoryCards(owner, [
      {
        sourceId: `profile:${owner}`,
        title: '长期画像',
        text: `长期画像\n${summary}`,
        tags: ['rag', 'card', 'profile'],
        origin: 'profile',
        createdAt: Date.now(),
        pinned: true,
      },
    ]);
  } else {
    profileCleared = (await forgetCardsForSource(owner, `profile:${owner}`)) > 0;
  }

  return { documents, projects: projectResult, chats: chatResult, profile, profileCleared };
}
