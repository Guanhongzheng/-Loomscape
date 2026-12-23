# 织境 Loomscape

> 面向创作者的多模态工作台：文本、图像、影像、声音、故事与对话收在同一个界面里；作品与模型权重留在浏览器，云端账号让社交随设备同行。

Loomscape 是一个 **local-first** 的创作工作台：写作、配图、剪辑、配音、分镜和资料检索都在同一个页面完成。作品、聊天、记忆、密钥和端点配置默认写入本机 IndexedDB，模型权重写入 Cache Storage；账号资料与社交数据通过云端账号跨设备同步，访客模式无需登录。换设备不会自动同步本机作品，断网也能继续使用已经缓存的能力。

- 仓库：<https://github.com/Guanhongzheng/-Loomscape>
- 版本：`0.11.0`
- 许可证：MIT

## 目录

- [先决条件](#先决条件)
- [快速开始](#快速开始)
- [技术栈和架构](#技术栈和架构)
- [安装 / 配置后的关键操作](#安装--配置后的关键操作)
- [危险或不可逆的操作](#危险或不可逆的操作)
- [测试与质量](#测试与质量)
- [仓库说明](#仓库说明)

## 先决条件

### 运行环境

| 项目 | 要求 |
| --- | --- |
| Node.js | **18.17 或更高**（`package.json` 的 `engines`） |
| 包管理器 | npm（仓库使用 `package-lock.json`） |
| 浏览器 | 最新版 Chrome / Edge 推荐；其他现代浏览器可退回 WASM |
| 端口 | 开发默认 `3000` |
| 磁盘 | 本地模型权重从数百 MB 到数 GB，预留足够空间 |
| 内存 | 本地文本与嵌入模型按可用内存加载，低内存设备建议用 WASM int8 |
| 网络 | 首次下载模型或调用云端 API 时需要；纯本地缓存后可离线 |

本地模型需要 **WebAssembly 多线程**，而浏览器只在 **cross-origin isolated** 页面暴露 `SharedArrayBuffer`。本项目的 `next.config.mjs` 已设置 `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy`；如果放在 Nginx、Cloudflare 或其它反向代理后面，**不要把这些响应头去掉**，否则 WASM 线程和本地模型会退化为不可用或明显变慢。

WebGPU 只在支持的 Chromium 浏览器中启用；没有 WebGPU 时仍可使用 WASM。麦克风录音、语音转写需要浏览器授权麦克风权限（部署的 `Permissions-Policy` 已允许同源麦克风）。

### 凭据

云端模型不是必需的。没有配置端点时：

- 文本台返回结构草案；
- 对话台只返回本地检索片段，不伪造生成结果；
- 图像台使用本地程序化构图；
- 界面会明确标注「草稿」或「retrieval only」。

如果要接真实模型，可使用浏览器内配置，或部署级环境变量。两种方式见下一节。

## 快速开始

```bash
npm install
npm run dev
```

打开 <http://localhost:3000>。

仓库根目录的 `.env` 已包含这个项目公开的 Supabase 客户端配置（URL 与 publishable key），因此克隆或下载后无需再找 key，即可注册、登录云端账号并使用云端社交。`.env` 只放公开的 `NEXT_PUBLIC_` 值；私有密钥请放在仍被 git 忽略的 `.env.local`。

首页是五屏叙事（封面 + 创作 / 对话 / 社交 / 光标）。进入工作台需要登录云端账号或以访客身份继续；工作台位于 `/studio/*`，也可以直接访问 `/studio/create`。

首页右上角的「色卡」或工作台的 `设置 → 外观 → 色卡` 提供六套整体配色（月砂、雾海、青岚、暮金、绯梅、石墨）。切换会同时更新首页、工作台与登录浮层的配色，立即生效并记住在当前浏览器。

工作台的「时间线」把作品、对话和素材汇总到一条时间线；项目详情页可查看素材、版本历史并导出单个项目包。新保存的图片会把全尺寸媒体写入 `assets` Blob 存储，项目记录只保留轻量预览。其他本机能力：

- `设置 → 性能与诊断`：WebGPU / WASM 后端提示、线程、模型缓存、存储占用、常驻模型与低功耗模式；
- `设置 → 本机模式`：**纯本机模式**停用外部 AI 接口与云端社交，本地模型、RAG 与作品继续工作；
- `设置 → 性能与诊断 → 网络记录`：只记录 HTTP 的域名、路径、状态与耗时，不保存请求内容；
- `设置 → 数据与隐私`：完整导出与导入备份（含素材 Blob、作品版本和收件箱），导入前先预览内容；
- 写作、图像与分镜会自动保存本机草稿；`清空本地数据` 会一并清除这些草稿；
- PWA：可安装到桌面，支持快捷方式与系统分享文字/链接到 `/studio/share`；
- 记忆检索以「轻量 / 均衡 / 深入」控制 TopK 与 token 预算；历史记忆不再因为“最近 30 条”窗口被直接丢弃，长段原文也会保留；
- 知识库检索使用关键词 + 向量融合并抑制近重复片段；单篇资料上限 1200 段，按批嵌入；
- 对话的知识库面板和文本写作台都可展开最近一次检索报告，查看候选/命中数、深度、TopK、相邻扩展与语义/关键词分数；
- 命中的文档片段会自动带出前后相邻片段作为上下文，引用锚点仍是原命中片段；
- 多段资料入库时自动生成一张提取式摘要卡，和原始片段一起参与检索，并可追溯到所属资料；已有旧资料可在“设置 → 记忆”里一键补齐摘要卡；
- 设置 → 记忆可固定/取消固定任意记忆；固定记忆在检索排序中获得加成，并在设置里优先显示；
- “设置 → 记忆 → 整理记忆”会生成/更新项目卡、会话卡和由固定记忆组成的长期画像卡，并补齐资料摘要卡；
- 独立记忆可在记忆列表直接编辑并重新嵌入；资料片段和摘要卡保持只读，避免破坏来源；
- 检索会识别“最近/原文”意图，并在 owner 热索引上按时间/标签、模型上下文窗口、对话历史和输出预留计算上下文预算；
- 工作台卡片支持指针边缘追光；记忆卡、外部端点配置和 AI 光标模型选择器支持原位展开/收回；共用按钮支持靠近轻微吸附、按压微缩和弹簧回弹；
- 桌面左侧导航支持折叠、磁吸与“个人中心”入口；个人中心聚合资料、创作统计、编辑资料和我的共享空间；
- AI 光标浮层显示当前页、模型、上下文目标、最近任务和色卡，支持点击、填写与选择页面控件；模型列表提供“使用 API”按钮，未配置时置灰；
- 云端模型 ID 与端点统一记录在 `src/lib/model-routes.ts`；图像、嵌入、语音外部端点默认使用开源路线 `FLUX.1-schnell` / `BGE-M3` / `SenseVoiceSmall`，可用 `OPEN_SOURCE_API_KEY` 提供默认 Key；
- 设置页 API Key 字段会显示服务器默认 Key 是否可用；`/api/keys` 只返回 provider 与路由状态，不返回密钥，`/api/health` 同时携带 provider 状态；
- 设置 → 关于提供原位展开的更新日志；
- 创作分享、对话分享与时间线刷新都放在内容框架内；时间线筛选支持磁吸；
- 桌面左侧导航、设置分区导航和移动端底栏共用滑动选中指示；
- 首页导览的预览卡会随当前色卡更新纸张、内层玻璃、边线和点缀色，并加入霜面模糊与卡片追光，不再固定使用浅紫/白色；
- 首页导览统一使用无衬线字体，并提高中心内容与辅助文字的对比度；
- 首页织线画布使用动态 DPR 上限和翻页限流，AI 光标晃动触发阈值也更严格。

`npm run test:perf` 现在同时检查总览启动、最长长任务、对话切换和时间线路由预算；`npm run test:perf` 需要先有生产构建产物。

按钮、卡片、间距、字体层级与可访问性约定见 [docs/design-system.md](docs/design-system.md)。RAG 记忆与索引的长周期改造计划见 [docs/rag-memory-plan.md](docs/rag-memory-plan.md)。社交与共享空间的后续建议与阶段计划见 [docs/social-shared-plan.md](docs/social-shared-plan.md)。

### 可选：服务端默认凭据

仓库自带的 `.env` 已让云端注册/登录开箱可用。只有需要添加模型默认密钥，或切换到自己的 Supabase 项目时，才需要复制 `.env.example` 到 `.env.local`。示例文件已经带上本项目的公开 Supabase 配置，复制后不会丢失云端登录能力。

```bash
cp .env.example .env.local
# Windows PowerShell:
# Copy-Item .env.example .env.local
```

然后填入需要的变量。**不要把 `.env.local` 提交到仓库；`.env` 中只能放公开的 `NEXT_PUBLIC_` 配置。**

```dotenv
# 外部端点默认开源路线，共用一个 SiliconFlow Key
OPEN_SOURCE_API_KEY=
SILICONFLOW_API_KEY=

# 可选：其他 provider 的 Key
OPENAI_API_KEY=
DEEPSEEK_API_KEY=
ANTHROPIC_API_KEY=
GOOGLE_API_KEY=
ZHIPU_API_KEY=
GROQ_API_KEY=
```

模型 ID 与端点集中在 `src/lib/model-routes.ts`。外部端点默认为 SiliconFlow 的 `black-forest-labs/FLUX.1-schnell`（图像）、`BAAI/bge-m3`（嵌入）、`FunAudioLLM/SenseVoiceSmall`（语音）；`OPEN_SOURCE_API_KEY` 统一提供默认 Key，provider 专属变量优先。要迁移某个模型的端点，只需改配置表里对应的 provider 条目（或通过 provider 专属 Key/旧通道环境变量覆盖），不必全站搜索模型 ID。`/api/keys` 返回 provider、默认路由与 Key 配置状态（不返回密钥）。

`.env.local` 中的凭据是**同一部署下所有访问者共享的默认值**。用户在 `/studio/settings` 里填写的端点与密钥写入自己的浏览器 IndexedDB，请求时随请求体转发，服务端不落盘；浏览器内的配置优先于环境变量。浏览器 Key 留空时，若对应 provider 的服务器默认 Key 已配置，会自动由服务端代用，设置页会显示“默认开源 Key”状态。

旧版的 `OPENAI_BASE_URL` / `IMAGE_BASE_URL` / `EMBED_BASE_URL` / `SPEECH_BASE_URL` 仍可作为通道级覆盖；不设置时使用上面的模型路由默认值。

### 云端账号与社交（Supabase）

主登录、云端资料和社交依赖 Supabase。仓库的 `.env` 已提供本项目的公开客户端配置，克隆后即可注册/登录；如果换成自己的 Supabase 项目，再修改 `.env` 或 `.env.local` 中的 `NEXT_PUBLIC_` 变量。环境变量、数据库迁移与 Auth 回跳地址见 [supabase/README.md](supabase/README.md)。

云端账号下提供：

- 私聊、群聊、群公告与联系人；添加好友需要发送申请并由对方同意，删除好友会双向同步；
- 消息支持撤回（所有成员看到“已撤回”）和删除（仅从当前账号视图隐藏）；
- 作品详情页和对话页可以把内容分享给好友，分享快照只在该云端会话内可见；
- 群聊里输入 `@AI`（或点击 `@AI` 按钮）调用当前文本引擎，生成结果会自动发送到群聊并跨设备可见；
- `/studio/shared` 共享空间：把自己保存的作品发布到云端，也可以发布、编辑和删除动态，并在新建动态时附带一件本机创作；好友在 `/studio/social` 打开好友页可查看其共享作品并添加到自己的本机作品库，导入的作品会标注“共享”；
- 好友申请、消息撤回/删除需要执行 `supabase/migrations/202612250001_friend_requests.sql` 和 `supabase/migrations/202612250002_message_actions.sql`；
- 删除好友需要执行 `supabase/migrations/202612250003_friend_removal.sql`，创作/对话分享需要执行 `supabase/migrations/202612250004_message_shares.sql`；
- `/studio/shared` 与好友页需要先执行 `supabase/migrations/202612230001_shared_space.sql` 和 `supabase/migrations/202612240001_shared_posts.sql`。

### 生产构建

```bash
npm run build
npm start
```

构建前会执行 `scripts/copy-ort.mjs`，把 ONNX Runtime 的 WASM 资源复制到 `public/runtime`。不要把 `public/runtime`、`.next` 或模型缓存提交进仓库。

## 技术栈和架构

### 技术栈

| 层 | 选型 |
| --- | --- |
| 框架 | Next.js 14 App Router + React 18 + TypeScript 5.7 |
| 样式 | Tailwind CSS 3.4，主题色与阴影集中在 `globals.css` / `tailwind.config.ts` |
| 状态 | Zustand（auth / endpoints / engines / unread 等），无服务端用户体系 |
| 动效 | Framer Motion；首页织线为 three.js 手写顶点着色器 |
| AI 流式 | Vercel AI SDK 4，统一 SSE `delta` 协议 |
| 端侧推理 | `@huggingface/transformers` + `onnxruntime-web`，WASM int8 / WebGPU fp16（文本另支持 q4f16） |
| 本地存储 | IndexedDB（业务数据与密钥）、Cache Storage（模型权重）、localStorage（会话与轻量偏好） |
| 检索 | 分块 → 嵌入 → 余弦相似度 top-4 → `[n]` 引用 |
| 协议 | 自带 MCP Server（JSON-RPC 2.0），四种纯函数工具 |
| 测试 | Vitest 单元测试 + Playwright-core 端到端 / 扩展 / 性能检查 |

### 分层

```text
浏览器 ── 几乎全部业务都在这里
├─ 视图      src/app/{page,studio/*} + src/components/{intro,studio,ui}
├─ 状态      src/lib/*（db / auth / memory / storage / projects / engines）
├─ 端侧 AI   src/lib/local-runtime.ts（ONNX 加载、缓存扫描、线程预算）
├─ 检索      src/lib/memory.ts + src/lib/rag.ts（分块、嵌入、召回、引用）
└─ 请求      /api/* 同构路由，只做鉴权转发、协议适配与服务端默认凭据
             ├─ chat / embed / image / transcribe / probe / health
             ├─ keys      provider 与默认路由状态（只读，不返回密钥）
             ├─ social/ai  群聊 @AI 的单次生成接口
             ├─ mcp      本项目 MCP Server 与工具
             └─ cursor/plan  AI 光标规划接口
```

### 数据流

1. **配置优先在浏览器**：端点、密钥、模型、记忆、作品与本地会话写入 IndexedDB；云端账号与社交会话写入 Supabase。服务端只提供可选的共享默认值，请求体里的凭据优先。
2. **一种流式格式**：`/api/chat` 把各上游的 SSE 统一成 `delta` 事件，前端只解析一种协议。
3. **检索可回源**：资料按段落切块（带重叠）→ 嵌入入库 → 提问取余弦前 4 → 编号成上下文 → 回答里标 `[n]` → 来源列表区分「被引用」与「没被引用」。
4. **端云同一入口**：文本与嵌入各自可选云端 API 或浏览器内推理，切换只改引擎偏好，不改变调用方。

### 安全与部署边界

- 每次请求生成 CSP nonce；`script-src` 不允许 `unsafe-inline`。
- 页面启用 COOP/COEP，`/api/*` 有来源校验（`ALLOWED_ORIGINS` 可追加允许的来源）。
- 云端账号、资料与社交数据由 Supabase 保存；服务端路由本身不持久化这些数据，也不保存浏览器内填写的 API Key。
- MCP 端点只暴露纯函数工具，不读取用户作品、会话或记忆；仍然建议只部署在可信环境，避免公开暴露后被滥用。
- 浏览器内的 API Key 会随请求经过 `/api/chat` 等转发路由；这不是「密钥不出浏览器」的端到端加密，部署方仍应使用 HTTPS 和可信基础设施。

## 安装 / 配置后的关键操作

### 1. 建立身份

第一次进入工作台会弹出登录框：

- 输入邮箱和密码登录 / 注册云端账号（首次注册需要打开确认邮件）；
- 选择「以访客身份继续」。访客模式不需要账号，数据只保存在当前浏览器。

云端账号、资料和社交数据保存在 Supabase；作品、聊天、记忆、密钥和访客数据只保存在当前浏览器。升级时旧的本地非访客账号及其作品/对话/记忆会被清理，访客数据保留。退出登录会结束云端会话，**不会删除**云端账号、社交数据或本地作品与密钥；要删除本地数据请看[危险操作](#危险或不可逆的操作)。

### 2. 配置云端端点

进入 `/studio/settings` → 端点与模型：

1. 选择文本、图像、语音或嵌入通道；
2. 选择服务商预设或填自建 OpenAI 兼容端点；图像、语音、嵌入默认已选好开源 SiliconFlow 预设；
3. 填写 Base URL、模型名和 API Key；如果服务器配置了默认开源 Key，浏览器 Key 可以留空；
4. 保存并使用。

示例端点：

- OpenAI / DeepSeek / 智谱 GLM / 自建兼容服务；
- Anthropic Claude、Google Gemini 通过对应协议适配；
- 图像支持 OpenAI 与 Stability；
- 语音转写兼容 Whisper；
- 嵌入兼容 `POST /embeddings`。

文本通道可以点「测试连接」。图像、语音、嵌入端点建议在各自工作台做一次实际请求验证，因为它们的探活方式不同。视频工作台目前只做本机素材剪辑与导出，不调用外部视频模型；外部端点面板覆盖嵌入、图像与语音三个通道。

### 3. 加载本地模型

`/studio/settings` → 本地模型：

- 文本：Qwen3 0.6B / 4B、Llama 3.2 3B、Qwen2.5 1.5B、Gemma 3 270M；
- 嵌入：BGE Small / Base / M3。

加载后按后端显示体积与精度：WASM 只有 int8；WebGPU 文本可选 fp16 或 4 位，嵌入固定 fp16。文本与嵌入两个驻留会话可以同时存在，超出内存预算时才卸载另一侧。首次加载需要联网下载权重；之后从 Cache Storage 读取。

### 4. 更换嵌入模型或重建索引

在已有知识库的情况下切换嵌入模型，会弹出确认框：

- **仅切换**：旧资料保留原文，但在切回原模型前检索不到；
- **切换并重建**：逐篇重算向量，完成前旧资料检索不到，失败可重试，已完成部分不重跑。

重建会消耗时间和（使用云端嵌入时）费用。若只是临时换模型，可以选「仅切换」，之后在知识库面板手动「重建索引」。

### 5. 入库与带引用提问

进入 `/studio/chat` → 知识库面板：

1. 填写资料标题和正文；
2. 入库；
3. 在对话输入框提问；
4. 命中片段会带 `[n]`，来源列表区分已引用 / 未引用。

没有配置文本模型时，对话页只展示检索片段，并标注 `retrieval only`。

### 6. 使用五个创作工具

进入 `/studio/create`，用 Tab 切换：

- 文本：流式起草、语气 / 字数 / 标题工具、中断续写、归档、记忆召回；
- 图像：提示词、比例、数量、批量结果、下载与归档；
- 影像：导入源片、播放走查、时间线裁切、拆分排序、导出片段清单；
- 声音：录音、实时波形、转写校对、浏览器朗读、语速与音色；
- 故事：分镜编排、挂接归档画面、Markdown 导出、存为作品。

未配端点时界面使用草案 / 本地构图 / 检索片段降级，不会伪装成模型输出。

### 7. 使用 AI 光标

在首页或工作台：

- 让光标在目标位置停留约 0.3 秒（光标会切换为色卡颜色并泛光待命），再左右晃动至少 2 次打开 AI 光标菜单；或按 `Alt+Shift+K`；
- 输入自然语言指令，例如「打开文本创作，写一个城市夜晚的提纲」；
- 也可以直接说「打开社交」「打开共享空间」「打开时间线」或「打开好友 ABCD1234」；
- `Esc` 退出 AI 光标模式，恢复原生鼠标；
- 菜单可拖动，位置限制在浏览器视口内。

AI 光标同时支持云端账号和访客。尚未选择身份时，打开菜单会先显示和首页相同的登录入口；在登录窗口选择「以访客身份继续」即可在本机使用。

复杂指令优先交给已配置的云端模型，简单动作可由本地规则或本地模型完成；没有模型时会回退到本地指令解析。

### 8. 使用 MCP Server

端点：

```text
POST /api/mcp
Content-Type: application/json
```

支持：

- `server/discover`
- `tools/list`
- `tools/call`
- `initialize`（兼容旧客户端）

工具均为纯函数，不读取用户数据：

| 工具 | 作用 |
| --- | --- |
| `chunk_text` | 把长文切成带编号的段落 |
| `measure_text` | 统计字数、段落数、句长与预计朗读时长 |
| `title_variants` | 围绕主题生成中文标题备选 |
| `plan_cursor_actions` | 把自然语言拆成工作台动作 |

MCP 是可选能力；不使用外部客户端时无需额外配置。

### 9. 密钥保险箱

`/studio/settings` → 密钥保险箱：

- 启用口令后，已保存的 API Key 会被重新加密；
- 口令**不会保存**；
- 锁定后需要重新输入口令；
- 忘记口令只能重置保险箱（见下节）。

### 10. 备份

`/studio/settings` → 本地数据 → 「导出备份」会下载 JSON，包含当前浏览器中的业务数据表。建议在清空数据、换设备或大规模改配置前先导出。

## 危险或不可逆的操作

> **先导出备份。** 这个应用默认不做云同步；浏览器数据丢失后，服务端没有副本可以帮你恢复。

### 清空本地数据

路径：`/studio/settings` → 本地数据 → 「清空数据」→ 二次确认。

影响：

- 删除当前浏览器 IndexedDB 中的账户、作品、会话、记忆、端点和密钥记录；
- 退出登录并回到首页；
- **无法撤销**。

它不等于清理整个站点：已下载的模型权重在 Cache Storage 中，可能仍占用磁盘；需要彻底回收空间时，使用浏览器的「清除站点数据」。反过来说，清空浏览器站点数据会连模型缓存一起删除，之后要重新下载。

### 重置密钥保险箱

路径：`/studio/settings` → 密钥保险箱 → 「忘记口令？重置保险箱」→ 两段确认。

影响：

- 覆盖并删除已加密的密钥记录；
- 清空文本 / 图像 / 语音 / 嵌入四个通道已保存的 API Key；
- 清掉当前页面内存中的明文副本；
- **无法恢复**，只能重新填写密钥。

口令本身从不保存，因此忘记口令没有「找回」路径。重置是设计上的唯一出口。

### 更换嵌入模型

切换嵌入模型本身不会删除原文，但在重建完成前，旧向量无法用于检索：

- 选「仅切换」且不重建：旧资料暂时搜不到；
- 选「切换并重建」：重建期间检索不可用，云端嵌入会产生费用；
- 重建失败可重试，已完成部分不会重跑。

这是可逆的（切回原模型或重建完成即可恢复检索），但不要在重要检索前临时切换。

### 删除作品、会话或记忆

工作台内的单条删除、清空全部记忆、清空数据都是本地删除，**没有回收站**。删除前先导出备份。

### 退出登录

「退出登录」结束当前云端或访客会话并返回首页，**不会删除**云端账号、社交数据、作品或密钥。访客身份退出后，原来的访客数据仍保存在浏览器中；要彻底清理本地数据请使用「清空数据」。

### 运行时下载与公网 MCP

- `npm run check:runtime -- --model=... --allow-download` 会真的下载模型权重到缓存，可能占用数 GB；默认不带该参数时不会下载。
- MCP 端点没有用户级鉴权，只有来源校验和纯函数工具；不要在没有额外访问控制的情况下公开到公网。
- 环境变量中的 API Key 是部署级共享凭据；不要把 `.env.local` 提交到 Git，也不要在共享部署中放入个人长期密钥。

## 测试与质量

单元测试不需要联网或真实密钥：

```bash
npm run verify         # lint + typecheck + 单元测试，提交前跑这个
npm test               # 仅单元测试
npm run test:e2e       # 端到端，需要先 npm run build，并配置 Supabase 凭据
npm run test:extension # 浏览器扩展检查
npm run test:perf      # 构建后的性能预算检查
```

端到端的账号检查会自动创建一个已确认的 Supabase 测试用户并在结束后删除；需要 `.env.local` 中配置 `NEXT_PUBLIC_SUPABASE_URL`、`SUPABASE_SECRET_KEY`。

本地模型冒烟测试默认拒绝下载权重：

```bash
npm run check:runtime -- --model=qwen3-0.6b --backend=wasm
# 确认要下载时再加：
npm run check:runtime -- --model=qwen3-0.6b --backend=wasm --allow-download
```

端到端脚本会自行启动本地 Next 服务，使用独立端口，不依赖已经运行的开发服务器。性能检查默认预算见 `scripts/perf.mjs`，可用 `PERF_*` 环境变量调整。

## 仓库说明

### 这是什么

Loomscape 是一个比赛 / 作品集导向的 **AI WEB 创作工作台**：用浏览器把多模态创作、端侧模型、RAG、AI 光标和 MCP 串成一个可演示、可离线降级的完整产品。

### 这不是什么

- 不是云同步网盘：没有服务端用户数据库，换设备不会自动同步；
- 不是模型训练平台：只做推理与编排；
- 不是「没配模型也假装有结果」的演示：未配置时会明确标注降级来源；
- 不是只支持某一家模型：端点走 OpenAI 兼容协议，另有 Anthropic / Gemini 适配。

### 主要目录

```text
src/
├─ app/                 Next.js 路由
│  ├─ page.tsx          首页五屏叙事 + 工作台入口
│  ├─ studio/           总览、创作、对话、社交、设置
│  └─ api/              chat / image / embed / transcribe / mcp / cursor
├─ components/
│  ├─ intro/            封面、四屏介绍、首页背景
│  ├─ studio/           工作台壳、总览、创作工具、设置面板
│  ├─ cursor/           AI 光标、菜单、动作反馈
│  └─ ui/               按钮、输入、对话框等基础组件
├─ lib/
│  ├─ cursor/           意图规划与动作注册表
│  ├─ mcp/              MCP 协议与工具
│  ├─ server/           上游请求、消息与来源校验
│  ├─ db.ts             IndexedDB 封装
│  ├─ auth.ts           云端账号（Supabase Auth）/ 访客会话
│  ├─ engines.ts        模型目录与驻留策略
│  ├─ local-runtime.ts  ONNX / WebGPU / WASM 运行时
│  ├─ memory.ts         RAG 入库、检索与重建
│  └─ vault.ts          API Key 保险箱
└─ scripts/             构建辅助、E2E、性能、扩展、运行时冒烟
```

### 状态

- 首页、工作台、AI 光标、本地模型、RAG、MCP 和扩展检查均已实现；
- 测试覆盖单元、端到端、扩展与性能预算；
- 仍在快速迭代，界面和数据结构可能随版本变化；升级前请先导出备份。

### 贡献

提交前至少运行：

```bash
npm run verify
npm run test:e2e
```

请勿提交 `.env.local`、`public/runtime`、`.next`、`.artifacts`、模型权重、截图或本地备份 JSON。`.env` 只包含公开的 `NEXT_PUBLIC_` 客户端配置。

## License

MIT。详见 [LICENSE](./LICENSE)。
