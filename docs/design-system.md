# Loomscape 设计规范

这份规范约束工作台的日常界面。首页的叙事场景、AI 光标和动画装置可以有更强的表现力，但进入工作台后，按钮、卡片、间距和字体层级使用同一套尺度。

## 基础原则

1. **一个页面只有一个视觉主角。** 页面标题在顶栏，内容区用分组标题和操作按钮，不再重复页面标题或编号。
2. **操作可见，不依赖悬停。** 保存、下载、删除、清空等动作必须常显；只有装饰性提示可以随悬停出现。
3. **状态用词统一。** 使用“本机、云端、离线、纯本机”四类状态语言，具体状态词由 `src/lib/runtime-status.ts` 维护。
4. **少一层装饰。** 避免在卡片上再套卡片、在按钮旁再加深色标签；优先级靠字号、留白和颜色，而不是靠更多边框。
5. **可恢复优先。** 破坏性动作二次确认；编辑器优先保存草稿；失败后给出明确的下一步。

## 颜色与表面

- 颜色 token 来自 `src/app/globals.css`：`--paper`、`--surface`、`--sunken`、`--ink`、`--muted`、`--line`、`--accent`、`--copper`。工作台通过 `.studio-dark` 覆盖到对应色卡的夜间表面。
- 深色工作台使用 `neu` / `neu-sm` / `neu-inset` 三档表面。卡片不要再叠加多层 `backdrop-blur`；外壳的主区域已经不使用额外模糊。
- 正文和重要标签必须使用 `--ink` 或 `--muted` 的实色，不依赖低透明度的 `text-white/30` 一类颜色表达信息。状态色只做点缀，不能是唯一的信息载体。
- 新增颜色先考虑 palette token，不要硬编码新的紫/灰/米色。
- 首页导览的浅色预览卡使用 `intro-stage` / `intro-paper` 的多层色卡渐变和 `backdrop-filter` 霜面；主卡片模糊上限 18px、暗色壳 16px，内层小卡不再叠加 blur；内部白玻璃由 `.intro-palette` 映射到当前色卡的 `--surface`、`--sunken`、`--line`，并叠加 accent→copper 方向渐变；不要再写死浅紫、米白或白色透明度。
- 导览卡片统一加 `data-spotlight` 与 `SpotlightRing`。嵌套卡片只允许距离指针最近的那张进入 `data-spotlight-active`，避免外层与内层同时出现追光。

## 字体层级

语义 token 定义在 `tailwind.config.ts` 的 `fontSize` 中，组件优先使用右侧名称而不是 `text-[18px]`。

| Token | 字号 / 行高 | 用途 |
| --- | --- | --- |
| `text-display` | 30px / 1.2 | 总览大标题、少量空状态主视觉 |
| `text-headline` | 24px / 1.25 | 少量投稿式标题、较大数字 |
| `text-title` | 20px / 1.35 | 区块标题、项目标题、弹窗标题 |
| `text-subtitle` | 17px / 1.4 | 次级区块标题 |
| `text-large` | 15px / 1.5 | 大按钮、少量强调文本 |
| `text-section` | 14px / 1.45 | 卡片标题、表单分组标题 |
| `text-body` | 13.5px / 1.55 | 正文、表单输入、按钮（md） |
| `text-small` | 12.5px / 1.5 | 说明、表单标签、辅助操作 |
| `text-meta` | 11.5px / 1.45 | 时间、数量、状态说明 |
| `text-micro` | 10.5px / 1.4 | 仅用于徽标/极小辅助标记，不要承载主要信息 |

规则：

- 主要信息至少使用 `text-body`；`text-meta` 用于补充信息，`text-micro` 只用于计数徽标或装饰性代码。
- 不在普通工作台界面新增 `text-[Npx]`；确需特殊尺寸时先补充到上面的 scale。
- 字体族：中文界面正文使用 YaHei 栈；`font-mono` 只用于 ID、时间、代码、数字对齐，不再用于整段说明或按钮标签。
- 首页导览统一使用 house sans：英文眉题、页码、标签和数字不再切换 `font-mono` / `font-serif`，层级只靠字号、字重和色彩。
- 导览卡位于霜面之上，二级文字使用实色或至少 84% 不透明度，不能再用 `paper/40` 一类低对比装饰值承载说明。
- 深色和浅色界面使用同一套层级。不要因为换色卡而改变字号层级。

