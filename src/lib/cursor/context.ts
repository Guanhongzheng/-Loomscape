/**
 * DOM context capture for the AI cursor.
 *
 * Nothing here runs in the background: targets are read only when the menu
 * opens or when a selection is deliberately completed. Password fields are
 * never read, and the cursor's own UI is ignored.
 */

export type CursorTargetKind =
  | 'text'
  | 'selection'
  | 'image'
  | 'table'
  | 'video'
  | 'story'
  | 'region'
  | 'page'
  | 'project';

export type CursorTable = {
  headers: string[];
  rows: string[][];
};

export type CursorChartData = {
  title: string;
  labels: string[];
  values: number[];
  unit?: string;
};

export type CursorTarget = {
  id: string;
  kind: CursorTargetKind;
  label: string;
  text: string;
  snippet: string;
  src?: string;
  items?: CursorTarget[];
  element?: HTMLElement;
  field?: HTMLInputElement | HTMLTextAreaElement;
  range?: { start: number; end: number };
  domRange?: Range;
  table?: CursorTable;
  projectKind?: string;
};

export type CursorTextUndo = {
  targetId: string;
  label: string;
  field: HTMLInputElement | HTMLTextAreaElement;
  previous: string;
  selectionStart: number;
  selectionEnd: number;
  afterStart: number;
  afterEnd: number;
};

const CURSOR_UI =
  '.cursor-mode-menu, .cursor-mode-pointer, .cursor-mode-hint, .cursor-mode-toast, .cursor-mode-select-hud, .cursor-mode-region, [data-cursor-ui]';
const TEXT_SELECTOR =
  'p, li, blockquote, h1, h2, h3, h4, h5, h6, pre, code, figcaption, dd, dt, [data-cursor-kind="text"]';
const IMAGE_SELECTOR = 'img, [data-cursor-kind="image"]';
const MAX_TEXT = 2200;
const MAX_REGION_ITEMS = 8;

let sequence = 0;
const elementIds = new WeakMap<Element, string>();

export function targetKindLabel(kind: CursorTargetKind): string {
  switch (kind) {
    case 'selection':
      return '选中文字';
    case 'text':
      return '文本';
    case 'image':
      return '图片';
    case 'table':
      return '表格';
    case 'video':
      return '视频';
    case 'story':
      return '故事';
    case 'region':
      return '区域';
    case 'project':
      return '素材';
    case 'page':
    default:
      return '当前页';
  }
}

function nextId(prefix: string): string {
  sequence += 1;
  return `${prefix}:${Date.now().toString(36)}:${sequence}`;
}

function idForElement(element: Element, prefix: string): string {
  let id = elementIds.get(element);
  if (!id) {
    id = nextId(prefix);
    elementIds.set(element, id);
  }
  return id;
}

