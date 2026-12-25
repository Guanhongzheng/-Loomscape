import { describe, expect, it } from 'vitest';
import { isCursorAction } from './actions';
import {
  CURSOR_COMMANDS,
  cursorCommandGuide,
  matchCursorCommand,
  quickCursorCommands,
} from './commands';

describe('cursor command registry', () => {
  it('contains only declarative whitelisted actions', () => {
    for (const command of CURSOR_COMMANDS) {
      expect(command.actions.length, command.id).toBeGreaterThan(0);
      for (const action of command.actions) expect(isCursorAction(action), command.id).toBe(true);
    }
  });

  it('matches aliases and maps to the same actions as the local planner', () => {
    expect(matchCursorCommand('打开光标记忆')?.id).toBe('open-memory');
    expect(matchCursorCommand('时间线')?.actions).toEqual([
      { action: 'navigate', path: '/studio/timeline' },
    ]);
    expect(matchCursorCommand('打开设置')?.id).toBe('open-settings');
    expect(matchCursorCommand('写一个城市夜晚的提纲')).toBeNull();
  });

  it('keeps the current page out of quick commands and guides the model', () => {
    const quick = quickCursorCommands('/studio/cursor-memory');
    expect(quick.map((command) => command.id)).not.toContain('open-memory');
    expect(quick.length).toBeGreaterThan(0);
    expect(cursorCommandGuide()).toContain('「光标记忆」');
  });
});