## 间距

统一使用 Tailwind 的 4px 网格，常用台阶：

`4 / 8 / 12 / 16 / 20 / 24 / 32 / 40`

| 场景 | 标准 |
| --- | --- |
| 工作台页面左右留白 | 手机 16px、平板 32px、桌面 40px |
| 页面顶部与分组之间 | `mb-5` / `space-y-5` |
| 设置页大组之间 | `space-y-8` |
| 卡片内部 | 手机 `p-5`、桌面 `md:p-6`；Panel 自动遵守 |
| 卡片与卡片之间 | `gap-5` 或 `space-y-5` |
| 表单控件内部与控件之间 | 控件间距 `gap-2` / `gap-3`，标签与输入 `mb-2` |
| 小标签和图标 | `gap-1.5` |

规则：

- 不引入 `p-[17px]`、`gap-[13px]` 这样的零散间距；组件内需要新的节奏时优先选 4px 网格上的已有值。
- 卡片之间要有 20px 左右的呼吸感；同一张卡内不要把 8px 和 16px 的间隔随意混用。
- 移动端优先减少横向留白，不缩小文字和点击区域。

## 圆角

| Token | 值 | 用途 |
| --- | --- | --- |
| `rounded-control` | 12px | 按钮、输入框、Tab、小型控件 |
| `rounded-card` | 16px | 普通卡片、Panel、空状态 |
| `rounded-panel` | 20px | 大型浮层、侧栏卡片、导航容器 |
| `rounded-modal` | 26px | Dialog / 工作台弹窗 |

按钮无论大小都使用 `rounded-control`；需要胶囊形态的筛选 chip 可以继续使用 `rounded-full`。

## 按钮

唯一标准入口是 `src/components/ui/button.tsx` 和 `button-link.tsx`。业务页面不再手写按钮的布局、高度和圆角。

| Variant | 使用场景 |
| --- | --- |
| `primary` | 每个区域唯一的主操作：开始创作、继续、确认保存 |
| `soft` | 次要但明确的动作：导出、刷新、次要提交 |
| `outline` | 低干扰的次级动作、链接式按钮、行内操作 |
| `ghost` | 取消、关闭、不抢占注意力的动作 |
| `inset` | 全局/面板内部的辅助动作 |

尺寸：

| Size | 高度 | 文字 | 用途 |
| --- | --- | --- | --- |
| `sm` | 36px | `text-small` | 卡片内操作、工具栏、紧凑链接 |
| `md` | 44px | `text-body` | 主要按钮、表单提交（触屏安全） |
| `lg` | 52px | `text-large` | 首页/大弹窗的关键动作 |
| `icon` | 40px | — | 只有一个图标的按钮 |

按钮规则：

- 优先使用 `Button`；需要导航时使用 `ButtonLink`，不要复制两套样式。
- 图标按钮必须有 `aria-label`；图标和文字同时出现时，文字必须说明动作。
- 主要操作不放在悬停层里；禁用状态必须能看出原因，不用低对比度代替解释。
- 破坏性操作使用明确的文案和确认，不能只换一个红色图标。
- 连接操作使用 `Link` / `ButtonLink`，动作使用 `Button`；不要用链接伪装动作，也不要用按钮做路由跳转。

## 卡片

- 标准卡片是 `Panel`（`src/components/studio/workbench.tsx`）：`rounded-card`、`neu` 表面、`p-5 md:p-6`、标题 `text-section`、提示 `text-small`。
- 自定义卡片复用 `neu`/`neu-flat`、`rounded-card`、`p-5 md:p-6`；避免在 `Panel` 内再嵌套一张完整卡片。
- 一个卡片只承载一种阅读任务。标题、说明、主要操作和次要操作的关系保持一致：标题在上，说明紧随，操作用明确的按钮，不把帮助文字做成按钮。
- 图片/素材卡片优先使用清晰的边框和固定比例；不要用玻璃模糊遮住内容。
- 归档、列表等重复项目使用 `list-row` 节奏：`px-5 py-4` 或 `px-4 py-3`，行间用 1px line，hover 只做轻微表面变化。

## 表单与控件

