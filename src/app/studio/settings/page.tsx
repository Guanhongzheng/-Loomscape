'use client';

import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react';
import { LayoutGroup, motion } from 'framer-motion';
import {
  Activity,
  Brain,
  CalendarClock,
  Check,
  Database,
  ChevronDown,
  Cpu,
  Download,
  Eye,
  HardDrive,
  Plug,
  EyeOff,
  Gauge,
  History,
  Info,
  KeyRound,
  Loader2,
  MousePointer2,
  Palette,
  Pencil,
  Pin,
  ShieldCheck,
  ShieldOff,
  Trash2,
  TriangleAlert,
  Upload,
  Wand2,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMagneticMotion } from '@/components/ui/magnetic';
import { InPlaceExpand } from '@/components/ui/in-place-expand';
import { NavActivePill } from '@/components/ui/nav-active-pill';
import { SpotlightRing } from '@/components/ui/spotlight';
import { Input, Textarea } from '@/components/ui/field';
import { Segmented, Switch } from '@/components/ui/controls';
import { Dialog } from '@/components/ui/dialog';
import { Panel, WorkbenchHeader } from '@/components/studio/workbench';
import { EnginePanel } from '@/components/studio/engine-panel';
import { ModelPicker, ProviderNote, ProviderSelect } from '@/components/studio/endpoint-pickers';
import { CursorSettingsPanel } from '@/components/studio/cursor-settings-panel';
import { SchedulingCard } from '@/components/studio/scheduling-card';
import { VaultPanel } from '@/components/studio/vault-panel';
import { PalettePicker } from '@/components/palette/palette-picker';
import { LocalModePanel, RuntimePanel } from '@/components/studio/runtime-panel';
import { NetworkLedgerPanel } from '@/components/studio/network-ledger-panel';
import { PwaInstallButton } from '@/components/pwa-install';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/lib/auth';
import { clearLocalPreferenceStorage } from '@/lib/local-data';
import { channelReady, useEndpoints } from '@/lib/endpoint-store';
import { PRESETS, hasKey, presetFor, type Channel, type Endpoint } from '@/lib/providers';
import { requestEmbeddingChange } from '@/lib/embedding-gate';
import { probeEndpoint, type ProviderKeyStatus } from '@/lib/api';
import {
  MEMORY_DEPTH_POLICY,
  backfillDocumentCards,
  forget,
  forgetAll,
  listDocuments,
  listMemories,
  readMemoryPrefs,
  setMemoryPrefs,
  setMemoryPinned,
  updateMemoryText,
  type DocumentSummary,
  type MemoryDepth,
  type MemoryRecord,
} from '@/lib/memory';
import { STORES, clear } from '@/lib/db';
import { consolidateMemory } from '@/lib/memory-consolidate';
import {
  downloadBackup,
  inspectBackup,
  restoreBackup,
  type BackupMode,
  type BackupSummary,
} from '@/lib/backup';
import { describeError } from '@/lib/errors';
import { CHANGELOG, latestChangelogVersion } from '@/lib/changelog';
import { formatBytes, useEngines } from '@/lib/engines';
import { relativeTime } from '@/lib/projects';
import { cn } from '@/lib/cn';

const CHANNELS: Array<{ id: Channel; title: string; note: string }> = [
  { id: 'text', title: '文本', note: 'OpenAI 兼容 /chat/completions' },
  { id: 'embedding', title: '嵌入', note: 'OpenAI 兼容 /embeddings' },
  { id: 'image', title: '图像', note: 'OpenAI 兼容 /images/generations' },
  { id: 'speech', title: '语音', note: 'Whisper 兼容 /audio/transcriptions' },
  { id: 'vision', title: '视觉', note: 'OpenAI 兼容 /chat/completions' },
];

const BASE_URL_EXAMPLES: Record<Channel, string> = {
  text: 'https://api.deepseek.com/v1',
  embedding: 'https://api.siliconflow.cn/v1',
  image: 'https://ark.cn-beijing.volces.com/api/v3',
  speech: 'https://api.groq.com/openai/v1',
  vision: 'https://api.siliconflow.cn/v1',
};

/** The path each channel appends, so the hint names the right suffix. */
const BASE_URL_SUFFIX: Record<Channel, string> = {
  text: '/chat/completions',
  embedding: '/embeddings',
  image: '/images/generations',
  speech: '/audio/transcriptions',
  vision: '/chat/completions',
};

const KIND_LABEL: Record<string, string> = {
  text: '文本',
  image: '图像',
  voice: '声音',
  video: '影像',
  story: '故事',
  note: '备注',
  doc: '资料',
  card: '摘要',
};

function memoryKindLabel(memory: MemoryRecord): string {
  const source = memory.source;
  if (source?.card) {
    if (source.origin === 'project') return '项目卡';
    if (source.origin === 'chat') return '会话卡';
    if (source.origin === 'profile') return '画像';
  }
  return KIND_LABEL[memory.kind] ?? memory.kind;
}

const SETTINGS_GROUPS = [
  {
    title: '外观',
    description: '色卡与整体配色',
    icon: Palette,
    items: [{ id: 'appearance', label: '色卡' }],
  },
  {
    title: 'AI 光标',
    description: '光标模式、记忆与快捷操作',
    icon: MousePointer2,
    items: [{ id: 'cursor', label: '光标设置' }],
  },
  {
    title: '本机模式',
    description: '停用外部 AI 与云端社交',
    icon: ShieldCheck,
    items: [{ id: 'local-mode', label: '纯本机模式' }],
  },
  {
    title: '模型与连接',
    description: '模型来源、模型通道、本地模型与调度',
    icon: Cpu,
    items: [
      { id: 'engine', label: '模型来源' },
      { id: 'endpoints', label: '模型通道' },
      { id: 'models', label: '本地模型' },
      { id: 'scheduling', label: '调度策略' },
    ],
  },
  {
    title: '数据与隐私',
    description: '密钥、记忆与浏览器本地数据',
    icon: ShieldCheck,
    items: [
      { id: 'vault', label: '密钥保险箱' },
      { id: 'memory', label: '记忆' },
      { id: 'data', label: '本地数据' },
    ],
  },
  {
    title: '性能与诊断',
    description: '运行时、缓存与外部请求',
    icon: Gauge,
    items: [
      { id: 'performance', label: '本机性能' },
      { id: 'network', label: '网络记录' },
    ],
  },
  {
    title: '系统',
    description: '版本与能力边界',
    icon: Info,
    items: [
      { id: 'install', label: '安装与分享' },
      { id: 'about', label: '关于' },
    ],
  },
];

