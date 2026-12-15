'use client';

import { compress } from '@/lib/image-utils';
import { remember } from '@/lib/memory';
import { saveProject } from '@/lib/projects';
import { clipText, normaliseText, type CursorTarget } from './context';

function modeLabel(action?: string): string {
  return action ? `cursor:${action}` : 'cursor';
}

async function rememberMaterial(owner: string, kind: 'text' | 'image' | 'story', text: string, tags: string[]) {
  if (text.trim().length < 6) return;
  await remember({
    owner,
    kind,
    text: text.slice(0, 600),
    tags: ['cursor', 'context', ...tags],
  });
}

/** Save one captured target as a local project and add searchable memory. */
export async function saveTargetAsMaterial(owner: string, target: CursorTarget): Promise<boolean> {
  const title = (target.label || 'AI 光标素材').slice(0, 120);
  const summary = (target.snippet || target.text || '').slice(0, 240);
  try {
    if (target.kind === 'image' && target.src) {
      let src = target.src;
      try {
        src = await compress(target.src, 640, 0.8);
      } catch {
        // Remote/cross-origin art can fail to re-encode; the original URL is
        // still a useful pointer in the local archive.
      }
      await saveProject({
        owner,
        kind: 'image',
        title,
        summary,
        payload: { prompt: title, src, mode: 'cursor' },
      });
      await rememberMaterial(owner, 'image', `${title} ${target.text}`, ['image']);
      return true;
    }

    if (target.kind === 'story' && target.text.trim()) {
      const pieces = normaliseText(target.text)
        .split(/\n{2,}/)
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 8);
      await saveProject({
        owner,
        kind: 'story',
        title,
        summary,
        payload: {
          title,
          panels: pieces.map((text) => ({ text, image: null, note: null })),
        },
      });
      await rememberMaterial(owner, 'story', `${title} ${target.text}`, ['story']);
      return true;
    }

    const text = clipText(target.text, 2200);
    if (!text) return false;
    await saveProject({
      owner,
      kind: 'text',
      title,
      summary,
      payload: { brief: title, text, mode: 'cursor', source: target.kind },
    });
    await rememberMaterial(owner, 'text', `${title} ${text}`, ['text']);
    return true;
  } catch {
    return false;
  }
}

export async function saveTextResult(
  owner: string,
  input: { title: string; text: string; action?: string; instruction?: string },
): Promise<boolean> {
  const text = clipText(input.text, 6000);
  if (!text) return false;
  try {
    await saveProject({
      owner,
      kind: 'text',
      title: input.title.slice(0, 120) || 'AI 光标结果',
      summary: text.replace(/\s+/g, ' ').slice(0, 240),
      payload: {
        brief: input.instruction || input.title,
        text,
        mode: modeLabel(input.action),
      },
    });
    await rememberMaterial(owner, 'text', text, ['result']);
    return true;
  } catch {
    return false;
  }
}

export async function saveStoryResult(
  owner: string,
  input: { title: string; panels: string[]; action?: string },
): Promise<boolean> {
  const panels = input.panels.map((text) => text.trim()).filter(Boolean).slice(0, 8);
  if (!panels.length) return false;
  try {
    await saveProject({
      owner,
      kind: 'story',
      title: input.title.slice(0, 120) || 'AI 光标分镜',
      summary: panels.join(' ').slice(0, 240),
      payload: {
        title: input.title,
        panels: panels.map((text) => ({ text, image: null, note: null })),
        mode: modeLabel(input.action),
      },
    });
    await rememberMaterial(owner, 'story', panels.join(' '), ['result', 'story']);
    return true;
  } catch {
    return false;
  }
}

export async function saveChartResult(
  owner: string,
  input: { title: string; labels: string[]; values: number[]; unit?: string; action?: string },
): Promise<boolean> {
  const text = input.labels
    .map((label, index) => `${label}: ${input.values[index] ?? 0}${input.unit ?? ''}`)
    .join('\n');
  if (!text) return false;
  try {
    await saveProject({
      owner,
      kind: 'text',
      title: input.title.slice(0, 120) || 'AI 光标图表',
      summary: text.replace(/\s+/g, ' ').slice(0, 240),
      payload: {
        brief: input.title,
        text,
        chart: { labels: input.labels, values: input.values, unit: input.unit },
        mode: modeLabel(input.action),
      },
    });
    await rememberMaterial(owner, 'text', `${input.title}\n${text}`, ['chart']);
    return true;
  } catch {
    return false;
  }
}