- 表单控件统一来自 `field.tsx`：`rounded-control`、`text-body`、边框与聚焦光晕一致。
- 标签 `text-small`、提示 `text-small`，帮助文字不抢主输入。
- `Segmented`、`Switch`、`Slider` 使用 36–44px 的触控高度；开关和分段控件同样遵循减少动效设置。
- 表单提交按钮位于内容底部，手机和桌面都不依赖横向滚动。

## 弹窗与层级

- 标准 Dialog 使用 `rounded-modal`、`p-6 md:p-7`，标题 `text-title`，说明 `text-small`。
- 弹窗打开时锁定主题；关闭时焦点回到触发点，且使用 `preventScroll`，不能把滚动位置拉回页面顶部。
- 焦点在弹窗内循环；Escape 关闭；遮罩可点击关闭。
- 首页登录/色卡弹窗保持浅色画布，工作台内弹窗保持深色语境，避免跨层混色。
- AI 光标永远位于普通工作台浮层之上；它的提示条只在进入时短暂出现，退出通过 Esc 和菜单中的明确入口完成。

## 动效

- 交互反馈集中在 150–300ms；只使用 `transform`、`opacity` 和颜色属性。
- `prefers-reduced-motion` 与低功耗模式会关闭装饰性动画；组件里的 Framer Motion 过渡也要读取 `useReducedMotion()`。
- 不新增持续循环动画；装饰性的 3D/光效放在首页和低功耗开关之外。
- 卡片追光只描边、不铺满卡面：指针位置写入 `--spot-x/--spot-y`，边缘高光由径向渐变和矩形遮罩生成；触控设备与低功耗模式不启用。
- 磁吸按钮作用于共用 `Button`/`ButtonLink` 以及首页顶部导航标签按钮：最大位移 6px，按下缩至 0.96，松开由弹簧回到原位；减少动效时关闭位移和按压缩放。实现见 `src/components/ui/magnetic.ts` 与 `src/lib/magnetic.ts`。
- 首页顶部导航居中标签栏使用 `data-spotlight` 与 `SpotlightRing`；首页底栏只在最后一页显示“进入工作台”，其他页保留翻阅提示。
- 原位展开统一由 `InPlaceExpand` 提供：记忆卡详情、外部端点配置、AI 光标模型选择器都从触发行高度展开；关闭时回到原始高度，减少动效时立即切换。
- 桌面左侧主导航、设置分区导航和移动端底栏共用 `NavActivePill` 的共享 layoutId 指示；滚动容器加 `layoutScroll`，跨分组切换时保持连续滑动。
- 首页 WebGL 织线使用动态 DPR 上限：按 CPU / 内存给出 1–2x 上限，再根据帧节奏在 1x–上限之间按 0.25 步进调整；翻页期间背景渲染限制到 30fps，页面不可见时暂停。
- 总览页壳固定：顶部卡片不参与滚动，最近作品与最近对话各自使用 `min-h-0 flex-1 overflow-y-auto`；创作文本台拆成提纲 / 输出 / 作品库三栏，输出与作品库独立滚动。社交、共享空间与好友空间仍固定为一页，聊天区保留自己的消息滚动区域。
- 总览、创作、对话、时间线、社交、共享空间、设置、个人中心采用满幅框架：壳体移除这些路由的最大宽度限制，框架占满右侧；内层保留约 16–24px 的轻微四周留白。对话在桌面端以 `h-full` 填满剩余高度。只有带说明或操作按钮的页头才保留底部间距。
- 共享空间的「新建动态」「我的作品」都是按钮，点击后用 `InPlaceExpand` 在按钮下方原位展开，同一时间只展开一个。
- 好友关系需要申请与同意；消息的「撤回」对所有成员生效并清空原文，「删除」只隐藏当前账号视图。消息操作按钮在桌面端悬停/聚焦出现，移动端常显。
- 桌面左导航支持 232px / 76px 两档折叠，折叠状态保存在本机；导航项使用磁吸、图标微动效和滑动选中指示，折叠时仍保留工具提示、可访问名称和未读点。左导航不再放“新建创作”按钮。
- 个人资料入口统一为“个人中心”：折叠态显示头像加高对比文字，hover/focus 有 accent 底色与描边；个人中心内再提供“编辑资料”。
- 设置页左侧分区导航带图标、进度条、磁吸项和滑动高亮，并随内容滚动同步；点击最后几个无法贴顶的分区时，高亮以点击目标为准，不经过中间分区。
- 作品分享、对话分享、时间线刷新都放在内容框架内，不放到页头外；时间线筛选与创作标签共用磁吸按钮语言。
- AI 光标浮层保留当前页摘要、模型状态、模型选择和上下文选框；加入六套色卡、页面控件调用和页面元素扫描。模型选择器提供“使用 API”按钮，未配置时禁用并置灰。推荐指令、页面结构、工具按钮与聊天跳转不再出现在浮层里；首次打开贴近光标，手动拖动后内部状态变化不重置位置，动效遵守 reduced-motion。浮层隐藏滚动条，但仍可用滚轮/触摸滚动，所有内容块采用统一的 10px 垂直间距和 14px 底部留白。
- 个人中心使用满幅框架，包含资料 Hero、统计和“我的共享空间”，不再显示右侧“账号”和“快捷入口”；头像、名字、UID 与个签在封面下方的资料区居中/对齐，UID 不再卡在接缝。编辑资料为独立页面，提供两栏实时预览与未保存离开确认。
- 关于面板使用 `InPlaceExpand` 展示版本更新日志，不再用“已有/尚未”长段落描述能力边界。
- 社交页的 UID 只在左上角个人资料中展示并支持复制；好友与群聊合并在一个面板中，点击好友打开直聊，好友空间改为聊天头部右侧的磁吸按钮。
- 对话页在 `chat-page` 范围内整体提升一档字号，正文/回复内容到约 15–15.5px；侧栏和知识库随之可读，不改变其它页面的字号层级。
- 浏览器原生 `window.confirm` 不再使用：清空、删除、恢复等确认统一进入 `ConfirmHost` 的内部对话框。
- 工作台外壳不再绘制“本机可用 / 云端未连接”状态；运行状态词库目前只保留为测试夹具，不进入界面。
- AI 光标晃动阈值：先让光标停留约 0.3 秒（箭头从默认象牙白切换为当前色卡颜色，并增加泛光待命），再以至少 12px 的反向段晃动 2 次才会打开菜单；低于这个幅度、没有停留或离开停留区域都会重新计时。
- AI 光标菜单只保留当前目标、有效动作、模型和输入框；默认提示不再重复显示，底部快捷键提示合并为“高级设置 / 完整对话 / 退出”。

