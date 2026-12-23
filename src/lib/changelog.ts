export type ChangelogKind = 'new' | 'fix' | 'refactor';

export type ChangelogEntry = {
  version: string;
  date: string;
  items: Array<{ kind: ChangelogKind; text: string }>;
};

/** The most recent release is always first. */
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.10.1',
    date: '2026-12-23',
    items: [
      { kind: 'new', text: 'AI 框模型列表增加“使用 API”按钮，未配置时置灰' },
      { kind: 'fix', text: '去掉 AI 框滚动条，统一内容间距与输入框底部留白' },
    ],
  },
  {
    version: '0.10.0',
    date: '2026-12-23',
    items: [
      { kind: 'new', text: 'AI 框加入色卡，并支持点击、填写与选择页面控件' },
      { kind: 'new', text: 'AI 框上下文区域增加独立选框' },
      { kind: 'fix', text: 'AI 框拖动后点击内部控件不再跳回原位' },
      { kind: 'fix', text: 'AI 框模型状态与所选模型路由保持一致' },
      { kind: 'fix', text: '个人中心移除账号与快捷入口卡片，重做资料区' },
      { kind: 'refactor', text: 'AI 框精简按钮、与聊天入口分离并扩大页面控制能力' },
    ],
  },
  {
    version: '0.9.0',
    date: '2026-12-23',
    items: [
      { kind: 'new', text: '个人中心：资料、统计与自己的共享空间入口' },
      { kind: 'new', text: '设置页加入可原位展开的更新日志' },
      { kind: 'fix', text: '折叠导航的个人资料入口更清晰、更好点按' },
      { kind: 'fix', text: '创作/对话分享与时间线刷新移入内容框架' },
      { kind: 'refactor', text: '重构 AI 光标浮层、设置导航与编辑资料' },
    ],
  },
  {
    version: '0.8.0',
    date: '2026-12-23',
    items: [
      { kind: 'new', text: '好友申请、双向删除好友、消息撤回与删除' },
      { kind: 'new', text: '创作与对话可分享给好友' },
      { kind: 'new', text: '工作台左导航支持折叠' },
      { kind: 'fix', text: '设置页滚动同步、满幅框架与内层留白' },
      { kind: 'refactor', text: '好友与群聊合并、磁吸导航与创作标签' },
    ],
  },
];

export function latestChangelogVersion(): string {
  return CHANGELOG[0]?.version ?? '0.9.0';
}