export function normaliseText(value: string): string {
  return value.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function clipText(value: string, max = MAX_TEXT): string {
  const clean = normaliseText(value);
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function snippetOf(text: string, max = 110): string {
  const clean = normaliseText(text).replace(/\s+/g, ' ');
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function isCursorUi(element: Element | null): boolean {
  return Boolean(element?.closest(CURSOR_UI));
}

function visible(element: Element | null): element is HTMLElement {
  if (!(element instanceof HTMLElement)) return false;
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  return rect.width > 2 && rect.height > 2 && style.visibility !== 'hidden' && style.display !== 'none';
}

function elementLabel(element: HTMLElement, fallback: string): string {
  return (
    element.getAttribute('data-cursor-label')?.trim() ||
    element.getAttribute('aria-label')?.trim() ||
    element.closest('[data-cursor-label]')?.getAttribute('data-cursor-label')?.trim() ||
    fallback
  );
}

function pageTarget(): CursorTarget {
  const main = document.querySelector<HTMLElement>('main') ?? document.body;
  const title =
    document.querySelector<HTMLElement>('h1')?.innerText.replace(/\s+/g, ' ').trim() ||
    document.title.replace(/\s*·\s*织境.*$/i, '').trim() ||
    '当前页';
  const text = clipText(main?.innerText ?? '');
  return {
    id: `page:${window.location.pathname}${window.location.search}`,
    kind: 'page',
    label: title,
    text,
    snippet: snippetOf(text),
    element: main instanceof HTMLElement ? main : undefined,
  };
}

function targetFromField(
  field: HTMLInputElement | HTMLTextAreaElement,
): CursorTarget | null {
  if (field instanceof HTMLInputElement) {
    const type = (field.type || 'text').toLowerCase();
    const textTypes = new Set(['text', 'search', 'email', 'url', 'tel', 'number']);
    // Never read passwords or non-text controls (checkboxes, range, submit...).
    if (field.type === 'password' || !textTypes.has(type)) return null;
  }
  const text = clipText(field.value);
  if (!text && field instanceof HTMLTextAreaElement) {
    return {
      id: idForElement(field, 'text'),
      kind: 'text',
      label: elementLabel(field, '文本输入框'),
      text: '',
      snippet: '',
      element: field,
      field,
    };
  }
  return {
    id: idForElement(field, 'text'),
    kind: 'text',
    label: elementLabel(field, '文本输入框'),
    text,
    snippet: snippetOf(text),
    element: field,
    field,
  };
}

function parseTable(table: HTMLTableElement): CursorTarget {
  const rowElements = Array.from(table.querySelectorAll('tr'));
  const matrix = rowElements
    .map((row) =>
      Array.from(row.querySelectorAll('th, td'))
        .filter(visible)
        .map((cell) => normaliseText((cell as HTMLElement).innerText).slice(0, 200)),
    )
    .filter((row) => row.length > 0);
  const firstRowHeaders = rowElements[0]?.querySelector('th') ? true : false;
  const headers = firstRowHeaders || matrix.length > 1 ? matrix[0] ?? [] : [];
  const rows = firstRowHeaders ? matrix.slice(1) : matrix.slice(matrix.length > 1 ? 1 : 0);
  const fallback = normaliseText(table.innerText).slice(0, 600);
  const text = matrix.map((row) => row.join(' | ')).join('\n').slice(0, MAX_TEXT) || fallback;
  return {
    id: idForElement(table, 'table'),
    kind: 'table',
    label: elementLabel(table, '表格'),
    text,
    snippet: snippetOf(text),
    element: table,
    table: { headers, rows },
  };
}

function parseImage(image: HTMLImageElement): CursorTarget | null {
  if (isCursorUi(image)) return null;
  const alt = image.getAttribute('alt')?.trim() || '';
  const title = image.getAttribute('title')?.trim() || '';
  const caption = image.closest('figure')?.querySelector('figcaption')?.textContent?.trim() || '';
  const label = elementLabel(image, alt || title || '图片');
  const src = image.currentSrc || image.src || image.getAttribute('src') || '';
  const text = clipText([alt, caption, title].filter(Boolean).join('\n'));
  return {
    id: idForElement(image, 'image'),
    kind: 'image',
    label,
    text,
    snippet: snippetOf(text || label),
    src,
    element: image,
  };
}

function targetFromElement(element: Element | null): CursorTarget | null {
  if (!(element instanceof HTMLElement) || isCursorUi(element)) return null;

  const field = element.closest<HTMLInputElement | HTMLTextAreaElement>('textarea, input');
  if (field && !field.closest('.cursor-mode-menu')) {
    return targetFromField(field);
  }

  const contentEditable = element.closest<HTMLElement>('[contenteditable="true"]');
  if (contentEditable) {
    const text = clipText(contentEditable.innerText);
    return {
      id: idForElement(contentEditable, 'text'),
      kind: 'text',
      label: elementLabel(contentEditable, '编辑区'),
      text,
      snippet: snippetOf(text),
      element: contentEditable,
    };
  }

  const video = element.closest<HTMLVideoElement>('video');
  if (video) {
    const label = elementLabel(video, '视频');
    const parts = [label];
    if (Number.isFinite(video.duration) && video.duration > 0) {
      parts.push(`时长 ${Math.round(video.duration)} 秒`);
    }
    if (Number.isFinite(video.currentTime) && video.currentTime > 0) {
      parts.push(`当前播放到 ${Math.round(video.currentTime)} 秒`);
    }
    return {
      id: idForElement(video, 'video'),
      kind: 'video',
      label,
      text: parts.join('\n'),
      snippet: snippetOf(parts.join(' · ')),
      element: video,
      src: video.currentSrc || video.src || video.getAttribute('poster') || undefined,
    };
  }

  const table = element.closest<HTMLTableElement>('table');
  if (table) return parseTable(table);

  const image = element.closest<HTMLImageElement>(IMAGE_SELECTOR);
  if (image) return parseImage(image);

  const storyNode = element.closest<HTMLElement>('[data-cursor-kind="story-node"]');
  if (storyNode) {
    const field = storyNode.querySelector<HTMLTextAreaElement>('textarea');
    const text = clipText(field?.value || storyNode.innerText || '');
    return {
      id: idForElement(storyNode, 'story'),
      kind: 'story',
      label: elementLabel(storyNode, '故事分镜'),
      text,
      snippet: snippetOf(text),
      element: storyNode,
      field: field ?? undefined,
    };
  }

  const block = element.closest<HTMLElement>(`${TEXT_SELECTOR}, [data-cursor-kind="text"]`);
  if (block) {
    const text = clipText(block.innerText || block.textContent || '');
    if (!text) return null;
    return {
      id: idForElement(block, 'text'),
      kind: 'text',
      label: elementLabel(block, snippetOf(text, 36)),
      text,
      snippet: snippetOf(text),
      element: block,
    };
  }

  // A button/link may be the most meaningful thing under the pointer even when
  // it has no text block wrapper. Buttons are context, not page chrome.
  const control = element.closest<HTMLElement>('button, a, [role="button"], label');
  if (control) {
    const text = clipText(control.innerText || control.textContent || '');
    if (text) {
      return {
        id: idForElement(control, 'text'),
        kind: 'text',
        label: elementLabel(control, snippetOf(text, 32)),
        text,
        snippet: snippetOf(text),
        element: control,
      };
    }
  }

  return null;
}

function targetFromRange(range: Range): CursorTarget | null {
  const text = clipText(range.toString());
  if (!text) return null;
  const startNode = range.startContainer;
  const startElement =
    startNode instanceof HTMLElement ? startNode : startNode.parentElement;
  if (!startElement || isCursorUi(startElement)) return null;
  const editable = startElement.closest<HTMLElement>('[contenteditable="true"]');
  const block = startElement.closest<HTMLElement>(TEXT_SELECTOR);
  const element = editable ?? block ?? startElement;
  return {
    id: nextId('selection'),
    kind: 'selection',
    label: elementLabel(element, '选中文字'),
    text,
    snippet: snippetOf(text),
    element,
    domRange: range.cloneRange(),
  };
}

export function readSelectionTarget(): CursorTarget | null {
  if (typeof window === 'undefined') return null;

  const active = document.activeElement;
  if (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement
  ) {
    if (isCursorUi(active)) return null;
    if (active instanceof HTMLInputElement) {
      const textTypes = new Set(['text', 'search', 'email', 'url', 'tel', 'number']);
      if (active.type === 'password' || !textTypes.has((active.type || 'text').toLowerCase())) {
        return null;
      }
    }
    if (active.selectionStart != null && active.selectionEnd != null && active.selectionEnd > active.selectionStart) {
      const selected = clipText(active.value.slice(active.selectionStart, active.selectionEnd));
      if (selected) {
        return {
          id: nextId('selection'),
          kind: 'selection',
          label: elementLabel(active, '输入框选区'),
          text: selected,
          snippet: snippetOf(selected),
          element: active,
          field: active,
          range: { start: active.selectionStart, end: active.selectionEnd },
        };
      }
    }
  }

  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const anchor =
    range.startContainer instanceof HTMLElement ? range.startContainer : range.startContainer.parentElement;
  if (!anchor || isCursorUi(anchor)) return null;
  return targetFromRange(range);
}

function elementAtPoint(x: number, y: number): Element | null {
  return document.elementFromPoint(clamp(x, 0, window.innerWidth - 1), clamp(y, 0, window.innerHeight - 1));
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function readSpecificTargetAtCoordinates(x: number, y: number): CursorTarget | null {
  return targetFromElement(elementAtPoint(x, y));
}

export function readTargetAtCoordinates(x: number, y: number): CursorTarget {
  const candidate = readSpecificTargetAtCoordinates(x, y);
  if (candidate) return candidate;
  // If the pointer is on the cursor's own UI (or on an ignored control), use
  // the page as a last resort instead of leaking another target.
  return pageTarget();
}

export function readTargetAtPoint(x: number, y: number): CursorTarget {
  return readSelectionTarget() ?? readTargetAtCoordinates(x, y);
}

function intersects(a: DOMRect, b: DOMRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function readRegionTarget(rect: { left: number; top: number; right: number; bottom: number }): CursorTarget | null {
  if (typeof window === 'undefined') return null;
  const region = new DOMRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top);
  if (region.width < 4 || region.height < 4) return null;

  const found = new Map<string, CursorTarget>();
  const add = (target: CursorTarget | null) => {
    if (!target) return;
    if (target.kind === 'page') return;
    found.set(target.id, target);
  };

  // Sample the surface so text blocks and small controls are picked up.
  const steps = 4;
  for (let row = 0; row < steps; row += 1) {
    for (let column = 0; column < steps; column += 1) {
      const x = region.left + ((column + 0.5) / steps) * region.width;
      const y = region.top + ((row + 0.5) / steps) * region.height;
      const stack = document.elementsFromPoint(x, y);
      for (const item of stack) {
        if (isCursorUi(item)) continue;
        const target = targetFromElement(item);
        if (target) {
          add(target);
          break;
        }
      }
    }
  }

  // Add larger objects that the grid may have missed (a wide image, a table).
  const candidates = document.querySelectorAll<HTMLElement>(
    `${IMAGE_SELECTOR}, table, video, [data-cursor-kind="story-node"]`,
  );
  for (const candidate of candidates) {
    if (!visible(candidate) || isCursorUi(candidate)) continue;
    if (intersects(region, candidate.getBoundingClientRect())) {
      add(targetFromElement(candidate));
    }
    if (found.size >= MAX_REGION_ITEMS) break;
  }

  if (!found.size) return null;
  const items = Array.from(found.values()).slice(0, MAX_REGION_ITEMS);
  const text = clipText(
    items
      .map((item) => `[${targetKindLabel(item.kind)}] ${item.label}\n${item.text}`.trim())
      .join('\n\n'),
  );
  return {
    id: nextId('region'),
    kind: 'region',
    label: `选中 ${items.length} 项`,
    text,
    snippet: snippetOf(items.map((item) => item.label).join(' / ')),
    items,
  };
}

/**
 * The keyboard fallback: if a control or text block has focus, pointing at the
 * page is not required. The normal hover/selection path remains the default.
 */
export function readFocusedTarget(): CursorTarget | null {
  if (typeof document === 'undefined') return null;
  const active = document.activeElement;
  if (
    !(active instanceof HTMLElement) ||
    active === document.body ||
    active === document.documentElement ||
    isCursorUi(active) ||
    !visible(active)
  ) {
    return null;
  }
  return targetFromElement(active);
}

export function flattenTargets(targets: CursorTarget[]): CursorTarget[] {
  const out: CursorTarget[] = [];
  const seen = new Set<string>();
  for (const target of targets) {
    if (target.kind === 'region' && target.items?.length) {
      for (const item of flattenTargets(target.items)) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          out.push(item);
        }
      }
      continue;
    }
    if (!seen.has(target.id)) {
      seen.add(target.id);
      out.push(target);
    }
  }
  return out;
}

export function collectImageTargets(targets: CursorTarget[]): CursorTarget[] {
  const seen = new Set<string>();
  const out: CursorTarget[] = [];
  for (const target of flattenTargets(targets)) {
    if (target.kind !== 'image' || !target.src || seen.has(target.src)) continue;
    seen.add(target.src);
    out.push(target);
    if (out.length >= 4) break;
  }
  return out;
}

export function targetHasText(target: CursorTarget): boolean {
  return (
    (target.kind === 'text' ||
      target.kind === 'selection' ||
      target.kind === 'table' ||
      target.kind === 'story' ||
      target.kind === 'page' ||
      target.kind === 'project') &&
    Boolean(target.text.trim())
  );
}

export function targetCapabilities(targets: CursorTarget[]) {
  const flat = flattenTargets(targets);
  const textTargets = flat.filter(targetHasText);
  const images = collectImageTargets(targets);
  return {
    flat,
    textTargets,
    images,
    hasText: textTargets.length > 0,
    hasImage: images.length > 0,
    imageCount: images.length,
    hasTable: flat.some((target) => target.kind === 'table' || Boolean(target.table)),
    multiple: flat.length > 1 || images.length > 1,
  };
}

export function buildChartFromTable(
  table: CursorTable | undefined,
  fallbackTitle: string,
): CursorChartData | null {
  if (!table || !table.rows.length) return null;
  const columnCount = Math.max(
    table.headers.length,
    ...table.rows.map((row) => row.length),
  );
  if (columnCount < 2) return null;

  const numeric = (value: string) => {
    const cleaned = value.replace(/[,，\s]/g, '').replace(/[¥￥$€]/g, '');
    const match = cleaned.match(/[-+]?\d+(?:\.\d+)?/);
    if (!match) return null;
    const number = Number(match[0]);
    return Number.isFinite(number) ? number : null;
  };

  let bestColumn = -1;
  let bestScore = 0;
  for (let column = 1; column < columnCount; column += 1) {
    const score = table.rows.filter((row) => numeric(row[column] ?? '') !== null).length;
    if (score > bestScore) {
      bestScore = score;
      bestColumn = column;
    }
  }
  if (bestColumn < 0) return null;

  const entries = table.rows
    .map((row, index) => ({
      label: (row[0] || `第 ${index + 1} 项`).trim().slice(0, 24),
      value: numeric(row[bestColumn] ?? ''),
    }))
    .filter((entry): entry is { label: string; value: number } => entry.value !== null)
    .slice(0, 8);
  if (!entries.length) return null;

  const header = table.headers[bestColumn]?.trim() || `第 ${bestColumn + 1} 列`;
  const unit = entries.length && table.rows.some((row) => (row[bestColumn] ?? '').includes('%'))
    ? '%'
    : undefined;

  return {
    title: `${fallbackTitle} · ${header}`.slice(0, 72),
    labels: entries.map((entry) => entry.label),
    values: entries.map((entry) => entry.value),
    unit,
  };
}

export function buildContextBlock(targets: CursorTarget[], maxChars = 6000): string {
  const flat = flattenTargets(targets).slice(0, 6);
  if (!flat.length) return '';
  const blocks = flat.map((target, index) => {
    const heading = `[${index + 1}] ${targetKindLabel(target.kind)}「${target.label}」`;
    return [heading, target.text.trim()].filter(Boolean).join('\n');
  });
  const whole = blocks.join('\n\n');
  return whole.length > maxChars ? `${whole.slice(0, maxChars - 1)}…` : whole;
}

export function contextSummary(targets: CursorTarget[]): string {
  const flat = flattenTargets(targets);
  if (!flat.length) return '';
  return flat
    .slice(0, 3)
    .map((target) => `${targetKindLabel(target.kind)}「${target.label}」`)
    .join('、') + (flat.length > 3 ? ` 等 ${flat.length} 项` : '');
}

export function getInlineField(target: CursorTarget): HTMLInputElement | HTMLTextAreaElement | null {
  if (target.field) return target.field;
  if (target.element instanceof HTMLInputElement || target.element instanceof HTMLTextAreaElement) {
    return target.element;
  }
  // Only a story-node target may borrow its panel's textarea. A page target
  // must never fall back to "the first field on the page".
  return null;
}

export function canApplyInline(target: CursorTarget | undefined): boolean {
  if (!target) return false;
  const field = getInlineField(target);
  if (!field || field.disabled || field.readOnly) return false;
  if (field instanceof HTMLInputElement) {
    const type = (field.type || 'text').toLowerCase();
    if (field.type === 'password') return false;
    if (!new Set(['text', 'search', 'email', 'url', 'tel', 'number']).has(type)) return false;
  }
  return true;
}

function setFieldValue(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(field, value);
  else field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

export function applyTargetText(target: CursorTarget, text: string): CursorTextUndo | null {
  const field = getInlineField(target);
  if (!field || !canApplyInline(target)) return null;
  const previous = field.value;
  const previousStart = field.selectionStart ?? previous.length;
  const previousEnd = field.selectionEnd ?? previous.length;

  let next = text;
  let afterStart = text.length;
  let afterEnd = text.length;
  if (target.range) {
    const start = Math.max(0, Math.min(previous.length, target.range.start));
    const end = Math.max(start, Math.min(previous.length, target.range.end));
    next = previous.slice(0, start) + text + previous.slice(end);
    afterStart = start + text.length;
    afterEnd = afterStart;
  }

  field.focus({ preventScroll: true });
  setFieldValue(field, next);
  try {
    field.setSelectionRange(afterStart, afterEnd);
  } catch {
    // Some input types do not support selection ranges; the value still applied.
  }
  return {
    targetId: target.id,
    label: target.label,
    field,
    previous,
    selectionStart: previousStart,
    selectionEnd: previousEnd,
    afterStart,
    afterEnd,
  };
}

export function undoTargetText(undo: CursorTextUndo) {
  const { field } = undo;
  if (!field.isConnected) return;
  field.focus({ preventScroll: true });
  setFieldValue(field, undo.previous);
  try {
    field.setSelectionRange(undo.selectionStart, undo.selectionEnd);
  } catch {
    // Same input-type caveat as above.
  }
}
