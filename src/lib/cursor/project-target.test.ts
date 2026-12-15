import { describe, expect, it } from 'vitest';
import type { Project } from '@/lib/projects';
import { projectToTarget } from './project-target';

function project(
  kind: Project['kind'],
  payload: Record<string, unknown>,
  extra: Partial<Project> = {},
): Project {
  return {
    id: `${kind}-1`,
    owner: 'local',
    kind,
    title: `${kind} 作品`,
    summary: '摘要',
    payload,
    createdAt: 1,
    updatedAt: 2,
    ...extra,
  };
}

describe('recent project context', () => {
  it('maps text projects to text targets', () => {
    const target = projectToTarget(project('text', { text: '项目正文' }));
    expect(target).toMatchObject({
      id: 'project:text-1',
      kind: 'text',
      label: 'text 作品',
      text: '项目正文',
    });
  });
  it('keeps image sources so image actions are still available', () => {
    const target = projectToTarget(project('image', { src: 'data:image/png;base64,abc' }));
    expect(target.kind).toBe('image');
    expect(target.src).toBe('data:image/png;base64,abc');
    expect(target.text).toBe('摘要');
  });
  it('joins object story panels into a story target', () => {
    const target = projectToTarget(
      project('story', { panels: [{ text: '第一格' }, '第二格', { note: 'only note' }] }),
    );
    expect(target.kind).toBe('story');
    expect(target.text).toBe('第一格\n\n第二格');
  });
  it('keeps other project kinds as project targets', () => {
    const target = projectToTarget(project('video', { prompt: '一段街景' }));
    expect(target.kind).toBe('project');
    expect(target.projectKind).toBe('video');
    expect(target.text).toBe('一段街景');
  });
});
