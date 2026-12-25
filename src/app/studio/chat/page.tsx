'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { Panel, WorkbenchHeader } from '@/components/studio/workbench';
import { ShareToFriendDialog } from '@/components/studio/share-to-friend';
import { Button } from '@/components/ui/button';
import { Share2 } from 'lucide-react';
import { textOf } from '@/components/studio/chat-parts';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth';
import { authFetch } from '@/lib/auth-fetch';
import { useCursorHandoff } from '@/lib/cursor/handoff';
import { channelReady, needsVaultUnlock, useEndpoints } from '@/lib/endpoint-store';
import { looksVisionCapable } from '@/lib/providers';
import { compress } from '@/lib/image-utils';
import { findModel, useEngines, useModelRuntime } from '@/lib/engines';
import { streamLocal } from '@/lib/local-runtime';
import {
  MEMORY_DEPTH_POLICY,
  activeEmbedder,
  approximateTokens,
  contextBudgetFor,
  forgetDocument,
  listDocuments,
  readMemoryPrefs,
  remember,
  rememberDocument,
  retrieveWithReport,
  toRagSources,
  type DocumentSummary,
  type EmbedderInfo,
  type MemoryDepth,
  type RecallHit,
  type RetrievalResult,
} from '@/lib/memory';
import { composeRagContextByTokens, systemPrompt as buildSystem } from '@/lib/rag';
import {
  deleteChat,
  listChats,
  loadChat,
  newChatId,
  saveChat,
  type ChatSession,
  type ChatSummary,
  type ChatTurn,
} from '@/lib/chats';
import { KnowledgePanel } from './knowledge-panel';
import { Transcript } from './transcript';
import { calcTurns, exchange, localHistory } from './turns';
import { Composer } from './composer';
import { RetrievalDetails } from './retrieval-panel';
import { IndexStatus } from './index-status';
import {
  ChatSessionPanel,
  cloudTurns,
  retrievalAnswer,
  sourcesOf,
  type Turn,
} from './parts';

