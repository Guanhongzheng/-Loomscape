'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import type { Message } from 'ai';
import { Check, Copy, Loader2, RotateCcw, Save, Square, Wand2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/field';
import { Segmented, Slider, Switch } from '@/components/ui/controls';
import { EmptyState, Panel } from '@/components/studio/workbench';
import { RichText } from '@/components/studio/rich-text';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth';
import { channelReady, useEndpoints } from '@/lib/endpoint-store';
import { useEngines, findModel } from '@/lib/engines';
import { streamLocal } from '@/lib/local-runtime';
import { offlineDraft, draftToText, type Tone } from '@/lib/demo';
import {
  MEMORY_DEPTH_POLICY,
  approximateTokens,
  contextBudgetFor,
  readMemoryPrefs,
  remember,
  retrieveWithReport,
  setMemoryPrefs,
  toRagSources,
  type MemoryDepth,
  type RetrievalResult,
} from '@/lib/memory';
import { composeRagContextByTokens } from '@/lib/rag';
import { listRecentProjects, relativeTime, saveProject, type Project } from '@/lib/projects';
import { useCursorHandoff } from '@/lib/cursor/handoff';
import { cn } from '@/lib/cn';

const TONES: Tone[] = ['克制', '明亮', '锋利'];

const SEEDS = [
  '写一段 30 秒短片旁白，关于城市凌晨的便利店',
  '为一个手工皂品牌写三版短文案，克制、不喊口号',
  '把一次雨天的通勤写成分镜脚本，不要旁白',
];

const SYSTEM_PROMPT =
  '你是一位中文写作编辑。直接给出可用的文本，不写开场白，不解释创作过程，不复述要求。' +
  '按用户给出的题材与语气写作，段落之间留空行；需要结构时用二级标题，不要使用多余修辞。' +
  '当需要确认语气规则、篇幅或标题备选时，可以调用提供的工具。';

type LocalTurn = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: number;
  mode?: 'local' | 'offline';
};

function textOf(message: Message): string {
  const fromParts = (message.parts ?? [])
    .filter((part) => part.type === 'text')
    .map((part) => (part as { text: string }).text)
    .join('');
  return fromParts || message.content || '';
}

const TEXT_DRAFT_PREFIX = 'loomscape:text-draft:v1:';

type StoredTextDraft = {
  brief?: unknown;
  tone?: unknown;
  length?: unknown;
  memoryOn?: unknown;
  localTurns?: unknown;
  messages?: unknown;
  savedAt?: unknown;
};

function reviveTurns(value: unknown): LocalTurn[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Partial<LocalTurn>;
    if (row.role !== 'user' && row.role !== 'assistant') return [];
    if (typeof row.text !== 'string') return [];
    return [
      {
        id: typeof row.id === 'string' ? row.id : `restored_${Date.now()}_${index}`,
        role: row.role,
        text: row.text,
        at: typeof row.at === 'number' ? row.at : Date.now(),
        mode: row.mode === 'local' || row.mode === 'offline' ? row.mode : undefined,
      },
    ];
  });
}

/** JSON turns Message.createdAt into a string; restore the Date before useChat sees it. */
function reviveMessages(value: unknown): Message[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Omit<Message, 'createdAt'> & { createdAt?: unknown };
    if (typeof row.id !== 'string') return [];
    if (!['system', 'user', 'assistant', 'data'].includes(row.role)) return [];
    const createdAt =
      typeof row.createdAt === 'string'
        ? new Date(row.createdAt)
        : row.createdAt instanceof Date
          ? row.createdAt
          : undefined;
    return [
      {
        ...row,
        content: typeof row.content === 'string' ? row.content : '',
        createdAt:
          createdAt && !Number.isNaN(createdAt.getTime()) ? createdAt : undefined,
      },
    ];
  });
}

