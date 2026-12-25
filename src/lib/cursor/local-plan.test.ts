import { describe, expect, it } from 'vitest';
import { localPlanFor } from './local-plan';

describe('local cursor understanding', () => {
  it('opens a tool and fills a requested prompt', () => {
    expect(localPlanFor('打开文本创作，写一个城市夜晚的提纲')).toEqual([
      { action: 'openTool', tool: 'text' },
      { action: 'fillPrompt', value: '城市夜晚的提纲' },
    ]);
  });

  it('understands highlight and scroll language', () => {
    expect(localPlanFor('高亮标题，然后滚动到工作台')).toEqual([
      { action: 'highlight', target: '标题' },
      { action: 'scrollTo', target: '工作台' },
    ]);
  });

  it('routes settings and workspace', () => {
    expect(localPlanFor('打开设置')).toEqual([{ action: 'openSettings' }]);
    expect(localPlanFor('回到工作台')).toEqual([{ action: 'openWorkspace' }]);
  });

  it('routes social, shared space, timeline and friend pages', () => {
    expect(localPlanFor('打开共享空间')).toEqual([
      { action: 'navigate', path: '/studio/shared' },
    ]);
    expect(localPlanFor('打开社交')).toEqual([{ action: 'navigate', path: '/studio/social' }]);
    expect(localPlanFor('打开时间线')).toEqual([
      { action: 'navigate', path: '/studio/timeline' },
    ]);
    expect(localPlanFor('打开光标记忆')).toEqual([
      { action: 'navigate', path: '/studio/cursor-memory' },
    ]);
    expect(localPlanFor('打开个人资料')).toEqual([
      { action: 'navigate', path: '/studio/profile' },
    ]);
    expect(localPlanFor('模型评测')).toEqual([
      { action: 'navigate', path: '/studio/settings/eval' },
    ]);
    expect(localPlanFor('查看好友 abcd1234')).toEqual([
      { action: 'navigate', path: '/studio/social/friend/ABCD1234' },
    ]);
  });

  it('understands direct page-control instructions', () => {
    expect(localPlanFor('点击设置')).toEqual([{ action: 'click', target: '设置' }]);
    expect(localPlanFor('把昵称填成夜班')).toEqual([
      { action: 'fill', target: '昵称', value: '夜班' },
    ]);
    expect(localPlanFor('把语气选择为克制')).toEqual([
      { action: 'select', target: '语气', value: '克制' },
    ]);
  });

  it('does not invent a prompt from a bare navigation command', () => {
    expect(localPlanFor('打开文本创作')).toEqual([{ action: 'openTool', tool: 'text' }]);
    expect(localPlanFor('今天天气怎么样')).toEqual([]);
  });
});
