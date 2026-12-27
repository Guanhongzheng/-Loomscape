export type ChangelogKind = 'new' | 'fix' | 'refactor';

export type ChangelogEntry = {
  version: string;
  date: string;
  items: Array<{ kind: ChangelogKind; text: string }>;
};

/** The most recent release is always first. */
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.18.2',
    date: '2026-12-27',
    items: [
      { kind: 'new', text: '六套色卡的浅色强调色统一到主题同色系，统计块、链接、语气提示与首页画布跟随当前主题' },
      { kind: 'refactor', text: '图像、故事板、视频、语音工作台改为全高布局与内部滚动，图像提示词框支持自动增高' },
      { kind: 'fix', text: '语音波形、首页加载光晕与应用图标不再残留固定铜色' },
      { kind: 'refactor', text: '清理仓库中不应展示的自动生成开发说明、内部计划文档与本地工具痕迹' },
      { kind: 'new', text: '补充 docs/development.md 开发说明，覆盖环境、架构、测试与发布流程' },
    ],
  },
  {
    version: '0.18.1',
    date: '2026-12-26',
    items: [
      { kind: 'new', text: '设置目录分组标题增加强调条与图标底座，字号提升到 15px 并支持目录内部滚动' },
      { kind: 'new', text: '模型来源选择云端 API 时折叠本地模型库，选择本地模型时折叠对应模型通道' },
    ],
  },
  {
    version: '0.18.0',
    date: '2026-12-26',
    items: [
      { kind: 'new', text: '设置页目录分组标题与条目字号整体放大，长目录更易扫描' },
      { kind: 'new', text: '“模型与连接”按模型来源、模型通道、本地模型和调度策略重新组织' },
      { kind: 'new', text: '模型通道改用顶部通道切换，文本端点迁入统一通道并补齐备用视觉模型' },
    ],
  },
  {
    version: '0.17.1',
    date: '2026-12-26',
    items: [
      { kind: 'fix', text: '修复 IPv4-mapped 地址校验误判导致的「不允许访问内网地址」，公网 API 恢复可用' },
      { kind: 'fix', text: '模型与连接的服务商按来源分组、标记默认项，模型支持常用列表与自定义 ID' },
      { kind: 'new', text: '新增 ALLOW_PRIVATE_UPSTREAM，用于受信任部署连接本机/局域网模型' },
    ],
  },
  {
    version: '0.17.0',
    date: '2026-12-25',
    items: [
      { kind: 'new', text: 'AI 光标新增统一命令注册表、命令面板与当前页快捷入口' },
      { kind: 'new', text: '光标交接总线支持队列，声音、视频、文本、图像、故事板和对话可连续带入上下文' },
      { kind: 'new', text: '新增图片上下文动作：看图解释、提取文字、加入对话，以及文本转配音、做视频' },
      { kind: 'new', text: '新增光标快捷键：Alt+Shift+P 命令面板、M 记忆、Z 撤销、. 重复上次、H 快捷键提示' },
    ],
  },
  {
    version: '0.16.0',
    date: '2026-12-25',
    items: [
      { kind: 'refactor', text: '升级 AI SDK 7、Zod 4、Zustand 5、Vitest 5 与 Vite 8，运行环境要求 Node 22.12 以上' },
      { kind: 'fix', text: '聊天客户端迁移到 UIMessage 与 DefaultChatTransport，消息正文改由 parts 承载' },
      { kind: 'fix', text: '聊天服务端改用 UI 消息流、inputSchema 与 stopWhen，OpenAI 兼容端点走 chat completions' },
      { kind: 'fix', text: '依赖审计清零，CI 增加生产与开发依赖审计步骤' },
      { kind: 'fix', text: '光标记忆按本机身份隔离，切换账号不再混用最近任务' },
    ],
  },
  {
    version: '0.15.0',
    date: '2026-12-25',
    items: [
      { kind: 'refactor', text: '升级 Next.js 16、React 19 与 ESLint 9 工具链，构建改用 webpack 兼容既有模型运行时配置' },
      { kind: 'fix', text: '适配 Next.js 16 的异步 cookies/headers、异步页面参数与 proxy 约定' },
    ],
  },
  {
    version: '0.14.0',
    date: '2026-12-25',
    items: [
      { kind: 'fix', text: 'API 路由增加同源校验后的限流；生产环境使用服务器默认 Key 需要登录云端账号' },
      { kind: 'fix', text: '上游端点校验 DNS、拒绝私网地址、HTTP 与重定向，防止请求转发到内网' },
      { kind: 'fix', text: '备份默认移除 provider API Key；清空本地数据覆盖光标记忆、光标模式与界面偏好' },
      { kind: 'fix', text: 'CI 的 E2E 在缺少 Supabase secret 时回退访客路径，并加载公开 .env 配置' },
      { kind: 'fix', text: 'DeepSeek 预设更新为 deepseek-flash / deepseek-v4-pro，并保留旧模型别名' },
    ],
  },
  {
    version: '0.13.0',
    date: '2026-12-24',
    items: [
      { kind: 'new', text: '日常导航新增「光标记忆」，可查看 AI 光标最近任务与页面路径' },
      { kind: 'new', text: '设置新增 AI 光标设置，可切换自动/开启/关闭并管理记忆' },
    ],
  },
  {
    version: '0.12.0',
    date: '2026-12-23',
    items: [
      { kind: 'new', text: '外部端点新增视觉通道，默认接入 SiliconFlow PaddleOCR-VL-1.5' },
      { kind: 'new', text: '聊天附图优先使用独立视觉端点，未配置时回退文本端点的备用视觉模型' },
    ],
  },
  {
    version: '0.11.4',
    date: '2026-12-23',
    items: [
      { kind: 'new', text: '外部端点统一改选 SiliconFlow：图像 Kolors、嵌入 BGE-M3、语音 XingChenGSR' },
    ],
  },
  {
    version: '0.11.3',
    date: '2026-12-23',
    items: [
      { kind: 'new', text: 'README 补充外部端点各服务商官网入口' },
    ],
  },
  {
    version: '0.11.2',
    date: '2026-12-23',
    items: [
      { kind: 'fix', text: '明确 API Key 提示：未配置服务器默认 Key 时可直接填写本机 Key 后保存使用' },
    ],
  },
  {
    version: '0.11.1',
    date: '2026-12-23',
    items: [
      { kind: 'fix', text: '移除个人中心右侧重复退出按钮，右上角退出登录加入磁吸' },
      { kind: 'fix', text: '设置页移除右上角模型评测按钮，仅保留本机性能入口' },
      { kind: 'fix', text: '移除设置页色卡区域的重复小字' },
      { kind: 'refactor', text: 'README 精简为面向使用者的产品与部署说明' },
    ],
  },
  {
    version: '0.11.0',
    date: '2026-12-23',
    items: [
      { kind: 'new', text: '云端模型 ID 与端点集中到 model-routes 配置层，迁移端点只需改一处' },
      { kind: 'new', text: '图像、嵌入、语音外部端点默认使用 SiliconFlow 开源模型与默认开源 Key' },
      { kind: 'new', text: 'API Key 界面显示服务器默认 Key 状态，并新增 /api/keys 只读状态接口' },
      { kind: 'fix', text: '保留自定义 Base URL；服务端解析按模型路由与 provider Key 回退' },
    ],
  },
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