## 可访问性检查表

- 键盘能到达所有操作；焦点样式可见。
- 按钮有可读名称；纯图标按钮有 `aria-label`。
- 对话框有标题、焦点循环、Esc 关闭、焦点归还。
- 触屏主要操作 ≥44px；行内小操作 ≥32px。
- 文本和背景达到可读对比度；颜色不是唯一提示。
- 页面有唯一可见标题；跳转主内容链接可用。
- 动画在减少动效设置下不会阻止操作。

## 代码入口

| 规范 | 入口 |
| --- | --- |
| Typography / radius token | `tailwind.config.ts` |
| Palette 与基础表面 | `src/app/globals.css` |
| Button / ButtonLink | `src/components/ui/button.tsx`、`button-link.tsx` |
| Panel / EmptyState / WorkbenchHeader | `src/components/studio/workbench.tsx` |
| Dialog | `src/components/ui/dialog.tsx` |
| Form fields | `src/components/ui/field.tsx` |
| Segmented / Switch / Slider | `src/components/ui/controls.tsx` |
| 卡片追光 | `src/components/ui/spotlight.tsx` |
| 原位展开 | `src/components/ui/in-place-expand.tsx` |
| 导航滑动指示 | `src/components/ui/nav-active-pill.tsx` |
| 磁吸按钮 | `src/components/ui/magnetic.ts` + `src/lib/magnetic.ts` |
| 导览动态 DPR | `src/lib/weave-quality.ts` + `src/components/intro/weave-canvas.tsx` |
| 光标晃动门控 | `src/lib/cursor/shake-gate.ts` + `src/lib/cursor/shake.ts` |
| 共享动效预设 | `src/lib/motion.ts` |
| 共享空间 | `src/lib/shared-works.ts` + `src/lib/shared-posts.ts` + `src/components/studio/shared-space.tsx` |
| 群聊 @AI | `src/lib/social-ai.ts` + `src/app/api/social/ai/route.ts` |
| 运行状态词 | `src/lib/runtime-status.ts` |

新增组件前先确认是否已有对应的标准组件；如果必须新增，沿用上面的 token、间距、圆角和焦点规则。