function Tools({ message }: { message: Message }) {
  const calls = (message.parts ?? []).filter((part) => part.type === 'tool-invocation');
  if (!calls.length) return null;

  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {calls.map((part) => {
        const invocation = (
          part as { toolInvocation: { toolCallId: string; toolName: string; state: string } }
        ).toolInvocation;
        return (
          <span
            key={invocation.toolCallId}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-micro tracking-wide text-muted shadow-[var(--shadow-inset-sm)]"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[rgb(var(--copper))]/70" />
            {invocation.toolName}
            <span className="text-muted/60">
              {invocation.state === 'result' ? 'done' : 'running'}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export default function TextWorkbench() {
  const { user } = useAuth();
  const endpoints = useEndpoints((state) => state.endpoints);
  const health = useEndpoints((state) => state.health);
  const live = channelReady({ endpoints, health }, 'text');

  // The engine is chosen in settings; this workbench only reads the result.
  const prefs = useEngines((state) => state.prefs);
  const loadEngines = useEngines((state) => state.load);

  const [brief, setBrief] = useState('');
  const [tone, setTone] = useState<Tone>('克制');
  const [length, setLength] = useState(60);
  const [memoryOn, setMemoryOn] = useState(true);
  const [memoryDepth, setMemoryDepth] = useState<MemoryDepth>('mid');
  const [copied, setCopied] = useState<string | null>(null);
  const [saved, setSaved] = useState<Project[]>([]);
  const [localTurns, setLocalTurns] = useState<LocalTurn[]>([]);
  const [localBusy, setLocalBusy] = useState(false);
  const [lastRecall, setLastRecall] = useState<RetrievalResult | null>(null);
  const [draftReady, setDraftReady] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const owner = user?.id ?? 'local';
  const draftKey = user ? `${TEXT_DRAFT_PREFIX}${user.id}` : null;
  const localMode = prefs.textMode === 'local';
  const localModel = findModel(prefs.textModelId);
  const system = useMemo(() => SYSTEM_PROMPT, []);

  const { messages, append, reload, stop, status, setMessages, error } = useChat({
    api: '/api/chat',
    maxSteps: 3,
    experimental_prepareRequestBody: ({ messages: current }) => ({
      messages: current,
      system,
      temperature: tone === '锋利' ? 0.9 : tone === '明亮' ? 0.8 : 0.6,
      maxTokens: Math.round(360 + length * 16),
      baseUrl: endpoints.text.baseUrl,
      apiKey: endpoints.text.apiKey,
      model: endpoints.text.model,
      wire: endpoints.text.shape,
    }),
    onError: (err) => toast(err.message, 'error'),
  });
  const setMessagesRef = useRef(setMessages);
  setMessagesRef.current = setMessages;

  useEffect(() => {
    void loadEngines();
    void readMemoryPrefs().then((value) => {
      setMemoryOn(value.enabled);
      setMemoryDepth(value.depth);
    });
  }, [loadEngines]);

  useEffect(() => {
    if (!user) return;
    listRecentProjects(user.id, 'text', 4)
      .then((rows) => setSaved(rows))
      .catch(() => setSaved([]));
  }, [user]);

  useEffect(() => {
    if (!draftKey) {
      setDraftReady(false);
      return;
    }
    setDraftReady(false);
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw) as StoredTextDraft;
        if (typeof draft.brief === 'string') setBrief(draft.brief);
        if (typeof draft.tone === 'string' && TONES.includes(draft.tone as Tone)) {
          setTone(draft.tone as Tone);
        }
        if (typeof draft.length === 'number' && draft.length >= 20 && draft.length <= 100) {
          setLength(Math.round(draft.length));
        }
        if (typeof draft.memoryOn === 'boolean') setMemoryOn(draft.memoryOn);
        const restoredTurns = reviveTurns(draft.localTurns);
        if (restoredTurns.length) setLocalTurns(restoredTurns);
        const restoredMessages = reviveMessages(draft.messages);
        if (restoredMessages.length) setMessagesRef.current(restoredMessages);
      }
    } catch {
      // A corrupt draft must never block the workbench.
    }
    setDraftReady(true);
  }, [draftKey]);

  useCursorHandoff('text', (handoff) => {
    setBrief(handoff.prompt);
    toast('提示词已填入', 'success');
  });

  useEffect(() => {
    if (!draftKey || !draftReady) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          draftKey,
          JSON.stringify({
            brief,
            tone,
            length,
            memoryOn,
            localTurns,
            messages,
            savedAt: Date.now(),
          }),
        );
      } catch {
        // Storage may be full or blocked; the live session still works.
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draftKey, draftReady, brief, tone, length, memoryOn, localTurns, messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, localTurns.length]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const busy = localMode ? localBusy : status === 'submitted' || status === 'streaming';

  const generate = async () => {
    const text = brief.trim();
    if (!text) {
      toast('先写一句提纲', 'error');
      return;
    }
    if (busy) return;

    const depthPolicy = MEMORY_DEPTH_POLICY[memoryDepth];
    const historyTokens = localMode ? 0 : approximateTokens(messages.map(textOf).join('\n'));
    const outputTokens = localMode
      ? Math.min(240, Math.round(80 + length * 3))
      : Math.round(360 + length * 16);
    const contextTokens = contextBudgetFor(memoryDepth, {
      contextWindow: localMode ? (localModel?.contextWindow ?? 32_768) : 32_768,
      outputTokens,
      historyTokens,
    });
    const recall = memoryOn
      ? await retrieveWithReport(text, owner, {
          topK: depthPolicy.topK,
          contextTokens,
          kinds: ['text', 'doc', 'card', 'story'],
        })
      : null;
    setLastRecall(recall);
    const recalled = recall?.hits ?? [];
    const context = composeRagContextByTokens(toRagSources(recalled), contextTokens);
    const prompt = `${text}\n\n语气：${tone}。篇幅约 ${length * 6} 字。`;

    if (localMode) {
      const model = localModel;
      if (!model) {
        toast('先在设置里下载一个本地模型', 'error');
        return;
      }
      const id = `local_${Date.now()}`;
      const answerId = `${id}_a`;
      setLocalTurns((rows) => [
        ...rows,
        { id, role: 'user', text, at: Date.now() },
        { id: answerId, role: 'assistant', text: '', at: Date.now(), mode: 'local' },
      ]);
      setLocalBusy(true);
      const controller = new AbortController();
      abortRef.current = controller;

      let produced = '';
      try {
        await streamLocal({
          model,
          source: prefs.source,
          backendPreference: prefs.backend,
          system: context ? `${system}\n\n${context}` : system,
          turns: [{ role: 'user', content: prompt }],
          // On-device decoding runs at a few tokens per second; 700 tokens
          // would take minutes, so the local path keeps the budget short.
          maxTokens: Math.min(240, Math.round(80 + length * 3)),
          temperature: tone === '锋利' ? 0.9 : tone === '明亮' ? 0.8 : 0.6,
          signal: controller.signal,
          onToken: (chunk) => {
            produced += chunk;
            setLocalTurns((rows) =>
              rows.map((row) => (row.id === answerId ? { ...row, text: produced } : row)),
            );
          },
        });
        if (produced.trim()) {
          void remember({
            owner,
            kind: 'text',
            text: `${text}（${tone}）`,
            tags: ['text', tone, 'local'],
          });
        }
      } catch (err) {
        toast(err instanceof Error ? err.message : '本地生成失败', 'error');
      } finally {
        setLocalBusy(false);
      }
      return;
    }

    if (!live) {
      const draft = offlineDraft(text, tone);
      const id = `off_${Date.now()}`;
      setLocalTurns((rows) => [
        ...rows,
        { id, role: 'user', text, at: Date.now() },
        { id: `${id}_a`, role: 'assistant', text: draftToText(draft), at: Date.now(), mode: 'offline' },
      ]);
      void remember({ owner, kind: 'text', text: `${text}（${tone}）`, tags: ['text', tone, 'offline'] });
      return;
    }

    await append({ role: 'user', content: prompt });
    void remember({ owner, kind: 'text', text: `${text}（${tone}）`, tags: ['text', tone] });
  };

  const cancel = () => {
    abortRef.current?.abort();
    stop();
    setLocalBusy(false);
  };

  const latestAssistant = [...messages].reverse().find((message) => message.role === 'assistant');
  const latestText = latestAssistant ? textOf(latestAssistant) : '';

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      toast('无法访问剪贴板', 'error');
    }
  };

  const keep = async (id: string, prompt: string, text: string) => {
    if (!user || !text.trim()) return;
    try {
      const record = await saveProject({
        owner: user.id,
        kind: 'text',
        title: prompt,
        summary: text.replace(/\n+/g, ' ').slice(0, 120),
        payload: { brief: prompt, text, tone, mode: localMode ? 'local' : 'api' },
      });
      setSaved((rows) => [record, ...rows].slice(0, 4));
      toast('已存入作品库', 'success');
    } catch {
      toast('保存失败，存储空间可能已满', 'error');
    }
  };

  const turns: Array<{
    id: string;
    role: 'user' | 'assistant';
    text: string;
    at: number;
    tools?: Message;
    mode?: 'local' | 'offline';
  }> =
    localMode || localTurns.length
      ? localTurns
      : messages.map((message) => ({
          id: message.id,
          role: message.role === 'assistant' ? 'assistant' : 'user',
          text: textOf(message),
          at: (message.createdAt ?? new Date()).getTime(),
          tools: message.role === 'assistant' ? message : undefined,
        }));

  return (
    <div className="lg:h-full lg:min-h-0">
      <div className="grid grid-cols-1 gap-5 lg:h-full lg:min-h-0 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)_minmax(0,280px)]">
        <div className="min-h-0 space-y-5 lg:h-full">
          <Panel
            title="提纲"
            className="flex min-h-0 flex-col lg:h-full"
            bodyClassName="min-h-0 flex-1 overflow-y-auto"
          >
            <Textarea
              rows={4}
              value={brief}
              onChange={(event) => setBrief(event.target.value)}
              placeholder="例如：为一家只在夜里营业的书店写一段开业预告，语气克制。"
              className="text-body"
              data-cursor-id="create.prompt"
              data-cursor-label="创作提示词"
            />

            <div className="mt-3 flex flex-wrap gap-1.5">
              {SEEDS.map((seed) => (
                <button
                  key={seed}
                  type="button"
                  onClick={() => setBrief(seed)}
                  className="rounded-full bg-[rgb(var(--surface))] px-2.5 py-1 text-meta text-muted shadow-[var(--shadow-neu-sm)] transition-colors hover:text-ink"
                >
                  {seed.slice(0, 9)}…
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="rounded-control px-3 py-2.5 shadow-[var(--shadow-inset-sm)]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-meta text-muted">引擎</span>
                  <Link
                    href="/studio/settings"
                    className="text-meta text-[rgb(var(--copper))]/85 hover:underline"
                  >
                    在设置中更换
                  </Link>
                </div>
                <div className="mt-1 text-small text-ink/85">
                  {localMode
                    ? `本地 · ${localModel?.label ?? '未选择模型'}`
                    : live
                      ? `云端 · ${endpoints.text.model}`
                      : '云端 · 未配置'}
                </div>
              </div>

              <div>
                <div className="mb-2 text-small font-medium tracking-wide text-muted">语气</div>
                <Segmented
                  tint
                  size="sm"
                  value={tone}
                  onChange={(next) => setTone(next)}
                  options={TONES.map((item) => ({ value: item, label: item }))}
                />
              </div>

              <Slider
                label="篇幅"
                min={20}
                max={100}
                value={length}
                display={`约 ${length * 6} 字`}
                onChange={setLength}
              />

              <Switch
                checked={memoryOn}
                onChange={(next) => {
                  setMemoryOn(next);
                  if (!next) setLastRecall(null);
                  void setMemoryPrefs({ enabled: next });
                }}
                label="召回本地记忆"
              />
            </div>

            <div className="mt-5 flex gap-2">
              {busy ? (
                <Button variant="inset" size="md" className="flex-1" onClick={cancel}>
                  <Square size={13} />
                  停止
                </Button>
              ) : (
                <Button variant="primary" size="md" className="flex-1" onClick={generate}>
                  <Wand2 size={14} strokeWidth={1.8} />
                  开始起草
                </Button>
              )}
            </div>

            <p className="mt-3 text-meta leading-relaxed text-muted/70">
              {localMode
                ? `在浏览器内运行 ${localModel?.label ?? '本地模型'}，权重已缓存，首次推理需要加载 10–20 秒。`
                : live
                  ? `经由 ${endpoints.text.model} 生成。工具：style_guide / measure / title_variants。`
                  : '未配置文本端点：本次输出为离线结构草案，不是模型生成结果。'}
            </p>
            {lastRecall ? (
              <details className="mt-1 text-micro leading-relaxed text-[rgb(var(--copper))]/80">
                <summary className="cursor-pointer list-none">
                  {lastRecall.report.resultCount > 0
                    ? `已召回 ${lastRecall.report.resultCount} 条记忆`
                    : '本次没有命中记忆'}{' '}
                  · {lastRecall.report.depthLabel}
                </summary>
                <div className="mt-1 space-y-1 text-muted/70">
                  <p>
                    候选 {lastRecall.report.candidateCount} → 命中 {lastRecall.report.resultCount}
                    {' '}· {lastRecall.report.depthLabel}
                    {lastRecall.report.intent !== 'balanced'
                      ? ` · ${lastRecall.report.intentLabel}`
                      : ''}{' '}
                    · TopK {lastRecall.report.topK} · 约 {lastRecall.report.contextTokens} tokens
                    {lastRecall.report.expandedCount > 0
                      ? ` · 相邻扩展 ${lastRecall.report.expandedCount}`
                      : ''}
                  </p>
                  {lastRecall.hits.slice(0, 3).map((hit, index) => (
                    <p key={hit.record.id} className="truncate">
                      [{index + 1}] {hit.record.source?.docTitle ?? '记忆'}
                      {hit.record.source?.card ? ' · 摘要' : ''}
                      {hit.record.pinned ? ' · 固定' : ''} · 语义{' '}
                      {Math.round((hit.semantic ?? 0) * 100)} · 关键词{' '}
                      {Math.round((hit.lexical ?? 0) * 100)}
                    </p>
                  ))}
                </div>
              </details>
            ) : null}
          </Panel>
        </div>

        <Panel
          className="flex min-h-0 flex-col lg:h-full"
          bodyClassName="flex min-h-0 flex-1 flex-col p-0"
          title="输出"
          hint={turns.length ? `${turns.length} 段 · 草稿自动保存` : '草稿自动保存'}
          action={
            turns.length ? (
              <button
                type="button"
                onClick={() => {
                  void confirmDialog({
                    title: '清空输出',
                    description: '清空当前输出？提纲会保留。',
                    confirmLabel: '清空',
                    danger: true,
                  }).then((ok) => {
                    if (!ok) return;
                    setMessages([]);
                    setLocalTurns([]);
                  });
                }}
                className="text-meta text-muted transition-colors hover:text-ink"
              >
                清空输出
              </button>
            ) : null
          }
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
            {turns.length === 0 ? (
              <EmptyState title="还没有草稿" />
            ) : (
              <div className="space-y-7">
                {turns.map((turn) => (
                  <article key={turn.id}>
                    {turn.role === 'user' ? (
                      <div className="flex items-start gap-3">
                        <span className="mt-[3px] font-mono text-micro uppercase tracking-[0.18em] text-muted/55">
                          {new Date(turn.at).toLocaleTimeString('zh-CN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <p className="flex-1 whitespace-pre-wrap text-body leading-relaxed text-muted">
                          {turn.text}
                        </p>
                      </div>
                    ) : null}

                    {turn.role === 'assistant' ? (
                      <>
                        <div className="mt-4 rounded-card bg-[rgb(var(--surface))]/70 px-5 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
                          {turn.text ? (
                            <RichText text={turn.text} />
                          ) : (
                            <div className="space-y-2.5 py-1">
                              <div className="skeleton h-3 w-[86%] rounded-full" />
                              <div className="skeleton h-3 w-[72%] rounded-full" />
                              <div className="skeleton h-3 w-[79%] rounded-full" />
                            </div>
                          )}
                        </div>

                        {turn.tools ? <Tools message={turn.tools} /> : null}

                        <div className="mt-3 flex items-center gap-1">
                          <span className="mr-auto font-mono text-micro uppercase tracking-[0.16em] text-muted/50">
                            {turn.mode === 'offline'
                              ? '离线草稿'
                              : turn.mode === 'local'
                                ? '本机生成'
                                : '云端生成'}
                          </span>

                          <button
                            type="button"
                            onClick={() => copy(turn.id, turn.text)}
                            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-meta text-muted transition-colors hover:bg-[rgb(var(--surface))] hover:text-ink"
                          >
                            {copied === turn.id ? <Check size={12} /> : <Copy size={12} />}
                            {copied === turn.id ? '已复制' : '复制'}
                          </button>

                          {turn.text ? (
                            <button
                              type="button"
                              onClick={() => keep(turn.id, brief, turn.text)}
                              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-meta text-muted transition-colors hover:bg-[rgb(var(--surface))] hover:text-ink"
                            >
                              <Save size={12} />
                              保存
                            </button>
                          ) : null}

                          {!busy && latestText ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (localMode) void generate();
                                else void reload();
                              }}
                              className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-meta text-muted transition-colors hover:bg-[rgb(var(--surface))] hover:text-ink"
                            >
                              <RotateCcw size={12} />
                              重写
                            </button>
                          ) : null}
                        </div>
                      </>
                    ) : null}
                  </article>
                ))}

                {busy ? (
                  <div className="flex items-center gap-2 text-meta text-muted">
                    <Loader2 size={12} className="animate-spin" />
                    正在生成，可随时停止
                  </div>
                ) : null}

                {error ? (
                  <p className="rounded-lg bg-[#f3e2df] px-3 py-2 text-small text-[#8c3b32]">
                    {error.message}
                  </p>
                ) : null}

                <div ref={bottomRef} />
              </div>
            )}
          </div>
        </Panel>

        <Panel
          title="作品库"
          className="flex min-h-0 flex-col lg:h-full"
          bodyClassName="flex min-h-0 flex-1 flex-col"
        >
          {saved.length === 0 ? (
            <p className="text-small leading-relaxed text-muted/75">还没有保存的文本。</p>
          ) : (
            <ul className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
              {saved.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      const body = (item.payload as { text?: string }).text ?? '';
                      setBrief(item.title);
                      setLocalTurns([
                        { id: 'loaded_u', role: 'user', text: item.title, at: item.updatedAt },
                        { id: 'loaded_a', role: 'assistant', text: body, at: item.updatedAt },
                      ]);
                    }}
                    className="group w-full text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-small text-ink/85 group-hover:text-ink">
                        {item.title}
                      </span>
                      {item.shared ? (
                        <span className="shrink-0 rounded-full border border-[rgb(var(--accent))]/30 bg-[rgb(var(--accent))]/10 px-1.5 py-0.5 text-micro text-[rgb(var(--accent))]">
                          共享
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 font-mono text-micro text-muted/60">
                      {relativeTime(item.updatedAt)}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
