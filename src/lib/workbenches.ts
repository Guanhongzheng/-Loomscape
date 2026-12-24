import {
  History,
  LayoutGrid,
  MessagesSquare,
  MousePointer2,
  Settings2,
  Share2,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react';

export type WorkbenchTile = {
  href: string;
  index: string;
  title: string;
  desc: string;
  meta: string;
  icon: LucideIcon;
  span: string;
};

const OVERVIEW: WorkbenchTile = {
  href: '/studio',
  index: '00',
  title: '总览',
  desc: '',
  meta: '',
  icon: LayoutGrid,
  span: '',
};

const CREATE: WorkbenchTile = {
  href: '/studio/create',
  index: '01',
  title: '创作',
  desc: '文本、图像、影像、声音、故事，五个工具收在同一个模块里。',
  meta: 'text · image · video · audio · story',
  icon: Sparkles,
  span: '',
};

const CHAT: WorkbenchTile = {
  href: '/studio/chat',
  index: '02',
  title: '对话',
  desc: '多轮流式问答，先检索知识库再作答，引用逐条可查。',
  meta: 'stream · rag · citation',
  icon: MessagesSquare,
  span: '',
};

const SOCIAL: WorkbenchTile = {
  href: '/studio/social',
  index: '03',
  title: '社交',
  desc: '用云端 UID 建立通讯录，私聊、群聊与公告跨设备同步。',
  meta: 'uid · contact · realtime',
  icon: Users,
  span: '',
};

const SHARED: WorkbenchTile = {
  href: '/studio/shared',
  index: '06',
  title: '共享空间',
  desc: '把作品分享到云端，也能收藏好友的空间创作。',
  meta: 'share · discover · remix',
  icon: Share2,
  span: '',
};

const SETTINGS: WorkbenchTile = {
  href: '/studio/settings',
  index: '04',
  title: '设置',
  desc: '引擎、端点、密钥与记忆。全部存在本机。',
  meta: 'engine · endpoint · data',
  icon: Settings2,
  span: '',
};

const TIMELINE: WorkbenchTile = {
  href: '/studio/timeline',
  index: '05',
  title: '时间线',
  desc: '作品、对话与素材的统一时间线。',
  meta: 'local archive',
  icon: History,
  span: '',
};

const CURSOR_MEMORY: WorkbenchTile = {
  href: '/studio/cursor-memory',
  index: '07',
  title: '光标记忆',
  desc: 'AI 光标最近完成的任务、动作与页面路径。',
  meta: 'cursor · memory · local',
  icon: MousePointer2,
  span: '',
};

export const WORKBENCHES: WorkbenchTile[] = [CREATE, CHAT, SOCIAL, SETTINGS];

/** All studio destinations in display order; used for route titles too. */
export const DOCK: WorkbenchTile[] = [
  OVERVIEW,
  CREATE,
  CHAT,
  TIMELINE,
  CURSOR_MEMORY,
  SOCIAL,
  SHARED,
  SETTINGS,
];

/**
 * The desktop rail gives the four daily destinations the most weight and
 * keeps social under its own "连接" label. Settings hangs off the bottom so it
 * never competes with the work itself.
 */
export const RAIL_GROUPS: Array<{ id: string; label: string; items: WorkbenchTile[] }> = [
  { id: 'daily', label: '日常', items: [OVERVIEW, CREATE, CHAT, TIMELINE, CURSOR_MEMORY] },
  { id: 'connect', label: '连接', items: [SOCIAL, SHARED] },
];

export const SYSTEM_NAV: WorkbenchTile[] = [SETTINGS];

/** Phones keep the daily four at thumb height; the rest lives in "更多". */
export const MOBILE_NAV: WorkbenchTile[] = [OVERVIEW, CREATE, CHAT, TIMELINE];

export const KIND_LABEL: Record<string, string> = {
  text: '文本',
  image: '图像',
  video: '影像',
  voice: '声音',
  story: '故事',
};

export const KIND_HREF: Record<string, string> = {
  text: '/studio/create?tab=text',
  image: '/studio/create?tab=image',
  video: '/studio/create?tab=video',
  voice: '/studio/create?tab=voice',
  story: '/studio/create?tab=story',
};
