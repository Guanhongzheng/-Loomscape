'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Mic, MicOff } from 'lucide-react';
import { useEndpoints, channelReady } from '@/lib/endpoint-store';
import { useAuth } from '@/lib/auth';
import { authFetch } from '@/lib/auth-fetch';
import { useStudioTitle } from '@/lib/studio-title';
import { clamp, isVisibleElement } from '@/lib/cursor/dom';
import { CURSOR_PATH } from '@/lib/cursor/pointer-path';
import { createShakeGate } from '@/lib/cursor/shake-gate';
import { describeCursorPlan, sanitiseCursorPlan, type CursorAction } from '@/lib/cursor/actions';
import { runCursorActions, type CursorExecutionContext } from '@/lib/cursor/registry';
import { GEMMA_CURSOR_MODEL_ID, loadCursorGemma, planWithCursorModel } from '@/lib/cursor/home-model';
import { localPlanFor } from '@/lib/cursor/local-plan';
import { matchCursorCommand, quickCursorCommands } from '@/lib/cursor/commands';
import {
  CURSOR_MODE_EVENT,
  readCursorModePreference,
  writeCursorModePreference,
  type CursorModePreference,
} from '@/lib/cursor/prefs';
import {
  cursorMemoryCount,
  cursorMemoryLines,
  readCursorMemory,
  rememberCursorAction,
  rememberCursorTask,
  type CursorMemoryEntry,
} from '@/lib/cursor/memory';
import {
  CURSOR_CONTEXT_ACTIONS,
  buildContextActionRequest,
  contextActionIds,
  isCursorTextAction,
  parseContextIntent,
  parseStoryboardPanels,
  type CursorContextActionId,
  type CursorTextActionId,
} from '@/lib/cursor/context-actions';
import {
  applyTargetText,
  buildChartFromTable,
  buildContextBlock,
  canApplyInline,
  contextSummary,
  readFocusedTarget,
  readRegionTarget,
  readSpecificTargetAtCoordinates,
  readTargetAtPoint,
  targetCapabilities,
  targetKindLabel,
  undoTargetText,
  type CursorTarget,
  type CursorTextUndo,
} from '@/lib/cursor/context';
import {
  notifyCursorHandoff,
  writeCursorHandoff,
  type CursorHandoffImage,
  type CursorHandoffTab,
} from '@/lib/cursor/handoff';
import { streamLocal } from '@/lib/local-runtime';
import {
  saveChartResult,
  saveStoryResult,
  saveTargetAsMaterial,
  saveTextResult,
} from '@/lib/cursor/materials';
import { projectToTarget } from '@/lib/cursor/project-target';
import { cursorPlanRoute } from '@/lib/cursor/model-route';
import {
  clickPageControl,
  collectPageControls,
  fillPageControl,
  selectPageControl,
} from '@/lib/cursor/page-actions';
import { listRecentProjects } from '@/lib/projects';
import { PALETTES, paletteById } from '@/lib/palette';
import { usePalette } from '@/lib/palette-store';
import { findModel, useEngines, useModelRuntime } from '@/lib/engines';
import { CursorActionPreview, previewCopyText, type CursorPreview } from './action-preview';
import { CursorAuthGate } from './auth-gate';
import { CursorContextDesk } from './context-desk';
import { CursorCommandPalette } from './command-palette';
import { CursorModelControl } from './model-control';
import { AuthDialog } from '@/components/intro/auth-dialog';

type Shape = 'arrow' | 'text' | 'hand';
type Activity = 'idle' | 'planning' | 'executing' | 'success' | 'error';

type Anchor = { x: number; y: number };