export default function ChatWorkbench() {
  const { user } = useAuth();
  const endpoints = useEndpoints((state) => state.endpoints);
  const health = useEndpoints((state) => state.health);
  const live = channelReady({ endpoints, health }, 'text');
  const visionEndpointReady = channelReady({ endpoints, health }, 'vision');
  const textVisionReady =
    Boolean(endpoints.text.visionModel?.trim()) || looksVisionCapable(endpoints.text.model);
  // A sealed key reads as empty while the vault is locked. `live` is false in
  // that case too, but the reason is different: the key is there, waiting for
  // the passphrase. Without this flag the page offered a retrieval-only answer
  // as if the endpoint had never been configured.
  const vaultLocked = needsVaultUnlock({ endpoints, health }, 'text');

  const prefs = useEngines((state) => state.prefs);
  const loadEngines = useEngines((state) => state.load);

  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<Array<{ name: string; url: string }>>([]);
  const [localTurns, setLocalTurns] = useState<Turn[]>([]);
  const [localBusy, setLocalBusy] = useState(false);
  const [ragOn, setRagOn] = useState(true);
  const [memoryDepth, setMemoryDepth] = useState<MemoryDepth>('mid');
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [embedder, setEmbedder] = useState<EmbedderInfo | null>(null);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [importing, setImporting] = useState(false);
  const [cloudSources, setCloudSources] = useState<Map<number, RecallHit[]>>(new Map());
  const [lastRecall, setLastRecall] = useState<RetrievalResult | null>(null);
  const [sessions, setSessions] = useState<ChatSummary[]>([]);
  // A fresh id from the first paint: a message sent before the history loads
  // still has somewhere to go, instead of being written under an empty id.
  const [activeId, setActiveId] = useState(() => newChatId());
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [shareOpen, setShareOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  // A title typed by the person survives later saves; an empty one means
  // "derive from the first question".
  const customTitle = useRef('');
  const turnsRef = useRef<Turn[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  // Retrieval is awaited before the transcript updates, so a fast double Enter
  // used to send the same question twice and the model answered its own echo.
  const sending = useRef(false);

  const owner = user?.id ?? 'local';
  const localMode = prefs.textMode === 'local';
  const localModel = findModel(prefs.textModelId);

  const { messages, sendMessage, stop, status, setMessages, error } = useChat({
    transport: new DefaultChatTransport({
      api: '/api/chat',
      fetch: authFetch,
    }),
    onError: (err) => toast(err.message, 'error'),
  });

  useEffect(() => {
    void loadEngines();
    void readMemoryPrefs().then((value) => {
      setRagOn(value.enabled);
      setMemoryDepth(value.depth);
    });
  }, [loadEngines]);

  useCursorHandoff('chat', (handoff) => {
    setInput(handoff.prompt);
    if (handoff.images?.length) setAttachments(handoff.images.slice(0, 4));
    toast('内容已带入对话', 'success');
  });

  // The embedder label used to be read once on mount, so a model that finished
  // loading a moment later left the rail claiming "哈希" while retrieval was
  // already running on-device vectors.
  const residents = useModelRuntime((state) => state.residents);
  useEffect(() => {
    void activeEmbedder().then(setEmbedder);
  }, [residents, prefs.embeddingMode, prefs.embeddingModelId]);

  const refreshDocs = () => {
    if (!user) return;
    listDocuments(user.id)
      .then(setDocs)
      .catch(() => setDocs([]));
  };

  useEffect(refreshDocs, [user]);

  const applySession = useCallback(
    (session: ChatSession) => {
      // A stored transcript can predate a shape change (or be half written when
      // the tab was closed). One malformed turn used to throw while rendering
      // messages, which unmounted the whole page and left a blank canvas, so the
      // restore path only lets well-formed turns through.
      const turns: ChatTurn[] = (Array.isArray(session.turns) ? session.turns : []).filter(
        (turn): turn is ChatTurn =>
          Boolean(turn) &&
          typeof turn.text === 'string' &&
          (turn.role === 'user' || turn.role === 'assistant'),
      );

      abortRef.current?.abort();
      stop();
      setLocalBusy(false);
      setActiveId(session.id);
      customTitle.current = session.title ?? '';
      setEditingTitle(false);
      remembered.current.clear();
      setCloudSources(sourcesOf(turns));
      setLastRecall(null);

      // Cloud transcripts have to go back through useChat: it is what holds
      // the history the next request sends. Local ones live in this component.
      if (turns.some((turn) => turn.mode === 'cloud')) {
        setLocalTurns([]);
        setMessages(
          turns.map((turn) => ({
            id: turn.id || `turn-${turn.at ?? Date.now()}`,
            role: turn.role,
            parts: [{ type: 'text' as const, text: turn.text }],
            metadata: { createdAt: Number.isFinite(turn.at) ? turn.at : Date.now() },
          })),
        );
      } else {
        setMessages([]);
        setLocalTurns(turns);
      }
    },
    [setMessages, stop],
  );

  const persist = useCallback(
    async (rows: Turn[]) => {
      if (rows.length === 0) return;
      const stored: ChatTurn[] = rows.map((turn) => ({
        id: turn.id,
        role: turn.role,
        text: turn.text,
        at: turn.at,
        mode: turn.mode,
        sources: turn.sources,
      }));
      try {
        const saved = await saveChat({
          id: activeId,
          owner,
          title: customTitle.current,
          turns: stored,
        });
        if (saved) customTitle.current = saved.title;
        setSessions(await listChats(owner));
      } catch {
        // A blocked or full store must not break the transcript in front of
        // the person: the tab still holds it, it just will not survive reload.
      }
    },
    [activeId, owner],
  );

  async function startNew() {
    // Await the save: `persist` writes the derived title back into
    // `customTitle`, and letting that land after the reset below would give the
    // new session the old one's name.
    await persist(turnsRef.current);
    abortRef.current?.abort();
    stop();
    setLocalBusy(false);
    setMessages([]);
    setLocalTurns([]);
    setCloudSources(new Map());
    setLastRecall(null);
    remembered.current.clear();
    customTitle.current = '';
    setEditingTitle(false);
    setActiveId(newChatId());
  }

  async function openChat(id: string) {
    if (id === activeId) return;
    await persist(turnsRef.current);
    const session = await loadChat(id);
    if (session) applySession(session);
  }

  async function dropChat(id: string) {
    if (
      !(await confirmDialog({
        title: '删除对话',
        description: '删除这条对话记录？此操作不可撤销。',
        confirmLabel: '删除',
        danger: true,
      }))
    ) {
      return;
    }
    await deleteChat(id);
    const rows = await listChats(owner);
    setSessions(rows);
    toast('已删除对话', 'success');
    if (id !== activeId) return;

    // Move to the next session before clearing, so the save effect cannot
    // write the old turns back under the id that was just deleted.
    const next = rows.length > 0 ? await loadChat(rows[0].id) : null;
    if (next) {
      applySession(next);
    } else {
      setActiveId(newChatId());
      setMessages([]);
      setLocalTurns([]);
      setCloudSources(new Map());
      setLastRecall(null);
      remembered.current.clear();
      customTitle.current = '';
    }
  }

  const commitRename = () => {
    const next = titleDraft.trim();
    setEditingTitle(false);
    if (!next) return;
    customTitle.current = next;
    void persist(turnsRef.current);
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const rows = await listChats(owner);
      if (cancelled) return;
      setSessions(rows);
      if (rows.length === 0) return;
      const session = await loadChat(rows[0].id);
      if (!cancelled && session) applySession(session);
    })();
    return () => {
      cancelled = true;
    };
  }, [owner, applySession]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, localTurns.length]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Finished answers become memory: that is the persistent artefact here,
  // the transcript itself stays in the tab.
  const remembered = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (status !== 'ready' || messages.length === 0) return;
    const last = messages[messages.length - 1];
    if (last.role !== 'assistant' || remembered.current.has(last.id)) return;
    const text = textOf(last).trim();
    if (!text) return;
    remembered.current.add(last.id);
    void remember({ owner, kind: 'note', text: text.slice(0, 400), tags: ['chat'] });
  }, [messages, status, owner]);

  const busy = localMode ? localBusy : status === 'submitted' || status === 'streaming';

  const send = async () => {
    const text = input.trim();
    if ((!text && attachments.length === 0) || busy || sending.current) return;
    sending.current = true;

    // Stop before retrieval and before the input is cleared: the transcript
    // already holds the question, and re-asking after unlocking is cheaper than
    // losing the draft. The composer's status line links straight to the field.
    if (!localMode && vaultLocked) {
      toast('密钥保险箱已锁定：先去设置解锁，云端对话才会恢复', 'error');
      sending.current = false;
      return;
    }

    // Deterministic input should not be sampled: on-device models read "10-3"
    // as 10.3 often enough that arithmetic is answered here, while everything
    // else still goes to the model.
    if (localMode) {
      const calc = calcTurns(text);
      if (calc) {
        setLocalTurns((rows) => [...rows, ...calc]);
        setInput('');
        sending.current = false;
        return;
      }
    }

    const depthPolicy = MEMORY_DEPTH_POLICY[memoryDepth];
    const historyTokens = localMode
      ? approximateTokens(localHistory(localTurns).map((turn) => turn.content).join('\n'))
      : approximateTokens(messages.map(textOf).join('\n'));
    const contextTokens = contextBudgetFor(memoryDepth, {
      contextWindow: localMode ? (localModel?.contextWindow ?? 32_768) : 32_768,
      outputTokens: localMode ? 240 : 1400,
      historyTokens,
    });
    const retrieval = ragOn
      ? await retrieveWithReport(text, owner, {
          topK: depthPolicy.topK,
          contextTokens,
          // 'note' is where finished answers are stored. Feeding them back as
          // sources made the model quote itself, which read as repetition.
          kinds: ['doc', 'card', 'text', 'story', 'voice'],
        })
      : null;
    const hits = retrieval?.hits ?? [];
    setLastRecall(retrieval);
    const context = composeRagContextByTokens(toRagSources(hits), contextTokens);
    setInput('');

    if (localMode) {
      const model = localModel;
      if (!model) {
        toast('设置里还没有选择本地模型', 'error');
        sending.current = false;
        return;
      }
      const id = `local_${Date.now()}`;
      const pair = exchange(id, text, '', 'local', hits);
      const answerId = pair[1].id;
      setLocalTurns((rows) => [...rows, ...pair]);
      setLocalBusy(true);
      const controller = new AbortController();
      abortRef.current = controller;
      const system = buildSystem(context, true);
      const history = localHistory(localTurns);

      let produced = '';
      try {
        await streamLocal({
          model,
          source: prefs.source,
          backendPreference: prefs.backend,
          system,
          turns: [...history, { role: 'user', content: text }],
          maxTokens: 240,
          temperature: 0.3,
          signal: controller.signal,
          onToken: (chunk) => {
            produced += chunk;
            setLocalTurns((rows) =>
              rows.map((row) => (row.id === answerId ? { ...row, text: produced } : row)),
            );
          },
        });
        if (produced.trim()) {
          void remember({ owner, kind: 'note', text: produced.slice(0, 400), tags: ['chat', 'local'] });
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : '本地生成失败', 'error');
      } finally {
        setLocalBusy(false);
        sending.current = false;
      }
      return;
    }

    if (!live) {
      const id = `ret_${Date.now()}`;
      const answer = exchange(id, text, retrievalAnswer(hits), 'retrieval', hits);
      setLocalTurns((rows) => [...rows, ...answer]);
      sending.current = false;
      return;
    }

    const pair = messages.filter((message) => message.role === 'user').length;
    if (hits.length) {
      setCloudSources((rows) => new Map(rows).set(pair, hits));
    }
    const outgoing = attachments;
    try {
      await sendMessage(
        {
          text,
          metadata: { createdAt: Date.now() },
          ...(outgoing.length
            ? {
                files: outgoing.map((item) => ({
                  type: 'file' as const,
                  mediaType: 'image/jpeg',
                  filename: item.name,
                  url: item.url,
                })),
              }
            : {}),
        },
        {
          body: {
            system: buildSystem(context),
            temperature: 0.7,
            maxTokens: 1400,
            baseUrl: endpoints.text.baseUrl,
            apiKey: endpoints.text.apiKey,
            model: endpoints.text.model,
            visionModel: endpoints.text.visionModel ?? '',
            vision: visionEndpointReady
              ? {
                  baseUrl: endpoints.vision.baseUrl,
                  apiKey: endpoints.vision.apiKey,
                  model: endpoints.vision.model,
                  wire: endpoints.vision.shape,
                }
              : undefined,
            wire: endpoints.text.shape,
          },
        },
      );
      if (outgoing.length) setAttachments([]);
    } finally {
      sending.current = false;
    }
  };

  const pickFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const room = 4 - attachments.length;
    if (room <= 0) {
      toast('一条消息最多 4 张图', 'info');
      return;
    }
    const picked = Array.from(files)
      .filter((file) => /^image\/(png|jpeg|webp)$/.test(file.type))
      .slice(0, room);
    if (picked.length === 0) {
      toast('只支持 PNG / JPEG / WebP', 'error');
      return;
    }

    const next: Array<{ name: string; url: string }> = [];
    for (const file of picked) {
      const raw = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('读取图片失败'));
        reader.readAsDataURL(file);
      }).catch(() => '');
      if (!raw) continue;
      const small = await compress(raw, 720, 0.82).catch(() => raw);
      next.push({ name: file.name, url: small });
    }
    if (next.length) setAttachments((rows) => [...rows, ...next].slice(0, 4));
  };

  const cancel = () => {
    abortRef.current?.abort();
    stop();
    setLocalBusy(false);
  };

  const reset = () => {
    cancel();
    setMessages([]);
    setLocalTurns([]);
    setCloudSources(new Map());
    setLastRecall(null);
    remembered.current.clear();
    customTitle.current = '';
    const stale = activeId;
    setActiveId(newChatId());
    // 清空 means start over, so the stored copy goes too; otherwise the list
    // keeps a session whose transcript no longer exists on screen.
    if (stale) {
      void deleteChat(stale)
        .then(() => listChats(owner))
        .then(setSessions)
        .catch(() => undefined);
    }
  };

  const importDoc = async () => {
    if (!note.trim()) {
      toast('先粘贴一些内容', 'error');
      return;
    }
    setImporting(true);
    try {
      const summary = await rememberDocument({
        owner,
        title,
        text: note,
      });
      setDocs((rows) => [summary, ...rows]);
      setTitle('');
      setNote('');
      setEmbedder(await activeEmbedder());
      toast(`已入库：${summary.chunks} 段`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : '入库失败', 'error');
    } finally {
      setImporting(false);
    }
  };

  const dropDoc = async (docId: string) => {
    await forgetDocument(owner, docId);
    setDocs((rows) => rows.filter((row) => row.docId !== docId));
    toast('已移除该资料', 'success');
  };

  const cloudView = cloudTurns(messages, cloudSources);
  // Whichever side has a transcript wins. Preferring one by engine mode hid a
  // restored cloud session as soon as the engine was switched to local.
  const turns: Turn[] = localTurns.length > 0 ? localTurns : cloudView;

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  // Save as soon as a turn settles. Writing per token would hammer IndexedDB
  // and store the same final text anyway, and the effect only re-runs on a new
  // turn, so nothing is throttled here. An aborted answer still keeps its
  // question, because the user turn lands before the stream starts.
  useEffect(() => {
    if (localBusy || status === 'streaming') return;
    if (!activeId || turns.length === 0) return;
    void persist(turnsRef.current);
  }, [activeId, localBusy, status, turns.length, persist]);

  // A stored model name without a key would claim an engine that never runs.
  const engineLabel = localMode
    ? `本地 · ${localModel?.label ?? '未选择模型'}`
    : vaultLocked
      ? '云端 · 密钥保险箱已锁定'
      : live
        ? `云端 · ${endpoints.text.model}`
        : '云端 · 未配置';

  const activeSession = sessions.find((row) => row.id === activeId);
  const sharedChatTitle =
    activeSession?.title ||
    turns.find((turn) => turn.role === 'user')?.text.trim().slice(0, 48) ||
    '对话分享';

  return (
    <div className="chat-page xl:flex xl:h-full xl:min-h-0 xl:flex-col">
      <WorkbenchHeader index="02" title="对话" />

      <div className="grid min-h-0 grid-cols-1 gap-5 xl:flex-1 xl:min-h-0 xl:grid-cols-[240px_minmax(0,1fr)_270px]">
        <div className="order-2 flex min-h-0 flex-col xl:order-1 xl:h-full">
          <ChatSessionPanel
            sessions={sessions}
            activeId={activeId}
            editing={editingTitle}
            draft={titleDraft}
            onDraftChange={setTitleDraft}
            onOpen={openChat}
            onNew={startNew}
            onCommit={commitRename}
            onCancel={() => setEditingTitle(false)}
            onBeginRename={(row) => {
              setTitleDraft(customTitle.current || row.title);
              setEditingTitle(true);
            }}
            onDelete={dropChat}
          />
        </div>

        <Panel
          className="order-1 flex h-full min-h-[420px] flex-col md:min-h-[520px] xl:order-2"
          bodyClassName="flex min-h-0 flex-1 flex-col p-0"
          title="当前对话"
          hint={`${turns.filter((turn) => turn.role === 'assistant').length} 轮`}
          action={
            <div className="flex items-center gap-3">
              {turns.length ? (
                <button
                  type="button"
                  onClick={() => {
                    void confirmDialog({
                      title: '清空对话',
                      description: '清空当前对话并删除已保存的记录？此操作不可撤销。',
                      confirmLabel: '清空',
                      danger: true,
                    }).then((ok) => {
                      if (ok) reset();
                    });
                  }}
                  className="text-meta text-muted transition-colors hover:text-ink"
                >
                  清空对话
                </button>
              ) : null}
              <Button
                variant="soft"
                size="sm"
                disabled={turns.length === 0}
                onClick={() => setShareOpen(true)}
              >
                <Share2 size={12} />
                分享给好友
              </Button>
            </div>
          }
        >
          <Transcript
            turns={turns}
            busy={busy}
            error={error}
            bottomRef={bottomRef}
            onSuggestion={setInput}
          />

          <Composer
            value={input}
            onChange={setInput}
            onSend={() => void send()}
            onStop={cancel}
            busy={busy}
            engineLabel={engineLabel}
            ragLabel={ragOn ? (embedder?.label ?? '哈希') : '已关闭'}
            localMode={localMode}
            vaultLocked={!localMode && vaultLocked}
            attachments={attachments}
            onPickFiles={(files) => void pickFiles(files)}
            onRemoveAttachment={(index) =>
              setAttachments((rows) => rows.filter((_, i) => i !== index))
            }
            visionReady={
              !localMode &&
              !vaultLocked &&
              live &&
              (visionEndpointReady || textVisionReady)
            }
          />
        </Panel>

        <div className="order-3 flex min-h-0 flex-col xl:h-full">
          <KnowledgePanel
            className="flex h-full min-h-0 flex-col"
            bodyClassName="min-h-0 flex-1 overflow-y-auto"
            footer={
              <>
                <IndexStatus refreshKey={docs.length} />
                <RetrievalDetails embedder={embedder} recall={lastRecall} />
              </>
            }
            title={title}
            onTitle={setTitle}
            note={note}
            onNote={setNote}
            importing={importing}
            onImport={() => void importDoc()}
            rag={ragOn}
            onRag={(next) => {
              setRagOn(next);
              if (!next) setLastRecall(null);
            }}
            docs={docs}
            onDrop={(docId) => void dropDoc(docId)}
          />
        </div>
      </div>

      <ShareToFriendDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        payload={{
          kind: 'chat',
          title: sharedChatTitle,
          summary: `${turns.length} 轮对话`,
          data: {
            turns: turns.slice(-40).map((turn) => ({
              role: turn.role,
              text: turn.text,
            })),
          },
        }}
      />
    </div>
  );
}
