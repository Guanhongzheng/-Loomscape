import type { Project } from '@/lib/projects';
import type { CursorTarget } from './context';

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function panelText(panels: unknown): string[] {
  if (!Array.isArray(panels)) return [];
  return panels
    .map((panel) => {
      if (typeof panel === 'string') return panel.trim();
      if (panel && typeof panel === 'object') {
        return stringValue((panel as { text?: unknown }).text);
      }
      return '';
    })
    .filter(Boolean);
}

function labelText(value: string, max = 110): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/**
 * Turn a saved local project into an AI-cursor context target. This is the
 * bridge between the project library and the pointer: a recent file can be
 * pointed at, handed off, summarized, archived again or compared.
 */
export function projectToTarget(project: Project): CursorTarget {
  const payload = project.payload ?? {};
  const panels = panelText(payload.panels);
  const text = (
    stringValue(payload.text) ||
    panels.join('\n\n') ||
    stringValue(payload.prompt) ||
    stringValue(payload.brief) ||
    project.summary
  ).slice(0, 2200);
  const label = (project.title || '未命名作品').slice(0, 80);
  const base = {
    id: `project:${project.id}`,
    label,
    text,
    snippet: labelText(text || label),
  };

  if (project.kind === 'image') {
    const src = stringValue(payload.src) || stringValue(payload.image);
    if (src) return { ...base, kind: 'image', src };
  }
  if (project.kind === 'story') return { ...base, kind: 'story' };
  if (project.kind === 'text') return { ...base, kind: 'text' };
  return { ...base, kind: 'project', projectKind: project.kind };
}