type SpeechEventLike = {
  resultIndex?: number;
  results?: ArrayLike<{
    isFinal?: boolean;
    0?: { transcript?: string };
  }>;
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function speechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

function isEditable(target: EventTarget | null) {
  return target instanceof Element
    ? Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
    : false;
}

function findTextTarget(raw: string): HTMLElement | null {
  const query = raw.replace(/^["'“”]+|["'“”]+$/g, '').trim().toLowerCase();
  if (!query) return null;
  const inViewport = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    return rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
  };
  const titleCandidates = Array.from(document.querySelectorAll<HTMLElement>('h1, h2')).filter(isVisibleElement);
  if (query === '标题') {
    return titleCandidates.find(inViewport) || null;
  }
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      'h1, h2, h3, [data-cursor-target], a, button, [role="button"], label, input, textarea',
    ),
  ).filter(isVisibleElement);
  const match = (element: HTMLElement) => {
    const haystack = [
      element.getAttribute('data-cursor-label'),
      element.getAttribute('aria-label'),
      element.getAttribute('placeholder'),
      element.innerText,
      element.textContent,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  };
  return candidates.find((element) => inViewport(element) && match(element)) || candidates.find(match) || null;
}

function pageContext() {
  const headings = Array.from(document.querySelectorAll<HTMLElement>('h1, h2, h3'))
    .filter(isVisibleElement)
    .slice(0, 12)
    .map((element) => element.innerText.replace(/\s+/g, ' ').trim().slice(0, 100));
  const controls = collectPageControls(80).map(({ id, label, role }) => ({
    id,
    label,
    role,
  }));
  return {
    path: `${window.location.pathname}${window.location.search}`,
    title: document.title,
    headings,
    controls,
  };
}

function fillPromptValue(value: string): boolean {
  const field =
    document.querySelector<HTMLTextAreaElement>('[data-cursor-id="create.prompt"]') ||
    document.querySelector<HTMLTextAreaElement>('textarea');
  if (!field) return false;
  field.focus({ preventScroll: true });
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(field, value);
  else field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

export function CursorMode() {
  const router = useRouter();
  const pathname = usePathname();
  const authUser = useAuth((state) => state.user);
  const authReady = useAuth((state) => state.ready);
  const hasIdentity = Boolean(authUser);
  const [enabled, setEnabled] = useState(false);
  const [finePointer, setFinePointer] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [positioned, setPositioned] = useState(false);
  const [anchor, setAnchor] = useState<Anchor>({ x: 0, y: 0 });
  const [menuPos, setMenuPos] = useState({ left: 0, top: 0 });
  const [draggingMenu, setDraggingMenu] = useState(false);
  const [shape, setShape] = useState<Shape>('arrow');
  const [activity, setActivity] = useState<Activity>('idle');
  const [stepProgress, setStepProgress] = useState<{ done: number; total: number } | null>(null);
  const [status, setStatus] = useState('');
  const [statusTone, setStatusTone] = useState('');
  const [apiReady, setApiReady] = useState(false);
  const [memoryCount, setMemoryCount] = useState(0);
  const [toast, setToast] = useState('');
  const [hint, setHint] = useState(false);
  const [cursorModelLoading, setCursorModelLoading] = useState(false);
  const [shakeReady, setShakeReady] = useState(false);
  const [currentTarget, setCurrentTarget] = useState<CursorTarget | null>(null);
  const [pinnedTargets, setPinnedTargets] = useState<CursorTarget[]>([]);
  const [recentTasks, setRecentTasks] = useState<CursorMemoryEntry[]>([]);
  const [recentProjects, setRecentProjects] = useState<CursorTarget[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [preview, setPreview] = useState<CursorPreview | null>(null);
  const [undoState, setUndoState] = useState<CursorTextUndo | null>(null);
  const [listening, setListening] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [command, setCommand] = useState('');
  const [pressing, setPressing] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);
  const pressTimer = useRef(0);

  /** A click has to look pressed: shrink for ~90ms and throw one ripple. */
  const pulse = useCallback(() => {
    setPressing(true);
    setPulseKey((key) => key + 1);
    window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => setPressing(false), 130);
  }, []);

  useEffect(() => () => window.clearTimeout(pressTimer.current), []);

  const pageTitle = useStudioTitle((state) => state.title);
  const paletteId = usePalette((state) => state.id);
  const setPalette = usePalette((state) => state.setPalette);
  const activePalette = paletteById(paletteId);
  const enginePrefs = useEngines((state) => state.prefs);
  const textEndpointModel = useEndpoints((state) => state.endpoints.text.model);
  const textResidentId = useModelRuntime(
    (state) => state.residents.find((row) => row.task === 'text')?.modelId ?? '',
  );
  const preferredState = useModelRuntime((state) => state.models[enginePrefs.textModelId]?.state);
  const gemmaState = useModelRuntime((state) => state.models[GEMMA_CURSOR_MODEL_ID]?.state);
  const preferredModel = findModel(enginePrefs.textModelId);
  const readyModel = textResidentId
    ? findModel(textResidentId)
    : preferredState === 'ready'
      ? preferredModel
      : gemmaState === 'ready'
        ? findModel(GEMMA_CURSOR_MODEL_ID)
        : null;
  const apiModelLabel = textEndpointModel || '云端模型';
  const localModelLabel = readyModel?.label ?? '本地模型未就绪';
  const modelLabel =
    enginePrefs.textMode === 'api'
      ? apiReady
        ? apiModelLabel
        : readyModel
          ? localModelLabel
          : '本地理解'
      : readyModel
        ? localModelLabel
        : apiReady
          ? apiModelLabel
          : '本地理解';
  const canLoadCursorModel = !readyModel && !apiReady;
  const cursorModelBusy = cursorModelLoading || gemmaState === 'downloading';
  const actionTargets =
    pinnedTargets.length > 0 ? pinnedTargets : currentTarget ? [currentTarget] : [];
  const actionCapabilities = targetCapabilities(actionTargets);
  const availableContextActions: CursorContextActionId[] =
    actionTargets.length > 0
      ? contextActionIds({
          hasText: actionCapabilities.hasText,
          hasImage: actionCapabilities.hasImage,
          imageCount: actionCapabilities.imageCount,
          hasTable: actionCapabilities.hasTable,
          multiple: actionCapabilities.multiple,
        })
      : [];
  const quickCommands = quickCursorCommands(pathname || '/');
  const targetLabel =
    actionCapabilities.flat.length === 0
      ? '等待选择目标'
      : actionCapabilities.flat.length === 1
        ? `${targetKindLabel(actionCapabilities.flat[0].kind)} · ${actionCapabilities.flat[0].label}`
        : `${actionCapabilities.flat.length} 个目标`;

  const cursorRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const selectionRectRef = useRef<HTMLDivElement>(null);
  const previewAbortRef = useRef<AbortController | null>(null);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const dispatchRef = useRef<((text: string) => void) | null>(null);
  const selectionModeRef = useRef(false);
  const selectionBaselineRef = useRef(0);
  const selectionPreviousTargetRef = useRef<CursorTarget | null>(null);
  const selectionDragRef = useRef<Anchor | null>(null);
  const lastSelectionPointRef = useRef<Anchor>({ x: 0, y: 0 });
  const previewOpenRef = useRef(false);
  const loginOpenRef = useRef(false);
  const hasIdentityRef = useRef(false);
  const pointRef = useRef<Anchor>({ x: 0, y: 0 });
  const enabledRef = useRef(false);
  const cursorModelLoadingRef = useRef(false);
  const menuOpenRef = useRef(false);
  const paletteOpenRef = useRef(false);
  const selectedRef = useRef<HTMLElement | null>(null);
  const shakeRef = useRef(
    createShakeGate({
      onArmed: () => setShakeReady(true),
      onDisarmed: () => setShakeReady(false),
    }),
  );
  const shapeRef = useRef<Shape>('arrow');
  const menuDragRef = useRef<{ dx: number; dy: number; id: number } | null>(null);
  const menuMovedRef = useRef(false);
  const menuPosRef = useRef({ left: 0, top: 0 });
  const lastMoveRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastPointerAtRef = useRef(0);
  const settleTimerRef = useRef(0);
  const hintTimerRef = useRef(0);
  const toastTimerRef = useRef(0);
  const highlightTimerRef = useRef(0);
  const activityTimerRef = useRef(0);

  const markActivity = useCallback((next: Activity, resetAfter = 0) => {
    window.clearTimeout(activityTimerRef.current);
    setActivity(next);
    if (next !== 'executing' && next !== 'success') setStepProgress(null);
    if (resetAfter > 0) {
      activityTimerRef.current = window.setTimeout(() => {
        setActivity('idle');
        setStepProgress(null);
      }, resetAfter);
    }
  }, []);

  useEffect(() => {
    if (!useEngines.getState().loaded) void useEngines.getState().load();
  }, []);

  useEffect(() => {
    if (!useAuth.getState().ready) void useAuth.getState().hydrate();
  }, []);

  useEffect(() => {
    loginOpenRef.current = loginOpen;
    hasIdentityRef.current = hasIdentity;
  }, [loginOpen, hasIdentity]);

  useEffect(() => {
    if (hasIdentity) return;
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    try {
      speechRef.current?.stop();
    } catch {
      // already ended
    }
    speechRef.current = null;
    selectionModeRef.current = false;
    selectionDragRef.current = null;
    selectionPreviousTargetRef.current = null;
    setListening(false);
    setLoginOpen(false);
    setPreview(null);
    setCurrentTarget(null);
    setPinnedTargets([]);
    setRecentTasks([]);
    setRecentProjects([]);
    setMemoryCount(0);
    setUndoState(null);
    setSelectionMode(false);
    if (selectionRectRef.current) selectionRectRef.current.style.display = 'none';
  }, [hasIdentity]);

  useEffect(() => {
    const fine = window.matchMedia('(pointer: fine)').matches;
    const preference = readCursorModePreference();
    const next = preference === 'off' ? false : preference === 'ai' ? true : fine;
    setFinePointer(fine);
    setEnabled(next);
    enabledRef.current = next;
    const initial = { x: window.innerWidth * 0.55, y: window.innerHeight * 0.52 };
    pointRef.current = initial;
  }, []);

  const showStatus = useCallback((text: string, tone = '') => {
    setStatus(text);
    setStatusTone(tone);
  }, []);

  useEffect(() => {
    enabledRef.current = enabled;
    menuOpenRef.current = menuOpen;
    paletteOpenRef.current = paletteOpen;
  }, [enabled, menuOpen, paletteOpen]);

  const clearHighlight = useCallback(() => {
    window.clearTimeout(highlightTimerRef.current);
    selectedRef.current = null;
    highlightRef.current?.classList.remove('is-visible');
  }, []);

  const closeMenu = useCallback(() => {
    menuOpenRef.current = false;
    menuDragRef.current = null;
    menuMovedRef.current = false;
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    try {
      speechRef.current?.stop();
    } catch {
      // already ended
    }
    speechRef.current = null;
    setListening(false);
    setPreview(null);
    setLoginOpen(false);
    setDraggingMenu(false);
    setMenuOpen(false);
    setPositioned(false);
    shakeRef.current.reset();
  }, []);

  const beginMenuDrag = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button, input, a')) return;
    const menu = menuRef.current;
    if (!menu) return;
    const rect = menu.getBoundingClientRect();
    menuDragRef.current = {
      dx: event.clientX - rect.left,
      dy: event.clientY - rect.top,
      id: event.pointerId,
    };
    setDraggingMenu(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }, []);

  const moveMenuDrag = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = menuDragRef.current;
    const menu = menuRef.current;
    if (!drag || !menu || drag.id !== event.pointerId) return;
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const next = {
      left: clamp(event.clientX - drag.dx, 8, Math.max(8, window.innerWidth - width - 8)),
      top: clamp(event.clientY - drag.dy, 8, Math.max(8, window.innerHeight - height - 8)),
    };
    menuMovedRef.current = true;
    menuPosRef.current = next;
    setMenuPos(next);
  }, []);

  const endMenuDrag = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (menuDragRef.current?.id !== event.pointerId) return;
    menuDragRef.current = null;
    setDraggingMenu(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  const openMenuAt = useCallback(
    (x: number, y: number, captureTarget = true, targetOverride: CursorTarget | null = null) => {
      // Capture before the composer can take focus: a text selection in an
      // input or in the page is only reliably readable at this moment. The
      // keyboard path can pass the focused control explicitly.
      if (targetOverride) setCurrentTarget(targetOverride);
      else if (captureTarget) setCurrentTarget(readTargetAtPoint(x, y));
      setRecentTasks(hasIdentityRef.current ? readCursorMemory().slice(0, 3) : []);
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
      setPreview(null);
      setAnchor({ x, y });
      menuMovedRef.current = false;
      setMenuOpen(true);
      menuOpenRef.current = true;
      setPositioned(false);
      showStatus('');
      shakeRef.current.reset();
      setHint(false);
    },
    [showStatus],
  );

  const disableMode = useCallback(() => {
    setEnabled(false);
    enabledRef.current = false;
    writeCursorModePreference('off');
    closeMenu();
    clearHighlight();
    setHint(false);
  }, [clearHighlight, closeMenu]);

  const enableMode = useCallback(() => {
    if (!finePointer) {
      openMenuAt(window.innerWidth - 390, window.innerHeight - 260);
      return;
    }
    setEnabled(true);
    enabledRef.current = true;
    writeCursorModePreference('ai');
    setHint(true);
  }, [finePointer, openMenuAt]);

  useEffect(() => {
    const onModeChange = (event: Event) => {
      const mode = (event as CustomEvent<CursorModePreference>).detail;
      if (mode === 'off') {
        if (enabledRef.current) disableMode();
        return;
      }
      if (mode === 'ai') {
        if (!enabledRef.current) enableMode();
        return;
      }
      const fine = window.matchMedia('(pointer: fine)').matches;
      setFinePointer(fine);
      setEnabled(fine);
      enabledRef.current = fine;
      if (fine) {
        setHint(true);
      } else {
        closeMenu();
        clearHighlight();
        setHint(false);
      }
    };
    window.addEventListener(CURSOR_MODE_EVENT, onModeChange);
    return () => window.removeEventListener(CURSOR_MODE_EVENT, onModeChange);
  }, [clearHighlight, closeMenu, disableMode, enableMode]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 2200);
  }, []);

  const addPinnedTarget = useCallback((target: CursorTarget) => {
    setPinnedTargets((rows) =>
      rows.some((row) => row.id === target.id) ? rows : [...rows, target].slice(0, 8),
    );
  }, []);

  const removePinnedTarget = useCallback((id: string) => {
    setPinnedTargets((rows) => rows.filter((row) => row.id !== id));
  }, []);

  const clearPinnedTargets = useCallback(() => {
    setPinnedTargets([]);
  }, []);

  const togglePinCurrent = useCallback(() => {
    const target = currentTarget;
    if (!target) return;
    setPinnedTargets((rows) =>
      rows.some((row) => row.id === target.id)
        ? rows.filter((row) => row.id !== target.id)
        : [...rows, target].slice(0, 8),
    );
  }, [currentTarget]);

  const beginSelectionMode = useCallback(() => {
    if (!hasIdentityRef.current) {
      const point = pointRef.current;
      openMenuAt(
        point.x || window.innerWidth * 0.55,
        point.y || window.innerHeight * 0.52,
      );
      return;
    }
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    selectionBaselineRef.current = pinnedTargets.length;
    selectionPreviousTargetRef.current = currentTarget;
    selectionModeRef.current = true;
    selectionDragRef.current = null;
    setCurrentTarget(null);
    setSelectionMode(true);
    closeMenu();
    showToast('点击元素或拖框选择对象，按 Esc 取消');
  }, [closeMenu, currentTarget, openMenuAt, pinnedTargets.length, showToast]);

  const finishSelectionMode = useCallback(
    (restore: boolean) => {
      selectionModeRef.current = false;
      selectionDragRef.current = null;
      if (selectionRectRef.current) selectionRectRef.current.style.display = 'none';
      if (restore) {
        setPinnedTargets((rows) => rows.slice(0, selectionBaselineRef.current));
      }
      setSelectionMode(false);
      const point = lastSelectionPointRef.current;
      setCurrentTarget(restore ? selectionPreviousTargetRef.current : null);
      selectionPreviousTargetRef.current = null;
      openMenuAt(
        point.x || pointRef.current.x || window.innerWidth * 0.55,
        point.y || pointRef.current.y || window.innerHeight * 0.52,
        false,
      );
    },
    [openMenuAt],
  );

  const loadCursorModel = useCallback(
    async (announce = true) => {
      if (cursorModelLoadingRef.current) return;
      cursorModelLoadingRef.current = true;
      setCursorModelLoading(true);
      try {
        const result = await loadCursorGemma((stage) => {
          if (announce) showStatus(stage);
        });
        if (result === 'unsupported') {
          const message = '当前设备不支持本地光标模型（需要 WebGPU），仍可用本地指令。';
          if (announce) showStatus(message, 'error');
          else showToast(message);
        } else if (result === 'failed') {
          const message = '光标模型加载失败，仍可用本地指令。';
          if (announce) showStatus(message, 'error');
          else showToast(message);
        } else if (result === 'ready' || result === 'already') {
          if (announce) showStatus('光标模型已就绪。');
        } else if (announce) {
          showStatus('当前环境没有加载光标模型。', 'error');
        }
      } catch {
        if (announce) showStatus('光标模型加载失败，仍可用本地指令。', 'error');
      } finally {
        cursorModelLoadingRef.current = false;
        setCursorModelLoading(false);
      }
    },
    [showStatus, showToast],
  );

  const materialOwner = () => useAuth.getState().user?.id ?? 'local';

  const refreshRecentProjects = () => {
    const owner = materialOwner();
    void listRecentProjects(owner, undefined, 2)
      .then((rows) => setRecentProjects(rows.map(projectToTarget)))
      .catch(() => undefined);
  };

  const selectRecentProject = (target: CursorTarget) => {
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    setPreview(null);
    setCurrentTarget(target);
    setPinnedTargets([]);
    showToast('已把作品作为上下文');
  };

  const recordContextAction = (
    action: CursorContextActionId,
    targets: CursorTarget[],
    instruction = '',
  ) => {
    const label = CURSOR_CONTEXT_ACTIONS[action].label;
    const targetLabel = contextSummary(targets).slice(0, 80);
    const task = `${label}${instruction ? `：${instruction}` : ''}${
      targetLabel ? `（${targetLabel}）` : ''
    }`.slice(0, 220);
    rememberCursorAction(task, [action], `${window.location.pathname}${window.location.search}`);
    setRecentTasks(readCursorMemory().slice(0, 3));
    setMemoryCount(cursorMemoryCount());
  };

  const updateCapturedTarget = useCallback((targetId: string, text: string) => {
    const next = {
      text,
      snippet: text.replace(/\s+/g, ' ').trim().slice(0, 110),
      range: undefined,
      domRange: undefined,
    };
    setCurrentTarget((row) => (row && row.id === targetId ? { ...row, ...next } : row));
    setPinnedTargets((rows) =>
      rows.map((row) => (row.id === targetId ? { ...row, ...next } : row)),
    );
  }, []);

  const generateContextText = async (
    action: CursorTextActionId,
    context: string,
    instruction: string,
    signal: AbortSignal,
  ): Promise<{ text: string; engine: string }> => {
    const prefs = useEngines.getState().prefs;
    if (prefs.textMode === 'local') {
      if (!useEngines.getState().loaded) await useEngines.getState().load();
      const model = findModel(useEngines.getState().prefs.textModelId);
      if (!model || model.task !== 'text') {
        throw new Error('还没有可用的本地文本模型：在 AI 光标里选择模型加载，或到设置里选择模型。');
      }
      const spec = buildContextActionRequest(action, context.slice(0, 2200), instruction);
      const text = await streamLocal({
        model,
        source: useEngines.getState().prefs.source,
        backendPreference: useEngines.getState().prefs.backend,
        precision: useEngines.getState().prefs.gpuPrecision,
        system: spec.system,
        turns: [{ role: 'user', content: spec.prompt }],
        maxTokens: Math.min(spec.maxTokens, 240),
        temperature: spec.temperature,
        signal,
        onToken: () => undefined,
      });
      const clean = text.trim();
      if (!clean) throw new Error('本地模型没有返回内容。');
      return { text: clean, engine: `本地 · ${model.label}` };
    }

    const store = useEndpoints.getState();
    if (!store.loaded) await store.load();
    const ready = useEndpoints.getState();
    if (!channelReady(ready, 'text')) {
      throw new Error('还没有可用的文本模型：在 AI 光标里选择模型加载，或在设置里连接文本端点。');
    }
    const endpoint = ready.endpoints.text;
    if (!endpoint?.baseUrl || !endpoint.model) {
      throw new Error('还没有可用的文本模型：在 AI 光标里选择模型加载，或在设置里连接文本端点。');
    }
    const response = await authFetch('/api/cursor/transform', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action,
        context,
        instruction,
        baseUrl: endpoint.baseUrl,
        apiKey: endpoint.apiKey,
        model: endpoint.model,
        wire: endpoint.shape,
      }),
      signal,
    });
    const data = (await response.json().catch(() => ({}))) as { text?: string; error?: string };
    if (!response.ok) throw new Error(data.error || `模型请求失败（${response.status}）`);
    const clean = typeof data.text === 'string' ? data.text.trim() : '';
    if (!clean) throw new Error('模型没有返回内容。');
    return { text: clean, engine: `云端 · ${endpoint.model}` };
  };

  const buildImagePrompt = (targets: CursorTarget[]) => {
    const body = targets
      .map((target) => target.text.trim())
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 1200);
    return `根据以下内容创作一张画面，突出主体、环境和氛围：\n\n${body}`;
  };

  const closePreview = () => {
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    setPreview(null);
  };

  const runContextAction = async (action: CursorContextActionId, instruction = '') => {
    if (!hasIdentityRef.current) {
      showStatus('请先登录或选择访客身份后再使用 AI 光标。', 'error');
      return;
    }
    if (!actionTargets.length) {
      showStatus('还没有指向可处理的内容。', 'error');
      return;
    }
    const source = contextSummary(actionTargets) || '当前上下文';

    if (action === 'archive' || action === 'batch-archive') {
      const flat = actionCapabilities.flat;
      const owner = materialOwner();
      let saved = 0;
      for (const target of flat) {
        if (await saveTargetAsMaterial(owner, target)) saved += 1;
      }
      if (saved === 0) {
        showStatus('没有可保存的内容。', 'error');
        return;
      }
      recordContextAction(action, flat, instruction);
      refreshRecentProjects();
      showStatus(`已存档 ${saved} 项，可在作品库查看。`);
      showToast(saved === 1 ? '已存入素材' : `已存入 ${saved} 项素材`);
      return;
    }

    if (action === 'chart') {
      const table = actionCapabilities.flat.find((target) => target.table);
      if (!table?.table) {
        setPreview({
          action,
          targets: actionTargets,
          source,
          state: 'error',
          error: '当前上下文里没有可读取的表格。',
        });
        return;
      }
      const chart = buildChartFromTable(table.table, table.label || '表格');
      if (!chart) {
        setPreview({
          action,
          targets: [table],
          source,
          state: 'error',
          error: '表格里没有识别到数值列。',
        });
        return;
      }
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
      setPreview({
        action,
        targets: [table],
        source,
        state: 'ready',
        engine: '本地 · 表格解析',
        chart,
      });
      recordContextAction(action, [table], instruction);
      return;
    }

    if (isCursorTextAction(action)) {
      const textTargets = actionCapabilities.textTargets;
      if (!textTargets.length) {
        setPreview({
          action,
          targets: actionTargets,
          source,
          state: 'error',
          error: '当前上下文没有可供模型处理的文字。',
        });
        return;
      }
      const context = buildContextBlock(textTargets, 6000);
      previewAbortRef.current?.abort();
      const controller = new AbortController();
      previewAbortRef.current = controller;
      setPreview({ action, targets: textTargets, source, state: 'loading', instruction });
      try {
        const result = await generateContextText(action, context, instruction, controller.signal);
        if (controller.signal.aborted || previewAbortRef.current !== controller) return;
        if (action === 'storyboard') {
          const panels = parseStoryboardPanels(result.text);
          if (panels.length) {
            setPreview({
              action,
              targets: textTargets,
              source,
              state: 'ready',
              engine: result.engine,
              panels,
              destination: 'story',
              prompt: panels.join('\n\n'),
              instruction,
            });
            recordContextAction(action, textTargets, instruction);
            return;
          }
        }
        const canApply =
          action !== 'storyboard' &&
          action !== 'batch-rewrite' &&
          textTargets.length === 1 &&
          ['rewrite', 'translate', 'format'].includes(action) &&
          canApplyInline(textTargets[0]);
        setPreview({
          action,
          targets: textTargets,
          source,
          state: 'ready',
          engine: result.engine,
          text: result.text,
          canApply,
          instruction,
        });
        recordContextAction(action, textTargets, instruction);
      } catch (error) {
        if (controller.signal.aborted || previewAbortRef.current !== controller) return;
        setPreview({
          action,
          targets: textTargets,
          source,
          state: 'error',
          error: error instanceof Error ? error.message : '处理失败',
          instruction,
        });
      } finally {
        if (previewAbortRef.current === controller) previewAbortRef.current = null;
      }
      return;
    }

    if (action === 'image') {
      const textTargets = actionCapabilities.textTargets;
      if (!textTargets.length) {
        showStatus('还没有可用于生成画面的文字上下文。', 'error');
        return;
      }
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
      setPreview({
        action,
        targets: textTargets,
        source,
        state: 'ready',
        destination: 'image',
        prompt: buildImagePrompt(textTargets),
      });
      recordContextAction(action, textTargets, instruction);
      return;
    }

    if (action === 'voice' || action === 'video') {
      const textTargets = actionCapabilities.textTargets;
      if (!textTargets.length) {
        showStatus('还没有可用于交给创作工作台的文字上下文。', 'error');
        return;
      }
      const prompt = buildContextBlock(textTargets, 4000);
      navigateWithHandoff(action, `/studio/create?tab=${action}`, {
        prompt,
        title: `${CURSOR_CONTEXT_ACTIONS[action].label} · ${source}`.slice(0, 120),
      });
      recordContextAction(action, textTargets, instruction);
      return;
    }

    if (action === 'image-explain' || action === 'extract' || action === 'chat') {
      const images = actionCapabilities.images
        .filter((target) => Boolean(target.src))
        .slice(0, 4)
        .map((target) => ({ name: target.label || '图片', url: target.src as string }));
      if (action === 'chat' && !images.length) {
        const textTargets = actionCapabilities.textTargets;
        if (!textTargets.length) {
          showStatus('当前上下文里没有可带入对话的内容。', 'error');
          return;
        }
        navigateWithHandoff('chat', '/studio/chat', {
          prompt: buildContextBlock(textTargets, 2000),
        });
        recordContextAction(action, textTargets, instruction);
        return;
      }
      if (!images.length) {
        showStatus('当前上下文里没有可用的图片。', 'error');
        return;
      }
      const prompt =
        action === 'image-explain'
          ? '解释这张图片的主体、构图和可能用途，指出看不清的地方。'
          : action === 'extract'
            ? '提取图片中的全部可见文字，保留原有顺序；看不清的地方请标注，不要推测。'
            : buildContextBlock(actionCapabilities.textTargets, 1200) ||
              '结合这张图片继续对话。';
      navigateWithHandoff('chat', '/studio/chat', { prompt, images });
      recordContextAction(
        action,
        actionCapabilities.images.length ? actionCapabilities.images : actionTargets,
        instruction,
      );
      return;
    }

    showStatus('这个动作还不可用。', 'error');
  };

  const applyPreviewResult = () => {
    if (!preview || preview.state !== 'ready' || !preview.canApply || !preview.text) return;
    if (!['rewrite', 'translate', 'format'].includes(preview.action)) return;
    const target = preview.targets.length === 1 ? preview.targets[0] : null;
    if (!target) return;
    const undo = applyTargetText(target, preview.text);
    if (!undo) {
      showToast('目标已不可编辑，无法原地应用。');
      return;
    }
    setUndoState(undo);
    updateCapturedTarget(target.id, undo.field.value);
    setPreview((current) => (current ? { ...current, applied: true } : current));
    showToast('已应用到原文，可撤销');
  };

  const undoLastEdit = useCallback(() => {
    if (!undoState) return;
    undoTargetText(undoState);
    updateCapturedTarget(undoState.targetId, undoState.field.value);
    setUndoState(null);
    setPreview((current) => (current ? { ...current, applied: false } : current));
    showToast('已撤销上次改动');
  }, [showToast, undoState, updateCapturedTarget]);

  const copyPreviewResult = async () => {
    if (!preview) return;
    let text = '';
    if (preview.chart) {
      text = preview.chart.labels
        .map((label, index) => `${label}: ${preview.chart?.values[index] ?? 0}${preview.chart?.unit ?? ''}`)
        .join('\n');
    } else {
      text = previewCopyText(preview);
    }
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制预览结果');
    } catch {
      showToast('无法访问剪贴板');
    }
  };

  const savePreviewMaterial = async () => {
    if (!preview) return;
    const owner = materialOwner();
    const label = CURSOR_CONTEXT_ACTIONS[preview.action].label;
    const targetLabel = contextSummary(preview.targets).slice(0, 60);
    const title = `${label}${targetLabel ? ` · ${targetLabel}` : ''}`;
    let ok = false;
    if (preview.chart) {
      ok = await saveChartResult(owner, {
        title,
        labels: preview.chart.labels,
        values: preview.chart.values,
        unit: preview.chart.unit,
        action: preview.action,
      });
    } else if (preview.panels?.length) {
      ok = await saveStoryResult(owner, {
        title,
        panels: preview.panels,
        action: preview.action,
      });
    } else if (preview.text) {
      ok = await saveTextResult(owner, {
        title,
        text: preview.text,
        action: preview.action,
        instruction: preview.instruction,
      });
    }
    showToast(ok ? '已存入素材' : '保存失败');
    if (ok) refreshRecentProjects();
  };

  const navigateWithHandoff = (
    tab: CursorHandoffTab,
    path: string,
    data: { prompt: string; title?: string; panels?: string[]; images?: CursorHandoffImage[] },
  ) => {
    const ok = writeCursorHandoff({ tab, ...data });
    if (!ok) {
      showStatus('无法带入上下文：浏览器会话存储不可用或已满。', 'error');
      return;
    }
    closeMenu();
    showToast('已带入 AI 光标上下文');
    router.push(path);
    notifyCursorHandoff();
    window.setTimeout(notifyCursorHandoff, 240);
  };

  const confirmPreviewHandoff = () => {
    if (!preview || preview.state !== 'ready' || !preview.destination) return;
    const label = CURSOR_CONTEXT_ACTIONS[preview.action].label;
    const targetLabel = contextSummary(preview.targets).slice(0, 60);
    if (preview.destination === 'image') {
      if (!preview.prompt) return;
      navigateWithHandoff('image', '/studio/create?tab=image', { prompt: preview.prompt });
      return;
    }
    if (preview.destination === 'story') {
      const panels = preview.panels ?? [];
      if (!panels.length) return;
      navigateWithHandoff('story', '/studio/create?tab=story', {
        prompt: preview.prompt || panels.join('\n\n'),
        title: `${label}${targetLabel ? ` · ${targetLabel}` : ''}`.slice(0, 120),
        panels,
      });
      return;
    }
    if (!preview.prompt) return;
    navigateWithHandoff('text', '/studio/create?tab=text', { prompt: preview.prompt });
  };

  const showHighlight = useCallback(
    (element: HTMLElement, label: string) => {
      if (!element) return;
      clearHighlight();
      selectedRef.current = element;
      element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = window.setTimeout(() => {
        const box = highlightRef.current;
        if (!box) return;
        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const left = clamp(rect.left - 6, 2, window.innerWidth - 10);
        const top = clamp(rect.top - 6, 2, window.innerHeight - 10);
        box.style.left = `${left}px`;
        box.style.top = `${top}px`;
        box.style.width = `${Math.max(8, rect.width + 12)}px`;
        box.style.height = `${Math.max(8, rect.height + 12)}px`;
        const labelEl = box.querySelector<HTMLElement>('[data-highlight-label]');
        if (labelEl) labelEl.textContent = label.slice(0, 46);
        box.dataset.below = top < 34 ? 'true' : 'false';
        box.classList.add('is-visible');
        highlightTimerRef.current = window.setTimeout(() => {
          box.classList.remove('is-visible');
          selectedRef.current = null;
        }, 3200);
      }, 420);
    },
    [clearHighlight],
  );

  const askPage = useCallback(() => {
    const title = document.title.replace(/\s*·\s*织境.*$/i, '').trim() || '当前页';
    const heading = document.querySelector<HTMLElement>('h1')?.innerText.replace(/\s+/g, ' ').trim();
    const links = document.querySelectorAll('a[href]').length;
    const buttons = document.querySelectorAll('button, [role="button"]').length;
    showStatus(
      `当前页「${title}」${heading ? `：${heading.slice(0, 72)}` : ''}。有 ${links} 个链接、${buttons} 个按钮。光标已经读完这一页，可以继续让它打开工具、高亮或跳转。`,
    );
  }, [showStatus]);

  const goTo = useCallback(
    (href: string, label: string) => {
      closeMenu();
      showToast(`AI 光标：${label}`);
      markActivity('success', 1400);
      router.push(href);
    },
    [closeMenu, markActivity, router, showToast],
  );

  const openTool = useCallback(
    (target: string) => {
      if (/文本|写作/.test(target)) return goTo('/studio/create?tab=text', '打开文本创作');
      if (/图像|图片/.test(target)) return goTo('/studio/create?tab=image', '打开图像创作');
      if (/视频|影像/.test(target)) return goTo('/studio/create?tab=video', '打开视频创作');
      if (/声音|音频/.test(target)) return goTo('/studio/create?tab=voice', '打开声音创作');
      if (/故事/.test(target)) return goTo('/studio/create?tab=story', '打开故事创作');
      if (/设置/.test(target)) return goTo('/studio/settings', '打开设置');
      if (/共享空间|共享/.test(target)) return goTo('/studio/shared', '打开共享空间');
      if (/社交|好友|群聊/.test(target)) return goTo('/studio/social', '打开协作与社交');
      if (/时间线/.test(target)) return goTo('/studio/timeline', '打开时间线');
      if (/光标记忆|记忆/.test(target)) return goTo('/studio/cursor-memory', '打开光标记忆');
      if (/个人资料|资料/.test(target)) return goTo('/studio/profile', '打开个人资料');
      if (/模型评测|评测/.test(target)) return goTo('/studio/settings/eval', '打开模型评测');
      if (/对话|聊天/.test(target)) return goTo('/studio/chat', '打开对话');
      if (/工作台|沙盒/.test(target)) return goTo('/studio', '打开工作台');
      if (/首页|简介/.test(target)) return goTo('/', '回到首页');
      showStatus(
        `还没有「${target.slice(0, 32)}」这个入口。试试文本、图像、视频、声音、社交、共享空间、时间线、光标记忆、个人资料或工作台。`,
        'error',
      );
      return undefined;
    },
    [goTo, showStatus],
  );

  const highlightCommand = useCallback(
    (target: string) => {
      const element = findTextTarget(target);
      if (!element) {
        showStatus(`没有在当前页找到「${target.slice(0, 32)}」。试试「高亮标题」或「高亮 进入工作台」。`);
        return;
      }
      closeMenu();
      showHighlight(element, element.getAttribute('data-cursor-label') || element.innerText || target);
      markActivity('success', 1400);
      showToast('AI 光标已高亮目标');
    },
    [closeMenu, markActivity, showHighlight, showStatus, showToast],
  );

  const scrollToCommand = useCallback(
    (target: string) => {
      const element = findTextTarget(target);
      if (!element) {
        showStatus(`没有找到「${target.slice(0, 32)}」。`);
        return;
      }
      closeMenu();
      element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      showHighlight(element, element.getAttribute('data-cursor-label') || target);
      markActivity('success', 1400);
      showToast('AI 光标已滚动到目标');
    },
    [closeMenu, markActivity, showHighlight, showStatus, showToast],
  );

  const navigateAndWait = useCallback(
    async (href: string) => {
      const target = new URL(href, window.location.origin);
      router.push(href);
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        if (window.location.pathname === target.pathname && window.location.search === target.search) {
          break;
        }
        await sleep(80);
      }
      await sleep(220);
    },
    [router],
  );

  const executePlanSteps = useCallback(
    async (steps: CursorAction[], label: string, task = '') => {
      closeMenu();
      markActivity('executing');
      setStepProgress({ done: 0, total: steps.length });
      showToast(describeCursorPlan(steps) || `${label}规划 ${steps.length} 步，正在执行`);
      const context: CursorExecutionContext = {
        navigate: async (href) => {
          pulse();
          await navigateAndWait(href);
        },
        switchTab: async (tool) => {
          const button = document.querySelector<HTMLElement>(`[data-cursor-id="create.tab.${tool}"]`);
          if (!button) return false;
          pulse();
          button.click();
          await sleep(180);
          return true;
        },
        fillPrompt: async (value) => {
          for (let attempt = 0; attempt < 10; attempt += 1) {
            if (fillPromptValue(value)) {
              pulse();
              return true;
            }
            await sleep(100);
          }
          return false;
        },
        highlight: (target) => {
          const element = findTextTarget(target);
          if (!element) return false;
          showHighlight(element, element.getAttribute('data-cursor-label') || target);
          return true;
        },
        scrollTo: (target) => {
          const element = findTextTarget(target);
          if (!element) return false;
          element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
          showHighlight(element, element.getAttribute('data-cursor-label') || target);
          return true;
        },
        click: (target) => clickPageControl(target),
        fill: (target, value) => fillPageControl(target, value),
        select: (target, value) => selectPageControl(target, value),
        askPage,
      };
      const result = await runCursorActions(steps, context, (done, total) => {
        setStepProgress({ done, total });
      });
      markActivity(result.ok ? 'success' : 'error', result.ok ? 1800 : 2200);
      if (result.ok && task) {
        rememberCursorTask(task, steps, `${window.location.pathname}${window.location.search}`);
        setMemoryCount(cursorMemoryCount());
        setRecentTasks(readCursorMemory().slice(0, 3));
        const owner = useAuth.getState().user?.id;
        if (owner) {
          const summary = `AI 光标：${task}（${steps.map((step) => step.action).join(' → ')}）`;
          void import('@/lib/memory')
            .then(({ remember }) => remember({ owner, kind: 'note', text: summary, tags: ['cursor'] }))
            .catch(() => undefined);
        }
      }
      showToast(
        result.ok
          ? `${label}完成 ${result.completed} 步`
          : `执行到第 ${result.completed + 1} 步：${result.error || '未完成'}`,
      );
      return result;
    },
    [askPage, closeMenu, markActivity, navigateAndWait, pulse, showHighlight, showToast],
  );

  const runModelCommand = useCallback(
    async (task: string) => {
      markActivity('planning');
      showStatus('正在让光标理解这句话…');
      let usedLocal = false;
      let usedApi = false;
      try {
        const store = useEndpoints.getState();
        if (!store.loaded) await store.load();
        const route = cursorPlanRoute({
          selected: enginePrefs.textMode,
          apiReady: channelReady(useEndpoints.getState(), 'text'),
          localReady: Boolean(readyModel),
        });
        const apiFirst = route === 'api';

        if (!apiFirst) {
          usedLocal = true;
          const localSteps = await planWithCursorModel(
            task,
            pageContext(),
            cursorMemoryLines(),
          );
          if (localSteps?.length) {
            await executePlanSteps(localSteps, modelLabel, task);
            return;
          }
        }

        showStatus(
          apiFirst
            ? '复杂任务交给云端模型规划…'
            : `${modelLabel === '本地理解' ? '本地模型未就绪' : modelLabel}未返回计划，尝试云端模型…`,
        );
        const ready = useEndpoints.getState();
        if (!channelReady(ready, 'text')) {
          throw new Error(
            readyModel
              ? `${modelLabel} 已加载，但这句任务没有生成可执行计划`
              : '本地模型未就绪，也没有可用文本模型',
          );
        }
        const endpoint = ready.endpoints.text;
        if (!endpoint?.baseUrl || !endpoint.model) {
          throw new Error('还没有配置文本模型');
        }
        usedApi = true;
        const response = await authFetch('/api/cursor/plan', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            task,
            page: pageContext(),
            memory: cursorMemoryLines(),
            baseUrl: endpoint.baseUrl,
            apiKey: endpoint.apiKey,
            model: endpoint.model,
            wire: endpoint.shape,
          }),
        });
        const data = (await response.json().catch(() => ({}))) as {
          steps?: unknown;
          error?: string;
        };
        if (!response.ok) throw new Error(data.error || `模型请求失败（${response.status}）`);
        const steps = sanitiseCursorPlan(data.steps, 5);
        if (!steps.length) throw new Error('模型没有返回可执行步骤');

        await executePlanSteps(steps, 'API 模型', task);
      } catch (error) {
        // An API failure on a complex task should not discard a locally loaded
        // model; retry locally once before falling back to the rule planner.
        if (usedApi && !usedLocal) {
          const localSteps = await planWithCursorModel(
            task,
            pageContext(),
            cursorMemoryLines(),
          );
          if (localSteps?.length) {
            await executePlanSteps(localSteps, modelLabel, task);
            return;
          }
        }
        const fallback = localPlanFor(task);
        if (fallback.length) {
          await executePlanSteps(fallback, '本地理解', task);
          return;
        }
        markActivity('error', 2200);
        showStatus(
          `模型未接通：${error instanceof Error ? error.message : '规划失败'}。仍可使用「打开文本创作」「高亮标题」等本地指令。`,
          'error',
        );
      }
    },
    [enginePrefs.textMode, executePlanSteps, markActivity, modelLabel, readyModel, showStatus],
  );

  const runCommand = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text) {
        showStatus('先输入一句指令。', 'error');
        return;
      }
      if (/^(?:退出|关闭|退出光标模式|恢复鼠标)$/.test(text)) {
        disableMode();
        showToast('已恢复原生鼠标');
        return;
      }
      if (/问这页|总结|解释/.test(text)) {
        askPage();
        return;
      }
      const directCommand = matchCursorCommand(text);
      if (directCommand) {
        void executePlanSteps(directCommand.actions, directCommand.label);
        return;
      }
      const clickMatch = text.match(/^(?:点击|点一下|按下|按)\s*(.+)$/);
      if (clickMatch?.[1]) {
        const target = clickMatch[1].trim();
        if (clickPageControl(target)) {
          closeMenu();
          showToast(`已点击「${target.slice(0, 30)}」`);
        } else {
          showStatus(`没有找到可点击的「${target}」。`, 'error');
        }
        return;
      }
      const fillMatch = text.match(
        /^(?:把|将|给)?\s*(.+?)\s*(?:填成|填入|改成|改为|设为|设置为)\s*(.+)$/,
      );
      if (fillMatch?.[1] && fillMatch[2]) {
        const target = fillMatch[1].trim();
        const value = fillMatch[2].trim();
        void fillPageControl(target, value).then((ok) => {
          if (ok) {
            closeMenu();
            showToast(`已在「${target.slice(0, 30)}」填入内容`);
          } else {
            void runModelCommand(text);
          }
        });
        return;
      }
      const selectMatch = text.match(
        /^(?:把|将)?\s*(.+?)\s*(?:选择为|选为|切换为|选择|选中)\s*(.+)$/,
      );
      if (selectMatch?.[1] && selectMatch[2]) {
        const target = selectMatch[1].trim();
        const value = selectMatch[2].trim();
        void selectPageControl(target, value).then((ok) => {
          if (ok) {
            closeMenu();
            showToast(`已将「${target.slice(0, 30)}」设为「${value.slice(0, 30)}」`);
          } else {
            void runModelCommand(text);
          }
        });
        return;
      }
      // Compound or natural-language tasks go through the model planner. Simple
      // menu commands stay local so they remain instant and offline-friendly.
      if (/(?:，|,|。|然后|接着|并且|帮我|写一个|写一段|填写|填入|生成|规划)/.test(text)) {
        void runModelCommand(text);
        return;
      }
      let match = text.match(/^(?:高亮|标出|找到|定位)\s*(.+)$/);
      if (match) {
        highlightCommand(match[1]);
        return;
      }
      match = text.match(/^(?:滚动到|滚到|滚动至)\s*(.+)$/);
      if (match) {
        scrollToCommand(match[1]);
        return;
      }
      match = text.match(/^(?:打开|去|进入)\s*(.+)$/);
      if (match) {
        openTool(match[1]);
        return;
      }
      if (/文本|写作|图像|图片|视频|影像|声音|音频|故事|设置|对话|聊天|工作台|首页/.test(text)) {
        openTool(text);
        return;
      }
      void runModelCommand(text);
    },
    [
      askPage,
      closeMenu,
      disableMode,
      executePlanSteps,
      highlightCommand,
      openTool,
      runModelCommand,
      scrollToCommand,
      showStatus,
      showToast,
    ],
  );

  const dispatchCommand = (raw: string) => {
    const text = raw.trim();
    if (!text) {
      showStatus('先输入一句指令。', 'error');
      return;
    }
    if (!hasIdentityRef.current) {
      showToast('请先登录或选择访客身份后再使用 AI 光标。');
      setCommand('');
      return;
    }
    if (/^(?:退出|关闭|退出光标模式|恢复鼠标)$/.test(text)) {
      disableMode();
      showToast('已恢复原生鼠标');
      setCommand('');
      return;
    }
    const intent = parseContextIntent(text, availableContextActions);
    if (intent) {
      setCommand('');
      void runContextAction(intent.action, intent.instruction);
      return;
    }
    if (
      canLoadCursorModel &&
      !cursorModelBusy &&
      !channelReady(useEndpoints.getState(), 'text')
    ) {
      void loadCursorModel(false);
    }
    runCommand(text);
    setCommand('');
  };

  const toggleVoice = () => {
    if (speechRef.current) {
      try {
        speechRef.current.stop();
      } catch {
        speechRef.current = null;
        setListening(false);
      }
      return;
    }
    const Recognition = speechRecognitionCtor();
    if (!Recognition) {
      showToast('当前浏览器不支持语音输入，请直接打字或使用 Chrome / Edge。');
      return;
    }
    const recognition = new Recognition();
    recognition.lang = 'zh-CN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const results = event.results;
      if (!results || !results.length) return;
      const last = results[results.length - 1];
      const text = last?.[0]?.transcript?.trim() ?? '';
      if (!text) return;
      setCommand(text);
      if (last?.isFinal) {
        recognition.stop();
        dispatchRef.current?.(text);
      }
    };
    recognition.onerror = (event) => {
      if (event.error === 'aborted') return;
      setListening(false);
      if (event.error === 'not-allowed') {
        showToast('浏览器没有麦克风权限。');
      } else if (event.error === 'no-speech') {
        showToast('没有听到语音，再试一次。');
      } else {
        showToast('语音识别暂时不可用。');
      }
    };
    recognition.onend = () => {
      setListening(false);
      if (speechRef.current === recognition) speechRef.current = null;
    };
    speechRef.current = recognition;
    setListening(true);
    showStatus('正在听你说……');
    try {
      recognition.start();
    } catch {
      speechRef.current = null;
      setListening(false);
      showToast('语音识别启动失败。');
    }
  };

  useEffect(() => {
    dispatchRef.current = dispatchCommand;
  });

  const submitCommand = (event?: FormEvent) => {
    event?.preventDefault();
    dispatchCommand(command);
  };

  useEffect(() => {
    if (!menuOpen) return;
    if (!hasIdentity) {
      setRecentProjects([]);
      return;
    }
    let active = true;
    const owner = useAuth.getState().user?.id ?? 'local';
    void listRecentProjects(owner, undefined, 2)
      .then((rows) => {
        if (active) setRecentProjects(rows.map(projectToTarget));
      })
      .catch(() => {
        if (active) setRecentProjects([]);
      });
    return () => {
      active = false;
    };
  }, [authUser?.id, menuOpen, hasIdentity]);

  useEffect(() => {
    if (!menuOpen) return;
    if (hasIdentity) {
      setMemoryCount(cursorMemoryCount());
      setRecentTasks(readCursorMemory().slice(0, 3));
    } else {
      setMemoryCount(0);
      setRecentTasks([]);
    }
    let active = true;
    void (async () => {
      const store = useEndpoints.getState();
      if (!store.loaded) await store.load();
      if (!active) return;
      setApiReady(channelReady(useEndpoints.getState(), 'text'));
    })();
    return () => {
      active = false;
    };
  }, [menuOpen, hasIdentity]);

  // Native pointer hiding and the initial custom cursor position.
  useEffect(() => {
    const root = document.documentElement;
    if (enabled && finePointer) root.classList.add('cursor-ai-mode');
    else root.classList.remove('cursor-ai-mode');
    return () => root.classList.remove('cursor-ai-mode');
  }, [enabled, finePointer]);

  useEffect(() => {
    if (!enabled || !finePointer) return;
    setHint(true);
    window.clearTimeout(hintTimerRef.current);
    hintTimerRef.current = window.setTimeout(() => setHint(false), 6000);
    const cursor = cursorRef.current;
    if (cursor) {
      const point = pointRef.current;
      cursor.style.transform = `translate3d(${Math.round(point.x)}px, ${Math.round(point.y)}px, 0)`;
      cursor.classList.add('is-visible');
    }
    return () => {
      window.clearTimeout(hintTimerRef.current);
      cursor?.classList.remove('is-visible');
    };
  }, [enabled, finePointer]);

  // Pointer tracking: while moving, the drawn pointer is nudged a few pixels
  // opposite the motion. When the real pointer stops, it snaps back to the
  // exact position immediately instead of gliding or wobbling afterward.
  useEffect(() => {
    if (!enabled || !finePointer) return;
    const cursor = cursorRef.current;
    if (!cursor) return;

    const MAX_OFFSET = 4;

    const applyPosition = (x: number, y: number, offset: number) => {
      cursor.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      cursor.style.setProperty('--cursor-offset', offset.toFixed(2));
      cursor.classList.add('is-visible');
    };

    const onMove = (event: PointerEvent) => {
      const target = event.target;
      const point = { x: event.clientX, y: event.clientY };
      pointRef.current = point;

      const nextShape: Shape = isEditable(target)
        ? 'text'
        : target instanceof Element && target.closest('a, button, [role="button"], [role="link"]')
          ? 'hand'
          : 'arrow';
      if (nextShape !== shapeRef.current) {
        shapeRef.current = nextShape;
        setShape(nextShape);
      }

      const now = performance.now();
      lastPointerAtRef.current = now;
      const previous = lastMoveRef.current;
      let offsetX = 0;
      let offsetY = 0;
      if (previous) {
        const dt = Math.max(8, Math.min(120, now - previous.t)) / 1000;
        const vx = (point.x - previous.x) / dt;
        const vy = (point.y - previous.y) / dt;
        const speed = Math.hypot(vx, vy);
        if (speed > 30) {
          const magnitude = Math.min(MAX_OFFSET, speed * 0.0028);
          offsetX = -(vx / speed) * magnitude;
          offsetY = -(vy / speed) * magnitude;
        }
      }
      lastMoveRef.current = { x: point.x, y: point.y, t: now };
      applyPosition(point.x + offsetX, point.y + offsetY, Math.hypot(offsetX, offsetY));

      window.clearTimeout(settleTimerRef.current);
      settleTimerRef.current = window.setTimeout(() => {
        const latest = pointRef.current;
        lastMoveRef.current = null;
        applyPosition(latest.x, latest.y, 0);
      }, 90);

      if (
        event.buttons !== 0 ||
        menuOpenRef.current ||
        selectionModeRef.current ||
        isEditable(target)
      ) {
        shakeRef.current.reset();
        return;
      }
      const fired = shakeRef.current.move(event.clientX, event.clientY, now);
      if (fired) openMenuAt(event.clientX, event.clientY);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.clearTimeout(settleTimerRef.current);
      lastMoveRef.current = null;
    };
  }, [enabled, finePointer, openMenuAt]);

  // Click feedback and click-outside close.
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      lastPointerAtRef.current = performance.now();
      if (loginOpenRef.current) return;
      const target = event.target;
      if (enabled && finePointer) {
        const cursor = cursorRef.current;
        if (cursor) {
          cursor.classList.remove('is-clicking');
          void cursor.offsetWidth;
          cursor.classList.add('is-clicking');
          window.setTimeout(() => cursor.classList.remove('is-clicking'), 520);
        }
        // The ripple is the only "ring" left: it marks exactly where the click
        // landed, then disappears, instead of parking a circle over the tip.
        pulse();
      }
      if (!menuOpenRef.current) return;
      if (menuRef.current?.contains(target as Node)) return;
      closeMenu();
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [closeMenu, enabled, finePointer, pulse]);

  // Selection mode: the page itself is the chooser. Clicks add the element
  // under the pointer; drags add everything inside the drawn rectangle.
  useEffect(() => {
    if (!selectionMode) return;
    const rectEl = selectionRectRef.current;
    const isHud = (target: EventTarget | null) =>
      target instanceof Element && Boolean(target.closest('[data-cursor-select-hud]'));
    const hideRect = () => {
      if (rectEl) rectEl.style.display = 'none';
    };
    const ignore = (target: EventTarget | null) =>
      isHud(target) || (target instanceof Element && Boolean(target.closest('.cursor-mode-menu')));

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || ignore(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      const start: Anchor = { x: event.clientX, y: event.clientY };
      selectionDragRef.current = start;
      lastSelectionPointRef.current = start;
      if (rectEl) {
        rectEl.style.display = 'block';
        rectEl.style.left = `${start.x}px`;
        rectEl.style.top = `${start.y}px`;
        rectEl.style.width = '0px';
        rectEl.style.height = '0px';
      }
    };

    const onMove = (event: PointerEvent) => {
      const start = selectionDragRef.current;
      if (!start) return;
      event.preventDefault();
      if (!rectEl) return;
      const left = Math.min(start.x, event.clientX);
      const top = Math.min(start.y, event.clientY);
      rectEl.style.left = `${left}px`;
      rectEl.style.top = `${top}px`;
      rectEl.style.width = `${Math.abs(event.clientX - start.x)}px`;
      rectEl.style.height = `${Math.abs(event.clientY - start.y)}px`;
    };

    const onUp = (event: PointerEvent) => {
      const start = selectionDragRef.current;
      if (!start) return;
      event.preventDefault();
      event.stopPropagation();
      selectionDragRef.current = null;
      lastSelectionPointRef.current = { x: event.clientX, y: event.clientY };
      hideRect();
      const moved =
        Math.abs(event.clientX - start.x) > 7 || Math.abs(event.clientY - start.y) > 7;
      const target = moved
        ? readRegionTarget({
            left: Math.min(start.x, event.clientX),
            top: Math.min(start.y, event.clientY),
            right: Math.max(start.x, event.clientX),
            bottom: Math.max(start.y, event.clientY),
          })
        : readSpecificTargetAtCoordinates(event.clientX, event.clientY);
      if (target) addPinnedTarget(target);
      else showToast('这里没有可识别的文本、图片、表格或视频');
    };

    const onCancel = () => {
      selectionDragRef.current = null;
      hideRect();
    };

    const onClick = (event: MouseEvent) => {
      if (ignore(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove, { capture: true, passive: false });
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onCancel, true);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      window.removeEventListener('click', onClick, true);
    };
  }, [addPinnedTarget, selectionMode, showToast]);

  // Keyboard fallback: shake is never the only way in or out.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (loginOpenRef.current) return;
      if (paletteOpenRef.current) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setPaletteOpen(false);
        }
        return;
      }
      if (event.altKey && event.shiftKey && String(event.key).toLowerCase() === 'p') {
        event.preventDefault();
        if (!hasIdentityRef.current) {
          showToast('请先登录或选择访客身份后再使用 AI 光标。');
          return;
        }
        closeMenu();
        setPaletteOpen(true);
        return;
      }
      if (event.altKey && event.shiftKey && String(event.key).toLowerCase() === 'c') {
        event.preventDefault();
        if (selectionModeRef.current) finishSelectionMode(false);
        else if (!hasIdentityRef.current) {
          const point = pointRef.current;
          openMenuAt(
            point.x || window.innerWidth * 0.55,
            point.y || window.innerHeight * 0.52,
          );
        } else {
          if (!enabledRef.current) enableMode();
          beginSelectionMode();
        }
        return;
      }
      if (
        event.altKey &&
        event.shiftKey &&
        String(event.key).toLowerCase() === 'k'
      ) {
        event.preventDefault();
        if (selectionModeRef.current) {
          finishSelectionMode(false);
          return;
        }
        if (!enabledRef.current) enableMode();
        const point = pointRef.current;
        // Pointer users keep hover context; keyboard users get the focused
        // control when no recent pointer movement suggests otherwise.
        const pointerActive =
          lastPointerAtRef.current > 0 &&
          performance.now() - lastPointerAtRef.current < 900;
        const focused = pointerActive ? null : readFocusedTarget();
        window.setTimeout(
          () =>
            openMenuAt(
              point.x || window.innerWidth * 0.55,
              point.y || window.innerHeight * 0.52,
              !focused,
              focused,
            ),
          0,
        );
        return;
      }
      if (event.altKey && event.shiftKey && String(event.key).toLowerCase() === 'm') {
        event.preventDefault();
        goTo('/studio/cursor-memory', '打开光标记忆');
        return;
      }
      if (event.altKey && event.shiftKey && String(event.key).toLowerCase() === 'z') {
        event.preventDefault();
        if (undoState) undoLastEdit();
        else showToast('没有可撤销的光标改动');
        return;
      }
      if (event.altKey && event.shiftKey && event.code === 'Period') {
        event.preventDefault();
        const last = recentTasks[0];
        if (!last) showToast('还没有可重复的光标任务');
        else runCommand(last.task);
        return;
      }
      if (event.altKey && event.shiftKey && String(event.key).toLowerCase() === 'h') {
        event.preventDefault();
        showToast('K 菜单 · P 命令 · C 多选 · M 记忆 · Z 撤销 · . 重复上次');
        return;
      }
      if (selectionModeRef.current) {
        if (event.key === 'Escape') {
          event.preventDefault();
          finishSelectionMode(true);
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          finishSelectionMode(false);
          return;
        }
      }
      if (event.key === 'Escape' && preview) {
        event.preventDefault();
        previewAbortRef.current?.abort();
        previewAbortRef.current = null;
        setPreview(null);
        return;
      }
      if (event.key !== 'Escape') return;
      if (menuOpenRef.current) {
        event.preventDefault();
        closeMenu();
      } else if (enabledRef.current) {
        event.preventDefault();
        disableMode();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [
    beginSelectionMode,
    closeMenu,
    disableMode,
    enableMode,
    finishSelectionMode,
    goTo,
    openMenuAt,
    preview,
    recentTasks,
    runCommand,
    showToast,
    undoLastEdit,
    undoState,
  ]);

  // Keep the menu inside the viewport. A resize observer covers expanding
  // sections such as the model picker; the layout effect handles the initial
  // open before the observer has fired.
  const positionMenu = useCallback(() => {
    if (!menuOpen || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const manual = menuMovedRef.current;
    const current = manual ? menuPosRef.current : { left: anchor.x + 16, top: anchor.y + 16 };
    const topCeiling = manual
      ? Math.max(12, window.innerHeight - 160)
      : Math.max(12, window.innerHeight - rect.height - 12);
    const next = {
      left: clamp(current.left, 12, Math.max(12, window.innerWidth - rect.width - 12)),
      top: clamp(current.top, 12, topCeiling),
    };
    menuPosRef.current = next;
    setMenuPos(next);
    setPositioned(true);
  }, [anchor, menuOpen]);

  useLayoutEffect(positionMenu, [
    positionMenu,
    authReady,
    hasIdentity,
    status,
    preview,
    currentTarget,
    pinnedTargets.length,
  ]);

  useEffect(() => {
    if (!menuOpen || !menuRef.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => positionMenu());
    observer.observe(menuRef.current);
    return () => observer.disconnect();
  }, [menuOpen, positionMenu]);

  useEffect(() => {
    if (!menuOpen || !hasIdentity || preview) return;
    const timer = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 30);
    return () => window.clearTimeout(timer);
  }, [menuOpen, preview, hasIdentity]);

  useEffect(() => {
    const wasOpen = previewOpenRef.current;
    if (preview) {
      if (!wasOpen) {
        previewOpenRef.current = true;
        window.setTimeout(() => {
          menuRef.current
            ?.querySelector<HTMLElement>('.cursor-mode-preview')
            ?.focus({ preventScroll: true });
        }, 30);
      }
      return;
    }
    previewOpenRef.current = false;
  }, [preview]);

  useEffect(() => {
    if (!selectionMode) return;
    const timer = window.setTimeout(() => {
      document
        .querySelector<HTMLElement>('.cursor-mode-select-hud')
        ?.focus({ preventScroll: true });
    }, 30);
    return () => window.clearTimeout(timer);
  }, [selectionMode]);

  useEffect(() => {
    closeMenu();
    clearHighlight();
    selectionModeRef.current = false;
    selectionDragRef.current = null;
    selectionPreviousTargetRef.current = null;
    setSelectionMode(false);
    setCurrentTarget(null);
    setPinnedTargets([]);
    setUndoState(null);
    if (selectionRectRef.current) selectionRectRef.current.style.display = 'none';
  }, [pathname, closeMenu, clearHighlight]);

  useEffect(() => {
    const onScroll = () => clearHighlight();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [clearHighlight]);

  useEffect(() => {
    const shakeGate = shakeRef.current;
    return () => {
      window.clearTimeout(hintTimerRef.current);
      window.clearTimeout(toastTimerRef.current);
      window.clearTimeout(highlightTimerRef.current);
      window.clearTimeout(activityTimerRef.current);
      shakeGate.reset();
      previewAbortRef.current?.abort();
      try {
        speechRef.current?.stop();
      } catch {
        // already ended
      }
    };
  }, []);

  const visibleMenu = menuOpen && (positioned || finePointer);
  const progressDeg =
    stepProgress && stepProgress.total > 0
      ? Math.round((stepProgress.done / stepProgress.total) * 360)
      : activity === 'success'
        ? 360
        : 0;
  return (
    <>
      <div
        ref={cursorRef}
        aria-hidden="true"
        className={`cursor-mode-pointer ${enabled && finePointer ? 'is-visible' : ''} ${
          pressing ? 'is-pressing' : ''
        }`}
        data-shape={shape}
        data-activity={activity}
        data-ready={shakeReady ? 'true' : 'false'}
        style={{ '--cursor-progress': `${progressDeg}deg` } as CSSProperties}
      >
        <span className="cursor-mode-pointer__aura" />
        <span className="cursor-mode-pointer__ring" />
        <span key={pulseKey} className="cursor-mode-pointer__ripple" />
        <span className="cursor-mode-pointer__orbit" />
        <span className="cursor-mode-pointer__progress" />
        <span className="cursor-mode-pointer__body">
          <svg className="cursor-mode-pointer__arrow" viewBox="0 0 24 24">
            <defs>
              <linearGradient id="cursor-ivory-fill" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="rgb(255 255 255)" />
                <stop offset="0.55" stopColor="rgb(248 245 255)" />
                <stop offset="1" stopColor="rgb(230 224 245)" />
              </linearGradient>
              <linearGradient id="cursor-ready-fill" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="rgb(var(--pal-night-copper))" />
                <stop offset="0.55" stopColor="rgb(var(--pal-night-accent))" />
                <stop offset="1" stopColor="rgb(var(--pal-night-glow-a))" />
              </linearGradient>
            </defs>
            <path
              d={CURSOR_PATH}
              fill="url(#cursor-ivory-fill)"
              stroke="rgb(var(--accent) / 0.5)"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <span className="cursor-mode-pointer__beam" />
      </div>

      <div ref={highlightRef} className="cursor-mode-highlight" aria-hidden="true">
        <span data-highlight-label />
      </div>

      {hint ? (
        <div className="cursor-mode-hint" role="status">
          停留 0.3 秒再晃一晃打开 AI 菜单 · <kbd>Esc</kbd> 退出
        </div>
      ) : null}

      {toast ? (
        <div className="cursor-mode-toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}

      {visibleMenu ? (
        <div
          ref={menuRef}
          className={`cursor-mode-menu ${positioned ? 'is-positioned' : ''} ${draggingMenu ? 'is-dragging' : ''}`}
          style={{
            left: menuPos.left,
            top: menuPos.top,
            maxHeight: `min(84vh, calc(100vh - ${menuPos.top}px - 12px))`,
          }}
          role="dialog"
          aria-modal="false"
          aria-label="AI 光标功能菜单"
        >
          <div
            className="cursor-mode-menu__head"
            title="拖动菜单"
            onPointerDown={beginMenuDrag}
            onPointerMove={moveMenuDrag}
            onPointerUp={endMenuDrag}
            onPointerCancel={endMenuDrag}
          >
            <span className="cursor-mode-menu__brand">
              <span className="cursor-mode-menu__dot" />
              AI 光标
            </span>
            <span className="cursor-mode-menu__grip" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {hasIdentity && memoryCount > 0 ? (
              <span className="cursor-mode-menu__memory" title="AI 光标最近完成的任务">
                记忆 {memoryCount}
              </span>
            ) : null}
            <button
              type="button"
              className="cursor-mode-menu__close"
              aria-label="关闭 AI 菜单"
              onClick={closeMenu}
            >
              ×
            </button>
          </div>
          {hasIdentity && authReady ? (
            <div className="cursor-mode-menu__brief" aria-label="AI 光标当前上下文摘要">
              <div className="cursor-mode-menu__brief-page">
                <span>当前页</span>
                <strong>{pageTitle || '未命名页面'}</strong>
              </div>
              <div className="cursor-mode-menu__brief-meta">
                <span>{modelLabel}</span>
                <span>{targetLabel}</span>
              </div>
            </div>
          ) : null}
          {!hasIdentity || !authReady ? (
            <CursorAuthGate ready={authReady} onLogin={() => setLoginOpen(true)} />
          ) : preview ? (
            <CursorActionPreview
              preview={preview}
              canUndo={Boolean(undoState)}
              onClose={closePreview}
              onCopy={() => void copyPreviewResult()}
              onSave={() => void savePreviewMaterial()}
              onApply={applyPreviewResult}
              onUndo={undoLastEdit}
              onConfirmHandoff={confirmPreviewHandoff}
            />
          ) : (
            <>
              <CursorModelControl
                apiReady={apiReady}
                apiModel={textEndpointModel}
                onNotice={showToast}
              />
              <section className="cursor-mode-palette" aria-label="AI 光标色卡">
                <div className="cursor-mode-palette__head">
                  <span>色卡</span>
                  <strong>{activePalette.name}</strong>
                </div>
                <div className="cursor-mode-palette__grid" role="group" aria-label="色卡">
                  {PALETTES.map((palette) => {
                    const selected = palette.id === paletteId;
                    return (
                      <button
                        key={palette.id}
                        type="button"
                        className="cursor-mode-palette__swatch"
                        data-active={selected ? 'true' : 'false'}
                        aria-pressed={selected}
                        title={`${palette.name} · ${palette.note}`}
                        aria-label={`${palette.name}，${palette.note}${selected ? '（当前）' : ''}`}
                        style={{
                          backgroundImage: `linear-gradient(135deg, rgb(${palette.night.gradA}) 0%, rgb(${palette.night.gradB}) 55%, rgb(${palette.night.accent}) 100%)`,
                        }}
                        onClick={() => setPalette(palette.id)}
                      />
                    );
                  })}
                </div>
              </section>
              <CursorContextDesk
                current={currentTarget}
                pinned={pinnedTargets}
                actions={availableContextActions}
                commands={quickCommands}
                recent={recentTasks}
                projects={recentProjects}
                onPinCurrent={togglePinCurrent}
                onUnpin={removePinnedTarget}
                onClearPins={clearPinnedTargets}
                onSelectionMode={beginSelectionMode}
                onProject={selectRecentProject}
                onAction={(action) => void runContextAction(action)}
                onCommand={(command) => void executePlanSteps(command.actions, command.label)}
                onRecent={(task) => {
                  setCommand(task);
                  window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 0);
                }}
              />
              {status ? (
                <p className="cursor-mode-menu__status" data-tone={statusTone} aria-live="polite">
                  {status}
                </p>
              ) : null}
              <form className="cursor-mode-menu__composer" onSubmit={submitCommand}>
                <input
                  ref={inputRef}
                  value={command}
                  onChange={(event) => setCommand(event.target.value)}
                  placeholder={
                    listening
                      ? '正在听你说…'
                      : '说一句，例如：写一个城市夜晚的提纲'
                  }
                  aria-label="让 AI 光标理解任务"
                  autoComplete="off"
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="cursor-mode-menu__mic"
                  data-listening={listening ? 'true' : 'false'}
                  aria-label={listening ? '停止语音输入' : '语音输入'}
                  aria-pressed={listening}
                  title={listening ? '停止语音输入' : '语音输入，说完自动执行'}
                  onClick={toggleVoice}
                >
                  {listening ? <MicOff size={14} /> : <Mic size={14} />}
                </button>
                <button type="submit" aria-label="执行指令">
                  执行
                </button>
              </form>
              {undoState ? (
                <div className="cursor-mode-menu__undo">
                  <span>已改动「{undoState.label.slice(0, 30)}」</span>
                  <button type="button" onClick={undoLastEdit}>
                    撤销
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      <CursorCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onCommand={(command) => {
          setPaletteOpen(false);
          void executePlanSteps(command.actions, command.label);
        }}
      />

      {selectionMode ? (
        <>
          <div ref={selectionRectRef} className="cursor-mode-region" aria-hidden="true" />
          <div
            className="cursor-mode-select-hud"
            data-cursor-select-hud=""
            role="region"
            aria-label="AI 光标多选"
            tabIndex={-1}
          >
            <span>点击元素，或拖框选择多项 · Enter 完成 · Esc 取消</span>
            <b aria-live="polite">已选 {actionCapabilities.flat.length}</b>
            <button
              type="button"
              className="cursor-mode-select-hud__primary"
              onClick={() => finishSelectionMode(false)}
            >
              完成
            </button>
            <button type="button" onClick={() => finishSelectionMode(true)}>
              取消
            </button>
          </div>
        </>
      ) : null}

      {/* The same dialog as the homepage login, including the guest option;
          stack="top" keeps it above the cursor and its menu. */}
      <AuthDialog
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        allowGuest
        stack="top"
      />
    </>
  );
}
