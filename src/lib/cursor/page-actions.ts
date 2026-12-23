'use client';

import { isVisibleElement } from './dom';

export type PageControlKind =
  | 'button'
  | 'link'
  | 'input'
  | 'textarea'
  | 'select'
  | 'tab'
  | 'switch'
  | 'checkbox'
  | 'summary'
  | 'other';

export type PageControl = {
  id: string;
  label: string;
  role: string;
  kind: PageControlKind;
};

const CONTROL_SELECTOR = [
  'button',
  'a[href]',
  'input',
  'textarea',
  'select',
  '[role="button"]',
  '[role="tab"]',
  '[role="switch"]',
  '[role="menuitem"]',
  'summary',
  '[data-cursor-id]',
].join(', ');

const AI_UI = '.cursor-mode-menu, .cursor-mode-pointer, .cursor-mode-region, .cursor-mode-select-hud';

function normalized(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。,.!！?？:：;；"'“”‘’()（）[\]【】]/g, '');
}

function labelOf(element: HTMLElement): string {
  const aria = element.getAttribute('aria-label')?.trim();
  if (aria) return aria.slice(0, 100);
  const label = element.getAttribute('data-cursor-label')?.trim();
  if (label) return label.slice(0, 100);
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const wrapping = element.closest('label')?.innerText?.replace(/\s+/g, ' ').trim();
    if (wrapping) return wrapping.slice(0, 100);
    const placeholder = element.placeholder?.trim();
    if (placeholder) return placeholder.slice(0, 100);
    const name = element.getAttribute('name')?.trim();
    if (name) return name.replace(/[_-]+/g, ' ').slice(0, 100);
  }
  if (element instanceof HTMLSelectElement) {
    const wrapping = element.closest('label')?.innerText?.replace(/\s+/g, ' ').trim();
    if (wrapping) return wrapping.slice(0, 100);
  }
  const text = element.innerText?.replace(/\s+/g, ' ').trim() || element.textContent?.replace(/\s+/g, ' ').trim();
  if (text) return text.slice(0, 100);
  const title = element.getAttribute('title')?.trim();
  return (title ?? '').slice(0, 100);
}

function kindOf(element: HTMLElement): PageControlKind {
  if (element instanceof HTMLInputElement) {
    if (element.type === 'checkbox') return 'checkbox';
    return 'input';
  }
  if (element instanceof HTMLTextAreaElement) return 'textarea';
  if (element instanceof HTMLSelectElement) return 'select';
  if (element instanceof HTMLButtonElement) return 'button';
  if (element instanceof HTMLAnchorElement) return 'link';
  if (element.tagName === 'SUMMARY') return 'summary';
  const role = element.getAttribute('role');
  if (role === 'tab') return 'tab';
  if (role === 'switch') return 'switch';
  if (role === 'button' || role === 'menuitem') return 'button';
  if (element.hasAttribute('data-cursor-id')) return 'other';
  return 'other';
}

function usable(element: HTMLElement): boolean {
  if (!isVisibleElement(element)) return false;
  if (element.closest(AI_UI)) return false;
  if (element.getAttribute('aria-hidden') === 'true') return false;
  if ((element as HTMLButtonElement).disabled) return false;
  if (element instanceof HTMLInputElement) {
    if (element.type === 'password' || element.type === 'file' || element.type === 'hidden') return false;
  }
  return true;
}

function elementId(element: HTMLElement, index: number): string {
  const own = element.getAttribute('data-cursor-id') || element.id;
  if (own) return own.slice(0, 80);
  const label = labelOf(element).slice(0, 32);
  return `${kindOf(element)}:${label || index}`;
}

function pageControls(): Array<{ element: HTMLElement; control: PageControl }> {
  const seen = new Set<HTMLElement>();
  const rows: Array<{ element: HTMLElement; control: PageControl }> = [];
  for (const element of Array.from(document.querySelectorAll<HTMLElement>(CONTROL_SELECTOR))) {
    if (seen.has(element)) continue;
    seen.add(element);
    if (!usable(element)) continue;
    const label = labelOf(element);
    if (!label) continue;
    const kind = kindOf(element);
    rows.push({
      element,
      control: {
        id: elementId(element, rows.length),
        label,
        role: element.getAttribute('role') || element.tagName.toLowerCase(),
        kind,
      },
    });
  }
  return rows;
}

export function collectPageControls(limit = 80): PageControl[] {
  return pageControls().slice(0, Math.max(1, limit)).map((row) => row.control);
}

function findControl(
  target: string,
  kinds?: PageControlKind[],
): { element: HTMLElement; control: PageControl } | null {
  const needle = normalized(target);
  if (!needle) return null;
  let best: { element: HTMLElement; control: PageControl; score: number } | null = null;
  for (const row of pageControls()) {
    if (kinds && !kinds.includes(row.control.kind)) continue;
    const label = normalized(row.control.label);
    const id = normalized(row.control.id);
    let score = 0;
    if (label === needle || id === needle) score = 1000;
    else if (label.startsWith(needle)) score = 700 - Math.min(100, label.length - needle.length);
    else if (label.includes(needle)) score = 600 - Math.min(100, label.length - needle.length);
    else if (needle.includes(label)) score = 450 - Math.min(100, needle.length - label.length);
    if (score <= 0) continue;
    if (!best || score > best.score) best = { ...row, score };
  }
  return best;
}

export function clickPageControl(target: string): boolean {
  const found = findControl(target, [
    'button',
    'link',
    'tab',
    'switch',
    'checkbox',
    'summary',
    'other',
  ]);
  if (!found) return false;
  found.element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
  found.element.click();
  return true;
}

function dispatchChange(element: HTMLElement) {
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

export async function fillPageControl(target: string, value: string): Promise<boolean> {
  const found = findControl(target, ['input', 'textarea']);
  if (!found) return false;
  const field = found.element;
  field.focus({ preventScroll: true });
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    const proto =
      field instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(field, value);
    else field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  return false;
}

export async function selectPageControl(target: string, value: string): Promise<boolean> {
  const found = findControl(target, ['select']);
  if (!found) return false;
  const field = found.element;
  if (!(field instanceof HTMLSelectElement)) return false;
  const needle = normalized(value);
  const option =
    Array.from(field.options).find(
      (item) => normalized(item.value) === needle || normalized(item.textContent ?? '') === needle,
    ) ??
    Array.from(field.options).find(
      (item) =>
        normalized(item.value).includes(needle) ||
        normalized(item.textContent ?? '').includes(needle),
    );
  if (!option) return false;
  field.focus({ preventScroll: true });
  field.value = option.value;
  dispatchChange(field);
  return true;
}