const SETTINGS_SECTION_IDS = SETTINGS_GROUPS.flatMap((group) =>
  group.items.map((item) => item.id),
);

const SETTING_ITEM_ICONS: Record<string, LucideIcon> = {
  appearance: Palette,
  cursor: MousePointer2,
  'local-mode': ShieldOff,
  engine: Cpu,
  models: HardDrive,
  endpoints: Plug,
  scheduling: CalendarClock,
  vault: KeyRound,
  memory: Brain,
  data: Database,
  performance: Gauge,
  network: Activity,
  install: Download,
  about: Info,
};

const SETTING_ITEM_LABELS = Object.fromEntries(
  SETTINGS_GROUPS.flatMap((group) => group.items.map((item) => [item.id, item.label])),
);

function SettingsNavButton({
  active,
  icon: Icon,
  children,
  ...props
}: {
  active: boolean;
  icon: LucideIcon;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const magnetic = useMagneticMotion<HTMLButtonElement>();
  return (
    <button
      type="button"
      {...props}
      {...magnetic}
      className={cn(
        'group relative flex w-full items-center gap-2 overflow-hidden rounded-control px-2.5 py-1.5 text-left text-body transition-colors',
        active
          ? 'font-medium text-[rgb(var(--surface))]'
          : 'text-muted hover:bg-[rgb(var(--sunken))]/55 hover:text-ink',
      )}
    >
      {active ? <NavActivePill layoutId="settings-nav-active" /> : null}
      <Icon
        size={14}
        strokeWidth={1.7}
        className={cn(
          'relative z-10 shrink-0 transition-transform duration-300 ease-weave group-hover:-translate-y-0.5 group-hover:scale-110',
          active ? 'text-[rgb(var(--surface))]' : 'text-muted/70 group-hover:text-[rgb(var(--copper))]',
        )}
      />
      <span className="relative z-10 truncate">{children}</span>
    </button>
  );
}

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const endpoints = useEndpoints((state) => state.endpoints);
  const health = useEndpoints((state) => state.health);
  const store = useEndpoints((state) => state.store);
  const prefs = useEngines((state) => state.prefs);

  const [drafts, setDrafts] = useState(endpoints);
  const [testing, setTesting] = useState<Channel | null>(null);

  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [depth, setDepth] = useState<MemoryDepth>('mid');
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [backfilling, setBackfilling] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingMemoryText, setEditingMemoryText] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [expandedMemoryId, setExpandedMemoryId] = useState<string | null>(null);
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null);
  const [wipeOpen, setWipeOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<BackupMode>('merge');
  const [importing, setImporting] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    file: File;
    summary: BackupSummary;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  // Collapsed by default: three four-field forms on one screen was the main
  // reason this page read as a wall of inputs.
  const [openChannel, setOpenChannel] = useState<Channel>('text');
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [activeSetting, setActiveSetting] = useState(SETTINGS_SECTION_IDS[0] ?? 'appearance');
  const suppressSpy = useRef(false);
  const jumpTimer = useRef(0);

  useEffect(() => {
    setDrafts(endpoints);
  }, [endpoints]);

  useEffect(() => {
    readMemoryPrefs().then((prefs) => {
      setMemoryEnabled(prefs.enabled);
      setDepth(prefs.depth);
    });
  }, []);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!SETTINGS_SECTION_IDS.includes(hash)) return;
    setActiveSetting(hash);
    window.requestAnimationFrame(() => {
      document.getElementById(hash)?.scrollIntoView({ block: 'start' });
    });
  }, []);

  useEffect(() => {
    const scroller = document.getElementById('studio-main');
    if (!scroller) return;
    let frame = 0;

    const update = () => {
      const threshold = scroller.getBoundingClientRect().top + 128;
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const atBottom = scroller.scrollTop >= maxScroll - 2;

      // A click sets the destination immediately. Let the smooth scroll finish
      // without the spy walking the highlight through every panel in between.
      if (suppressSpy.current) return;

      // The final panels cannot always reach the top of the scrollport. When
      // the page bottoms out, report the last panel instead of leaving the
      // highlight stuck on whichever earlier panel happened to pass 128px.
      if (atBottom) {
        const last = SETTINGS_SECTION_IDS[SETTINGS_SECTION_IDS.length - 1];
        if (last) {
          setActiveSetting((previous) => (previous === last ? previous : last));
          return;
        }
      }

      let current = SETTINGS_SECTION_IDS[0] ?? 'appearance';
      for (const id of SETTINGS_SECTION_IDS) {
        const section = document.getElementById(id);
        if (!section) continue;
        if (section.getBoundingClientRect().top <= threshold) current = id;
        else break;
      }
      setActiveSetting((previous) => (previous === current ? previous : current));
    };
    const onScroll = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(update);
    };
    const onScrollEnd = () => {
      suppressSpy.current = false;
    };

    update();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    scroller.addEventListener('scrollend', onScrollEnd);
    window.addEventListener('resize', onScroll);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(jumpTimer.current);
      scroller.removeEventListener('scroll', onScroll);
      scroller.removeEventListener('scrollend', onScrollEnd);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const reloadMemories = () => {
    if (!user) return;
    listMemories(user.id).then((rows) => setMemories(rows));
    listDocuments(user.id).then((rows) => setDocuments(rows));
  };

  useEffect(reloadMemories, [user]);

  const backfillCards = async () => {
    if (!user || backfilling) return;
    setBackfilling(true);
    try {
      const result = await backfillDocumentCards(user.id);
      if (result.created > 0) toast(`已补齐 ${result.created} 张摘要卡`, 'success');
      if (result.skipped > 0) toast(`${result.skipped} 篇资料需要先重建索引`, 'info');
      if (result.failed > 0) toast(`${result.failed} 篇摘要卡生成失败`, 'error');
      if (!result.created && !result.skipped && !result.failed) toast('摘要卡已齐全', 'info');
      reloadMemories();
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setBackfilling(false);
    }
  };

  const missingCards = documents.filter((doc) => doc.chunks > 1 && doc.cards === 0).length;
  const pinnedCount = memories.filter((memory) => memory.pinned).length;

  const startEdit = (memory: MemoryRecord) => {
    if (memory.source) {
      toast('资料片段和摘要卡来自来源内容，不能在记忆列表里直接编辑', 'info');
      return;
    }
    setExpandedMemoryId(null);
    setEditingMemoryId(memory.id);
    setEditingMemoryText(memory.text);
  };

  const toggleMemory = (id: string) => {
    setExpandedMemoryId((current) => (current === id ? null : id));
  };

  const cancelEdit = () => {
    setEditingMemoryId(null);
    setEditingMemoryText('');
  };

  const saveEdit = async () => {
    if (!editingMemoryId || savingEdit) return;
    setSavingEdit(true);
    const updated = await updateMemoryText(editingMemoryId, editingMemoryText);
    setSavingEdit(false);
    if (!updated) {
      toast('记忆更新失败：内容太短或当前嵌入方式不可用', 'error');
      return;
    }
    cancelEdit();
    toast('记忆已更新', 'success');
    reloadMemories();
  };

  const organizeMemory = async () => {
    if (!user || organizing) return;
    setOrganizing(true);
    try {
      const result = await consolidateMemory(user.id);
      const created =
        result.documents.created +
        result.projects.created +
        result.chats.created +
        result.profile.created;
      const updated =
        result.projects.updated + result.chats.updated + result.profile.updated;
      const failed =
        result.documents.failed +
        result.projects.failed +
        result.chats.failed +
        result.profile.failed;
      const parts: string[] = [];
      if (created) parts.push(`新建 ${created} 张`);
      if (updated) parts.push(`更新 ${updated} 张`);
      if (result.documents.skipped) {
        parts.push(`${result.documents.skipped} 篇资料待重建索引`);
      }
      if (result.profileCleared) parts.push('已移除空画像卡');
      if (failed) parts.push(`${failed} 张失败`);
      toast(parts.length ? `整理完成：${parts.join('，')}` : '记忆已是最新', failed ? 'error' : 'success');
      reloadMemories();
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setOrganizing(false);
    }
  };

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return;
    navigator.storage.estimate().then((estimate) => {
      setUsage({ used: estimate.usage ?? 0, quota: estimate.quota ?? 0 });
    });
  }, [memories.length]);

  const update = (channel: Channel, patch: Partial<Endpoint>) => {
    setDrafts((rows) => ({ ...rows, [channel]: { ...rows[channel], ...patch } }));
  };

  const applyPreset = (channel: Channel, presetId: string) => {
    const preset = presetFor(channel, presetId);
    if (!preset) return;
    update(channel, {
      preset: preset.id,
      label: preset.label,
      baseUrl: preset.baseUrl,
      shape: preset.shape,
      model: preset.models[0] ?? drafts[channel].model,
    });
  };

  const save = async (channel: Channel) => {
    try {
      const draft = drafts[channel];
      if (channel === 'embedding') {
        // A different embedder strands the stored vectors; ask before it bites.
        const serverKey = Boolean(health.providers?.[draft.preset]?.configured);
        const nextTag = hasKey(draft) || serverKey ? `api:${draft.model}` : 'hash';
        await requestEmbeddingChange(`${draft.label} · ${draft.model}`, nextTag, async () => {
          await store(draft);
          toast('嵌入端点已保存', 'success');
        });
        return;
      }
      await store(draft);
      toast(`${CHANNELS.find((item) => item.id === channel)?.title}端点已保存`, 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : '保存失败', 'error');
    }
  };

  const test = async (channel: Channel) => {
    const endpoint = drafts[channel];
    const serverKey = Boolean(health.providers?.[endpoint.preset]?.configured);
    if (!hasKey(endpoint) && !serverKey) {
      toast('先填写服务地址与密钥，或配置服务器默认 Key', 'error');
      return;
    }
    if (channel !== 'text') {
      toast(
        channel === 'vision'
          ? '视觉端点请在聊天里附图实测'
          : '嵌入、图像与语音端点请在对应工作台实测',
        'info',
      );
      return;
    }
    setTesting(channel);
    try {
      const seen = await probeEndpoint(endpoint);
      if (seen) toast(`连接正常 · ${seen.slice(0, 12)}`, 'success');
      else toast('已连通，但没有返回内容', 'info');
    } catch (error) {
      toast(error instanceof Error ? error.message : '连接失败', 'error');
    } finally {
      setTesting(null);
    }
  };

  const exportAll = async () => {
    try {
      await downloadBackup();
      toast('已导出本地备份', 'success');
    } catch (error) {
      toast(describeError(error), 'error');
    }
  };

  const prepareImport = async (file: File) => {
    try {
      const summary = inspectBackup(await file.text());
      setImportPreview({ file, summary });
    } catch (error) {
      setImportPreview(null);
      toast(describeError(error), 'error');
    }
  };

  const closeImportDialog = () => {
    if (importing) return;
    setImportOpen(false);
    setImportPreview(null);
  };

  const importFromFile = async () => {
    if (!importPreview) return;
    setImporting(true);
    try {
      await restoreBackup(await importPreview.file.text(), importMode);
      toast('备份已恢复，正在刷新', 'success');
      setImportOpen(false);
      setImportPreview(null);
      window.setTimeout(() => window.location.reload(), 500);
    } catch (error) {
      toast(describeError(error), 'error');
    } finally {
      setImporting(false);
    }
  };

  const wipe = async () => {
    for (const name of Object.values(STORES)) {
      await clear(name).catch(() => {});
    }
    clearLocalPreferenceStorage();
    setWipeOpen(false);
    await logout();
    toast('本地数据已清空', 'success');
    // A full reload drops every module-level cache after the browser data wipe.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = '/';
  };

  /** The workbench scrolls inside <main>, not the document. */
  const jump = (id: string) => {
    // The last panels cannot always reach the top of the scrollport; keep the
    // clicked destination authoritative while its smooth scroll settles.
    suppressSpy.current = true;
    window.clearTimeout(jumpTimer.current);
    jumpTimer.current = window.setTimeout(() => {
      suppressSpy.current = false;
    }, 1800);
    setActiveSetting(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const activeIndex = Math.max(0, SETTINGS_SECTION_IDS.indexOf(activeSetting));
  const activeLabel = SETTING_ITEM_LABELS[activeSetting] ?? '';
  const visibleChannels = CHANNELS.filter((channel) => {
    if (channel.id === 'text') return prefs.textMode === 'api';
    if (channel.id === 'embedding') return prefs.embeddingMode === 'api';
    return true;
  });
  const activeChannel = visibleChannels.some((channel) => channel.id === openChannel)
    ? openChannel
    : (visibleChannels[0]?.id ?? 'image');

  return (
    <div>
      <WorkbenchHeader
        index="08"
        title="设置"
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="设置分区" className="hidden xl:block xl:h-full">
          <div className="sticky top-4 flex max-h-[calc(100vh-2rem)] flex-col gap-4 overflow-y-auto rounded-card border border-white/55 bg-white/45 p-3 shadow-[var(--shadow-neu-sm)] backdrop-blur-2xl">
            <div className="border-b border-[rgb(var(--line))]/55 px-2 pb-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-micro uppercase tracking-[0.18em] text-muted/55">
                  设置目录
                </span>
                <span className="font-mono text-micro text-muted/60">
                  {String(activeIndex + 1).padStart(2, '0')} / {String(SETTINGS_SECTION_IDS.length).padStart(2, '0')}
                </span>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-[rgb(var(--sunken))]/70">
                <motion.div
                  className="h-full origin-left rounded-full bg-[rgb(var(--accent))]"
                  animate={{ scaleX: (activeIndex + 1) / SETTINGS_SECTION_IDS.length }}
                  transition={{ type: 'spring', stiffness: 260, damping: 32 }}
                />
              </div>
              <p className="mt-2 truncate text-meta text-muted/65">当前：{activeLabel}</p>
            </div>

            <LayoutGroup id="settings-nav">
            {SETTINGS_GROUPS.map((group) => {
              const Icon = group.icon;
              return (
                <div key={group.title}>
                  <p className="mb-1.5 flex items-center gap-2 px-2 text-large font-semibold tracking-[0.01em] text-ink/90">
                    <span className="h-4 w-[3px] shrink-0 rounded-full bg-[rgb(var(--copper))]/70" />
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-[rgb(var(--copper))]/25 bg-[rgb(var(--copper))]/10 text-[rgb(var(--copper))]">
                      <Icon size={13} strokeWidth={1.9} />
                    </span>
                    {group.title}
                  </p>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const ItemIcon = SETTING_ITEM_ICONS[item.id] ?? Icon;
                      return (
                        <SettingsNavButton
                          key={item.id}
                          active={activeSetting === item.id}
                          icon={ItemIcon}
                          onClick={() => jump(item.id)}
                          aria-current={activeSetting === item.id ? 'location' : undefined}
                        >
                          {item.label}
                        </SettingsNavButton>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            </LayoutGroup>
          </div>
        </nav>

        <div className="min-w-0 space-y-8">
        <SettingsGroup
          icon={Palette}
          title="外观"
          description="色卡与整体配色"
        >
          <Panel
            id="appearance"
            title="色卡"
            className="scroll-mt-6"
          >
            <PalettePicker />
          </Panel>
        </SettingsGroup>

        <SettingsGroup
          icon={MousePointer2}
          title="AI 光标"
          description="光标模式、记忆与快捷操作"
        >
          <Panel
            id="cursor"
            title="光标设置"
            hint="控制 AI 光标的启动方式与最近任务记忆"
            className="scroll-mt-6"
          >
            <CursorSettingsPanel />
          </Panel>
        </SettingsGroup>

        <SettingsGroup
          icon={ShieldCheck}
          title="本机模式"
          description="停用外部 AI 与云端社交"
        >
          <Panel id="local-mode" className="scroll-mt-6">
            <LocalModePanel />
          </Panel>
        </SettingsGroup>

        <SettingsGroup
          icon={Cpu}
          title="模型与连接"
          description="模型来源、模型通道、本地模型与调度"
        >
        <EnginePanel>
        <Panel
          id="endpoints"
          title="模型通道"
          hint="文本与嵌入仅在来源选云端 API 时出现；图像、语音与视觉始终可用"
          className="scroll-mt-6"
        >
          <Segmented
            size="sm"
            value={activeChannel}
            onChange={setOpenChannel}
            options={visibleChannels.map((channel) => ({ value: channel.id, label: channel.title }))}
          />

          {visibleChannels.filter((channel) => channel.id === activeChannel).map((channel) => {
            const draft = drafts[channel.id];
            const preset = PRESETS[channel.id].find((item) => item.id === draft.preset);
            const defaultKey = health.providers?.[draft.preset];
            const serverReady = Boolean(defaultKey?.configured);
            const ready = channelReady({ endpoints, health }, channel.id) || serverReady;
            const clientReady = hasKey(draft);

            return (
              <div
                key={channel.id}
                id={`endpoint-panel-${channel.id}`}
                role="tabpanel"
                className="mt-5"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-small font-medium text-ink">{channel.title}</span>
                  <span className="min-w-0 truncate text-meta text-muted/80">
                    {preset?.label ?? '自定义'} · {draft.model || '未选择模型'}
                  </span>
                  <span className="ml-auto flex shrink-0 items-center gap-1.5 text-meta text-muted/80">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        ready ? 'bg-[#4d7a5c]' : 'bg-[rgb(var(--copper))]/70',
                      )}
                    />
                    {ready ? '已连接' : '未配置'}
                  </span>
                </div>
                <p className="mt-1 text-micro leading-relaxed text-muted/60">{channel.note}</p>
                {channel.id === 'text' || channel.id === 'embedding' ? (
                  <p className="text-micro leading-relaxed text-muted/60">
                    来源在上方「模型来源」切换；这里保存外部端点配置。
                  </p>
                ) : null}

                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-meta text-muted">服务商</label>
                    <ProviderSelect
                      channel={channel.id}
                      value={draft.preset}
                      onChange={(presetId) => applyPreset(channel.id, presetId)}
                    />
                    <ProviderNote channel={channel.id} presetId={draft.preset} />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-meta text-muted">模型</label>
                    <ModelPicker
                      key={`${channel.id}:${draft.preset}`}
                      models={preset?.models ?? []}
                      value={draft.model}
                      onChange={(model) => update(channel.id, { model })}
                      placeholder={preset?.models[0] ?? 'model-id'}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-meta text-muted">Base URL</label>
                    <Input
                      value={draft.baseUrl}
                      onChange={(event) => update(channel.id, { baseUrl: event.target.value })}
                      placeholder="https://api.example.com/v1"
                      className="h-9 font-mono text-small"
                      spellCheck={false}
                    />
                    <p className="mt-1 text-micro leading-relaxed text-muted/70">
                      只填到版本号为止，别带 {BASE_URL_SUFFIX[channel.id]} 这类路径。例：
                      <span className="font-mono"> {BASE_URL_EXAMPLES[channel.id]}</span>
                    </p>
                  </div>

                  {channel.id === 'text' ? (
                    <div>
                      <label className="mb-1.5 block text-meta text-muted">备用视觉模型（可选）</label>
                      <Input
                        value={draft.visionModel ?? ''}
                        onChange={(event) =>
                          update(channel.id, { visionModel: event.target.value })
                        }
                        placeholder="外部视觉通道不可用时使用；留空则用上方模型"
                        className="h-9 font-mono text-small"
                        spellCheck={false}
                      />
                      <p className="mt-1 text-micro leading-relaxed text-muted/70">
                        文本模型本身支持图片时可直接留空。
                      </p>
                    </div>
                  ) : null}

                  <SecretInput
                    value={draft.apiKey}
                    onChange={(value) => update(channel.id, { apiKey: value })}
                    defaultKey={defaultKey}
                  />
                </div>

                <div className="mt-3 flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => save(channel.id)}
                    disabled={!clientReady && draft.apiKey.length > 0}
                  >
                    <Check size={12} />
                    保存
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => test(channel.id)}
                    disabled={testing === channel.id || !ready}
                  >
                    {testing === channel.id ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : null}
                    测试
                  </Button>
                </div>
              </div>
            );
          })}

          <p className="mt-4 text-meta leading-relaxed text-muted/70">
            浏览器填写的 Key 只存在本机 IndexedDB；留空时由服务器默认 Key 代发。请求经 /api/chat 转发时密钥只存在于内存，不落盘、不写日志。
            每次转发都会校验目标地址；默认拒绝内网与回环地址，连接本机/内网模型需在 .env.local 设置 ALLOW_PRIVATE_UPSTREAM=1。
          </p>
        </Panel>
        </EnginePanel>

        <SchedulingCard />
        </SettingsGroup>

        <SettingsGroup
          icon={ShieldCheck}
          title="数据与隐私"
          description="密钥、记忆与浏览器本地数据"
        >
        <VaultPanel />

        <div className="space-y-5">
          <Panel
            id="memory"
            title="记忆"
            hint={`${memories.length} 条${pinnedCount > 0 ? ` · ${pinnedCount} 固定` : ''}`}
            className="scroll-mt-6"
          >
            <Switch
              checked={memoryEnabled}
              onChange={(next) => {
                setMemoryEnabled(next);
                void setMemoryPrefs({ enabled: next });
              }}
              label="记录创作记忆"
              description="把提纲、语气与作品摘要编码成本地向量，用于跨会话和长周期召回。"
            />

            <div className="mt-5">
              <div className="mb-2 text-small font-medium tracking-wide text-muted">检索深度</div>
              <Segmented
                size="sm"
                value={depth}
                onChange={(next) => {
                  setDepth(next);
                  void setMemoryPrefs({ depth: next });
                }}
                options={(['low', 'mid', 'high'] as MemoryDepth[]).map((value) => ({
                  value,
                  label: MEMORY_DEPTH_POLICY[value].label,
                }))}
              />
              <p className="mt-2 text-micro leading-relaxed text-muted/65">
                {MEMORY_DEPTH_POLICY[depth].description}。历史记忆都会保留，深度只影响召回片段数和注入上下文长度。
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <p className="max-w-[34ch] text-micro leading-relaxed text-muted/65">
                整理项目卡、会话卡和长期画像，并补齐缺失的资料摘要卡。
              </p>
              <Button
                variant="soft"
                size="sm"
                onClick={() => void organizeMemory()}
                disabled={organizing || backfilling}
              >
                {organizing ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
                整理记忆
              </Button>
            </div>

            {documents.length > 0 ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-control bg-[rgb(var(--sunken))]/45 px-2.5 py-2">
                <span className="text-meta text-muted/75">
                  资料 {documents.length} 篇 · 摘要卡{' '}
                  {documents.reduce((sum, doc) => sum + doc.cards, 0)} 张
                </span>
                {missingCards > 0 ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void backfillCards()}
                    disabled={backfilling}
                  >
                    {backfilling ? <Loader2 size={12} className="animate-spin" /> : null}
                    补齐摘要卡（{missingCards}）
                  </Button>
                ) : null}
              </div>
            ) : null}

            <div className="mt-5 max-h-[220px] space-y-2 overflow-y-auto pr-1">
              {memories.length === 0 ? (
                <p className="text-small text-muted/75">还没有记忆片段。</p>
              ) : (
                memories.map((memory) =>
                  editingMemoryId === memory.id ? (
                    <div
                      key={memory.id}
                      className="rounded-lg px-2.5 py-2 shadow-[var(--shadow-inset-sm)]"
                    >
                      <Textarea
                        value={editingMemoryText}
                        onChange={(event) => setEditingMemoryText(event.target.value)}
                        rows={3}
                        autoFocus
                        aria-label="编辑记忆内容"
                        className="min-h-[72px] text-small"
                      />
                      <div className="mt-2 flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={cancelEdit}>
                          取消
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => void saveEdit()}
                          disabled={savingEdit}
                        >
                          {savingEdit ? <Loader2 size={12} className="animate-spin" /> : null}
                          保存
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div
                      key={memory.id}
                      data-spotlight=""
                      className={cn(
                        'rounded-lg shadow-[var(--shadow-inset-sm)]',
                        memory.pinned && 'bg-[rgb(var(--copper)/0.08)]',
                      )}
                    >
                      <div className="flex items-start gap-2.5 px-2.5 py-2">
                        <span className="mt-[2px] shrink-0 text-micro text-[rgb(var(--copper))]/85">
                          {memoryKindLabel(memory)}
                        </span>
                        <button
                          type="button"
                          aria-expanded={expandedMemoryId === memory.id}
                          aria-controls={`memory-detail-${memory.id}`}
                          onClick={() => toggleMemory(memory.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="line-clamp-2 block text-small leading-relaxed text-ink/80">
                            {memory.text}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1 text-micro text-muted/45 transition-colors hover:text-muted">
                            <ChevronDown
                              size={10}
                              className={cn(
                                'transition-transform',
                                expandedMemoryId === memory.id && 'rotate-180',
                              )}
                            />
                            {expandedMemoryId === memory.id ? '收起' : '详情'}
                          </span>
                        </button>
                        <span className="shrink-0 text-micro text-muted/60">
                          {relativeTime(memory.createdAt)}
                        </span>
                        {!memory.source ? (
                          <button
                            type="button"
                            aria-label="编辑记忆"
                            onClick={() => startEdit(memory)}
                            className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-muted/50 transition-colors hover:bg-[rgb(var(--sunken))] hover:text-ink"
                          >
                            <Pencil size={11} />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          aria-label={memory.pinned ? '取消固定记忆' : '固定记忆'}
                          aria-pressed={Boolean(memory.pinned)}
                          onClick={async () => {
                            await setMemoryPinned(memory.id, !memory.pinned);
                            reloadMemories();
                          }}
                          className={cn(
                            'grid h-6 w-6 shrink-0 place-items-center rounded-md transition-colors',
                            memory.pinned
                              ? 'text-[rgb(var(--copper))] hover:bg-[rgb(var(--sunken))]'
                              : 'text-muted/50 hover:bg-[rgb(var(--sunken))] hover:text-ink',
                          )}
                        >
                          <Pin size={12} fill={memory.pinned ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await forget(memory.id);
                            if (expandedMemoryId === memory.id) setExpandedMemoryId(null);
                            reloadMemories();
                          }}
                          aria-label="删除记忆"
                          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-muted/50 transition-colors hover:bg-[rgb(var(--sunken))] hover:text-[#a24a3f]"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>

                      <InPlaceExpand
                        open={expandedMemoryId === memory.id}
                        id={`memory-detail-${memory.id}`}
                      >
                        <div className="border-t border-[rgb(var(--line))]/50 px-2.5 pb-2.5 pt-2">
                          <p className="whitespace-pre-wrap break-words text-small leading-relaxed text-ink/80">
                            {memory.text}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-micro text-muted/60">
                            <span>{memoryKindLabel(memory)}</span>
                            {memory.source?.docTitle ? (
                              <span>《{memory.source.docTitle}》</span>
                            ) : null}
                            {memory.pinned ? <span>已固定</span> : null}
                            <span>{new Date(memory.createdAt).toLocaleString('zh-CN')}</span>
                          </div>
                        </div>
                      </InPlaceExpand>
                      <SpotlightRing />
                    </div>
                  ),
                )
              )}
            </div>

            {memories.length > 0 ? (
              <button
                type="button"
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: '清空记忆',
                    description: '清空全部创作记忆？此操作不可撤销。',
                    confirmLabel: '清空',
                    danger: true,
                  });
                  if (!ok) return;
                  if (user) await forgetAll(user.id);
                  reloadMemories();
                  toast('记忆已清空', 'success');
                }}
                className="mt-3 text-meta text-muted transition-colors hover:text-[#a24a3f]"
              >
                清空全部记忆
              </button>
            ) : null}
          </Panel>

          <Panel id="data" title="本地数据" hint="备份、恢复与空间清理" className="scroll-mt-6">
            <div className="space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-meta text-muted">已用空间</span>
                <span className="font-mono text-meta text-ink/75">
                  {usage ? `${formatBytes(usage.used)} / ${formatBytes(usage.quota)}` : '读取中'}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full shadow-[var(--shadow-inset-sm)]">
                <div
                  className="h-full rounded-full bg-[rgb(var(--accent))]/45"
                  style={{
                    width: usage && usage.quota ? `${Math.min((usage.used / usage.quota) * 100, 100)}%` : '0%',
                  }}
                />
              </div>
              <p className="text-micro leading-relaxed text-muted/65">
                作品、记忆、访客身份与端点配置都在这块空间里。清理浏览器数据会一并删除，建议先导出备份。
              </p>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <Button variant="soft" size="sm" onClick={exportAll}>
                <Download size={12} />
                导出备份
              </Button>
              <Button
                variant="soft"
                size="sm"
                onClick={() => {
                  setImportPreview(null);
                  setImportOpen(true);
                }}
              >
                <Upload size={12} />
                导入备份
              </Button>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setWipeOpen(true)}
              className="mt-2 w-full text-[#8c3b32]"
            >
              <Trash2 size={12} />
              清空数据
            </Button>

            <div className="mt-5 rounded-lg px-3 py-2.5 shadow-[var(--shadow-inset-sm)]">
              <div className="flex items-center gap-2 text-meta text-muted">
                <KeyRound size={12} />
                账户：
                <span className="font-mono text-micro text-ink/70">
                  {user?.guest ? '访客（临时）' : user?.email || '未登录'}
                </span>
              </div>
            </div>
          </Panel>
        </div>
        </SettingsGroup>

        <SettingsGroup
          icon={Gauge}
          title="性能与诊断"
          description="运行时、缓存与外部请求"
        >
          <Panel
            id="performance"
            title="本机性能"
            hint="浏览器内推理、模型缓存与存储的实时状态"
            className="scroll-mt-6"
          >
            <RuntimePanel />
          </Panel>
          <Panel
            id="network"
            title="网络记录"
            hint="本机 HTTP 请求的域名、路径与状态"
            className="scroll-mt-6"
          >
            <NetworkLedgerPanel />
          </Panel>
        </SettingsGroup>

        <SettingsGroup
          icon={Info}
          title="系统"
          description="版本与能力边界"
        >
        <Panel
          id="install"
          title="安装与分享"
          hint="PWA · 离线启动 · 系统分享目标"
          className="scroll-mt-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="max-w-[54ch] text-meta leading-relaxed text-muted/75">
              安装后可以从桌面离线打开工作台；系统分享面板分享的文字或链接会直接进入文本创作。
            </p>
            <PwaInstallButton />
          </div>
        </Panel>
        <Panel
          id="about"
          title="关于"
          hint={`v${process.env.NEXT_PUBLIC_APP_VERSION ?? '0.3'} · 本地优先`}
          className="scroll-mt-6"
        >
          <div className="space-y-2.5">
            <button
              type="button"
              aria-expanded={changelogOpen}
              aria-controls="settings-changelog"
              onClick={() => setChangelogOpen((open) => !open)}
              className="flex w-full items-center gap-3 rounded-control border border-white/55 bg-white/30 px-4 py-3 text-left text-ink transition-colors hover:bg-white/45"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[rgb(var(--sunken))] text-[rgb(var(--copper))]">
                <History size={14} strokeWidth={1.7} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-small font-medium">更新日志</span>
                <span className="mt-0.5 block text-meta text-muted/70">
                  v{latestChangelogVersion()} · 最近更新
                </span>
              </span>
              <ChevronDown
                size={14}
                className={cn(
                  'shrink-0 text-muted transition-transform duration-300 ease-weave',
                  changelogOpen && 'rotate-180',
                )}
              />
            </button>
            <InPlaceExpand open={changelogOpen} id="settings-changelog">
              <ol className="space-y-2.5 pt-1">
                {CHANGELOG.map((entry) => (
                  <li
                    key={entry.version}
                    className="rounded-control border border-white/45 bg-white/20 p-3.5"
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-small font-medium text-ink">
                        v{entry.version}
                      </span>
                      <span className="text-meta text-muted/60">{entry.date}</span>
                    </div>
                    <ul className="mt-2 space-y-1.5">
                      {entry.items.map((item) => (
                        <li key={item.text} className="flex gap-2 text-meta leading-relaxed text-muted">
                          <span
                            className={cn(
                              'mt-0.5 shrink-0 rounded-full px-1.5 py-0.5 text-micro leading-none',
                              item.kind === 'new'
                                ? 'bg-[rgb(var(--accent))]/12 text-[rgb(var(--accent))]'
                                : item.kind === 'fix'
                                  ? 'bg-[#b4453a]/10 text-[#a24a3f]'
                                  : 'bg-[rgb(var(--sunken))] text-muted',
                            )}
                          >
                            {item.kind === 'new' ? '新增' : item.kind === 'fix' ? '修复' : '重构'}
                          </span>
                          <span>{item.text}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </InPlaceExpand>
          </div>
        </Panel>
        </SettingsGroup>
        </div>
      </div>

      <Dialog
        open={importOpen}
        onClose={closeImportDialog}
        title="导入本地备份"
        description="先选择文件预览内容，再决定合并或替换。账号密码、API Key 和云端社交数据不在备份里，恢复后需要重新填写 Key。"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['merge', '合并导入', '保留现有数据；同一条记录会被备份覆盖。'],
                ['replace', '替换导入', '先清空本机数据，再完整恢复备份。'],
              ] as const
            ).map(([mode, label, hint]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={importMode === mode}
                disabled={importing}
                onClick={() => setImportMode(mode)}
                className={cn(
                  'rounded-control border px-3 py-2.5 text-left transition-colors',
                  importMode === mode
                    ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent))]/10'
                    : 'border-[rgb(var(--line))]/70 hover:bg-[rgb(var(--sunken))]/40',
                )}
              >
                <span className="block text-small font-medium text-ink">{label}</span>
                <span className="mt-1 block text-micro leading-relaxed text-muted/70">{hint}</span>
              </button>
            ))}
          </div>

          {importPreview ? (
            <div className="rounded-control border border-white/55 bg-white/30 px-4 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-small font-medium text-ink">
                    {importPreview.file.name}
                  </p>
                  <p className="mt-0.5 text-meta text-muted/65">
                    {formatBytes(importPreview.file.size)} · 导出时间{' '}
                    {new Date(importPreview.summary.exportedAt).toLocaleString('zh-CN', {
                      year: 'numeric',
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => importInputRef.current?.click()}
                  className="text-meta text-[rgb(var(--accent))] hover:underline disabled:opacity-45"
                >
                  重新选择
                </button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  ['作品', importPreview.summary.projects],
                  ['对话', importPreview.summary.chats],
                  ['素材', importPreview.summary.assets],
                  ['记忆', importPreview.summary.memories],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-white/45 bg-white/25 px-2.5 py-2">
                    <div className="text-large font-medium text-ink">{value}</div>
                    <div className="mt-0.5 text-micro text-muted/65">{label}</div>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-micro leading-relaxed text-muted/65">
                历史版本 {importPreview.summary.versions} 个 · 外部端点 {importPreview.summary.providers} 个 ·
                本机身份 {importPreview.summary.account} 个
              </p>
            </div>
          ) : null}

          <div className="flex items-start gap-3 rounded-lg bg-[#f3e2df] px-3.5 py-3 text-meta leading-relaxed text-[#8c3b32]">
            <TriangleAlert size={14} className="mt-0.5 shrink-0" />
            {importMode === 'replace'
              ? '替换模式会清空当前浏览器里的全部本地数据；建议先导出当前备份。导入完成后页面会刷新。'
              : '合并模式不会清空现有数据；同 ID 的记录将与备份合并。导入完成后页面会刷新。'}
          </div>

          <div className="mt-5 flex gap-2">
            <Button
              variant="ghost"
              size="md"
              className="flex-1"
              disabled={importing}
              onClick={closeImportDialog}
            >
              取消
            </Button>
            <Button
              variant="primary"
              size="md"
              className="flex-1"
              disabled={importing}
              onClick={() => {
                if (importPreview) void importFromFile();
                else importInputRef.current?.click();
              }}
            >
              {importPreview ? <Check size={13} /> : <Upload size={13} />}
              {importing
                ? '正在恢复…'
                : importPreview
                  ? importMode === 'replace'
                    ? '确认替换导入'
                    : '确认合并导入'
                  : '选择备份文件'}
            </Button>
          </div>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void prepareImport(file);
            }}
          />
        </div>
      </Dialog>

      <Dialog
        open={wipeOpen}
        onClose={() => setWipeOpen(false)}
        title="清空本地数据"
        description="这一步会删除本地作品、未保存草稿、记忆、光标记忆、光标模式、界面偏好、访客记录与端点配置，无法撤销；不会删除云端账号与社交数据。"
      >
        <div className="flex items-start gap-3 rounded-lg bg-[#f3e2df] px-3.5 py-3 text-meta leading-relaxed text-[#8c3b32]">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          如果还没有导出备份，建议先返回上一页点「导出备份」。
        </div>

        <div className="mt-5 flex gap-2">
          <Button variant="ghost" size="md" className="flex-1" onClick={() => setWipeOpen(false)}>
            取消
          </Button>
          <Button
            variant="primary"
            size="md"
            className="flex-1 bg-[#8c3b32] hover:bg-[#7d332b]"
            onClick={wipe}
          >
            确认清空
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function SettingsGroup({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <header className="flex items-center gap-2.5 px-1">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-[rgb(var(--line))]/70 bg-white/40 text-[rgb(var(--copper))] shadow-[var(--shadow-inset-sm)]">
          <Icon size={12} strokeWidth={1.8} />
        </span>
        <h2 className="text-section font-medium tracking-wide text-ink/85">{title}</h2>
        <span className="hidden text-meta text-muted/65 sm:inline">{description}</span>
        <span className="h-px min-w-4 flex-1 bg-[rgb(var(--line))]/50" />
      </header>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function SecretInput({
  value,
  onChange,
  defaultKey,
}: {
  value: string;
  onChange: (next: string) => void;
  defaultKey?: ProviderKeyStatus;
}) {
  const [visible, setVisible] = useState(false);
  const configured = Boolean(defaultKey?.configured);
  const hasValue = value.trim().length > 0;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label className="block text-meta text-muted">API Key</label>
        {configured ? (
          <span className="rounded-full border border-[rgb(var(--accent))]/30 bg-[rgb(var(--accent))]/8 px-1.5 py-0.5 text-micro text-[rgb(var(--accent))]">
            {defaultKey?.openSource ? '默认开源 Key' : '服务器默认 Key'}
          </span>
        ) : null}
      </div>
      <div className="relative">
        <Input
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={configured ? '留空使用服务器默认 Key' : 'sk-...'}
          className="h-9 pr-9 font-mono text-meta"
          spellCheck={false}
          autoComplete="off"
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? '隐藏密钥' : '显示密钥'}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted/60 transition-colors hover:text-ink"
        >
          {visible ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
      </div>
      {defaultKey?.env.length ? (
        <p className="mt-1 text-micro leading-relaxed text-muted/65">
          {configured
            ? hasValue
              ? '服务器默认 Key 已配置；当前使用本机填写的 Key。'
              : `服务器默认 Key 已配置（${defaultKey.source}）；留空即可使用。`
            : hasValue
              ? '已填写本机 API Key；点击保存后生效。'
              : '未配置服务器默认 Key；直接填写上方 API Key 后保存即可使用。'}
        </p>
      ) : null}
    </div>
  );
}
