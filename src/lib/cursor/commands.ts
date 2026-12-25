import type { CursorAction } from './actions';

export type CursorCommandGroup = 'navigate' | 'create' | 'utility';

export type CursorCommand = {
  id: string;
  label: string;
  description: string;
  aliases: string[];
  group: CursorCommandGroup;
  actions: CursorAction[];
  /** Shown in the cursor's quick-command strip. */
  quick?: boolean;
  path?: string;
};

/**
 * One source of truth for cursor commands that are safe to execute without a
 * model. The local planner, quick-command strip and the model planner prompt
 * all read this table.
 */
export const CURSOR_COMMANDS: CursorCommand[] = [
  {
    id: 'open-overview',
    label: '总览',
    description: '回到工作台总览',
    aliases: ['总览', '回到总览', '工作台总览'],
    group: 'navigate',
    actions: [{ action: 'openWorkspace' }],
    quick: true,
    path: '/studio',
  },
  {
    id: 'open-home',
    label: '首页',
    description: '回到产品首页',
    aliases: ['首页', '回到首页', '简介'],
    group: 'navigate',
    actions: [{ action: 'navigate', path: '/' }],
  },
  {
    id: 'open-text',
    label: '文本创作',
    description: '打开文本创作工作台',
    aliases: ['文本创作', '写作', '文本'],
    group: 'create',
    actions: [{ action: 'openTool', tool: 'text' }],
    path: '/studio/create?tab=text',
  },
  {
    id: 'open-image',
    label: '图像创作',
    description: '打开图像创作工作台',
    aliases: ['图像创作', '图片创作', '图像', '图片'],
    group: 'create',
    actions: [{ action: 'openTool', tool: 'image' }],
    path: '/studio/create?tab=image',
  },
  {
    id: 'open-video',
    label: '视频创作',
    description: '打开视频创作工作台',
    aliases: ['视频创作', '影像创作', '视频', '影像'],
    group: 'create',
    actions: [{ action: 'openTool', tool: 'video' }],
    path: '/studio/create?tab=video',
  },
  {
    id: 'open-voice',
    label: '声音创作',
    description: '打开声音创作工作台',
    aliases: ['声音创作', '音频创作', '声音', '音频'],
    group: 'create',
    actions: [{ action: 'openTool', tool: 'voice' }],
    path: '/studio/create?tab=voice',
  },
  {
    id: 'open-story',
    label: '故事创作',
    description: '打开故事创作工作台',
    aliases: ['故事创作', '分镜', '故事'],
    group: 'create',
    actions: [{ action: 'openTool', tool: 'story' }],
    path: '/studio/create?tab=story',
  },
  {
    id: 'open-chat',
    label: '对话',
    description: '打开对话与知识库',
    aliases: ['对话', '聊天', '打开对话'],
    group: 'navigate',
    actions: [{ action: 'navigate', path: '/studio/chat' }],
    quick: true,
    path: '/studio/chat',
  },
  {
    id: 'open-timeline',
    label: '时间线',
    description: '打开作品、对话与素材时间线',
    aliases: ['时间线', '打开时间线', '看时间线'],
    group: 'navigate',
    actions: [{ action: 'navigate', path: '/studio/timeline' }],
    quick: true,
    path: '/studio/timeline',
  },
  {
    id: 'open-memory',
    label: '光标记忆',
    description: '查看 AI 光标最近完成的任务',
    aliases: ['光标记忆', '打开光标记忆', '打开记忆', '记忆'],
    group: 'navigate',
    actions: [{ action: 'navigate', path: '/studio/cursor-memory' }],
    quick: true,
    path: '/studio/cursor-memory',
  },
  {
    id: 'open-social',
    label: '社交',
    description: '打开协作与社交',
    aliases: ['社交', '打开社交', '群聊', '好友'],
    group: 'navigate',
    actions: [{ action: 'navigate', path: '/studio/social' }],
    quick: true,
    path: '/studio/social',
  },
  {
    id: 'open-shared',
    label: '共享空间',
    description: '打开共享空间',
    aliases: ['共享空间', '打开共享空间', '共享'],
    group: 'navigate',
    actions: [{ action: 'navigate', path: '/studio/shared' }],
    quick: true,
    path: '/studio/shared',
  },
  {
    id: 'open-settings',
    label: '设置',
    description: '打开模型与数据设置',
    aliases: ['设置', '打开设置', '模型设置'],
    group: 'utility',
    actions: [{ action: 'openSettings' }],
    quick: true,
    path: '/studio/settings',
  },
  {
    id: 'open-profile',
    label: '个人资料',
    description: '打开个人资料页',
    aliases: ['个人资料', '资料', '打开个人资料'],
    group: 'navigate',
    actions: [{ action: 'navigate', path: '/studio/profile' }],
  },
  {
    id: 'open-eval',
    label: '模型评测',
    description: '打开本地模型评测',
    aliases: ['模型评测', '评测', '打开模型评测'],
    group: 'utility',
    actions: [{ action: 'navigate', path: '/studio/settings/eval' }],
  },
  {
    id: 'ask-page',
    label: '读一遍这页',
    description: '让光标说明当前页面的标题和主要控件',
    aliases: ['读一遍这页', '问这页', '看看这页'],
    group: 'utility',
    actions: [{ action: 'askPage' }],
  },
];

function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。,.!！?？:：;；"'“”‘’()（）[\]【】]/g, '');
}

export function matchCursorCommand(text: string): CursorCommand | null {
  const needle = normalise(text);
  if (!needle) return null;
  for (const command of CURSOR_COMMANDS) {
    const names = [command.label, ...command.aliases].map(normalise);
    if (names.includes(needle)) return command;
  }
  return null;
}

/** Quick commands for the menu, keeping the current destination out of the way. */
export function quickCursorCommands(pathname: string, limit = 5): CursorCommand[] {
  return CURSOR_COMMANDS.filter((command) => command.quick && command.path !== pathname).slice(
    0,
    limit,
  );
}

/** Compact guide appended to the model planner's system prompt. */
export function cursorCommandGuide(): string {
  return CURSOR_COMMANDS.map(
    (command) =>
      `- 「${command.label}」→ ${JSON.stringify({ steps: command.actions })}`,
  ).join('\n');
}
