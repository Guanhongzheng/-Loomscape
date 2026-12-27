# Loomscape 开发说明

本文面向参与仓库维护的开发者，说明本地启动、目录结构、核心架构、测试和发布流程。功能与用户配置说明见根目录 [README](../README.md)。

## 技术栈

- Next.js 16 App Router + React 19 + TypeScript
- Tailwind CSS 3 + 语义化设计 token
- Zustand 状态管理
- Vercel AI SDK 7 + Zod
- Supabase Auth、资料与云端社交
- 浏览器内 transformers.js 本地推理（WASM / WebGPU）
- Vitest 单元测试、Playwright 脚本 E2E、性能预算脚本
- 浏览器 IndexedDB + Cache Storage 本地存储

项目要求 Node.js `>=22.12`，包管理器使用 npm。

## 本地启动

```bash
npm install
npm run dev
```

开发地址为 <http://localhost:3000>，工作台位于 `/studio`。

`npm run dev` 前会执行 `scripts/copy-ort.mjs`，把浏览器推理需要的 ONNX Runtime 资源复制到 `public/runtime/`。

## 环境变量

| 文件 | 用途 |
| --- | --- |
| `.env` | 仓库自带的公开 Supabase 客户端地址与 publishable key |
| `.env.example` | 所有服务端环境变量模板 |
| `.env.local` | 本机私有配置：模型 Key、Supabase secret、内网端点开关等，不提交 |

需要注意：

- 不要把 provider API Key、Supabase secret 或任何私密配置写入 `.env`。
- `NEXT_PUBLIC_*` 会暴露到浏览器，只能放公开配置。
- 修改 `.env.local` 后需要重启开发或生产服务。
- 真实密钥不要提交到仓库。

主要变量：

- `OPEN_SOURCE_API_KEY` / `SILICONFLOW_API_KEY` 等模型供应商默认 Key。
- `API_REQUIRE_AUTH_FOR_SERVER_KEYS`：生产环境使用服务器默认 Key 是否需要登录。
- `API_RATE_LIMIT_MAX`、`API_RATE_LIMIT_WINDOW_MS`：API 限流窗口。
- `ALLOW_INSECURE_UPSTREAM=1`：受信任部署允许 HTTP 上游。
- `ALLOW_PRIVATE_UPSTREAM=1`：允许连接本机或局域网模型（Ollama、LM Studio 等）。

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动开发服务 |
| `npm run verify` | lint、类型检查、单元测试 |
| `npm run build` | 生产构建 |
| `npm start` | 启动生产构建 |
| `npm run test:e2e` | 运行端到端流程测试 |
| `npm run test:perf` | 运行性能预算检查 |
| `npm run test:extension` | 运行浏览器扩展测试 |
| `npm run check:runtime` | 检查运行时环境 |
| `npm run audit` | 生产依赖安全审计（需要远程 registry） |

提交前至少执行：

```bash
npm run verify
npm run build
npm run test:e2e
npm run test:perf
```

## 目录结构

```text
src/
  app/                   Next.js 页面、API 路由与全局样式
  components/
    studio/              工作台外壳、模型与连接、创作工具
    cursor/              AI 光标、命令面板与上下文菜单
    ui/                  通用按钮、表单、控件、对话框
  lib/
    cursor/              光标命令、动作、交接与记忆
    server/              服务端限流、来源校验、上游安全请求
    *.ts                 IndexedDB、模型路由、备份、RAG、调度等
scripts/                 构建辅助、E2E、性能与扩展测试
extension/               浏览器扩展（MV3）
public/                  图标与运行时资源
supabase/                数据库迁移与 Supabase 配置说明
```

## 数据与本地优先

大部分用户数据保存在当前浏览器的 IndexedDB：

- `projects`、`projectSummaries`、`projectVersions`：作品与版本摘要
- `assets`、`assetBlobs`：素材索引与媒体本体
- `chats`、`chatSummaries`：对话与列表摘要
- `memories`：创作记忆
- `providers`：模型端点（按通道保存）
- `prefs`：本机偏好
- `outbox`：社交发布待同步队列

本地模型权重保存在 Cache Storage。列表页只读取摘要，不主动反序列化大型作品或完整对话。

云端账号、资料、私信、群聊和共享空间使用 Supabase。数据库变更需要同步更新 `supabase/` 中的迁移，并检查回跳地址。

备份相关约束：

- 导出备份默认移除 provider API Key。
- 恢复后需要重新填写 API Key。
- 光标记忆、光标模式与界面偏好不在备份范围内。
- 清空本地数据不可恢复。

## 模型与连接

模型与连接的单一事实来源是 `src/lib/model-routes.ts`，不要在其他地方再维护一份模型 ID 或供应商列表。相关模块：

- `src/lib/model-routes.ts`：通道、供应商、模型、接口形状与默认路由
- `src/lib/providers.ts`：端点类型、预置读取与连接状态
- `src/lib/endpoint-store.ts`：前端端点与 key 状态
- `src/lib/server/`：服务端鉴权、限流、SSRF 防护与默认 Key 解析
- `src/components/studio/endpoint-pickers.tsx`：服务商与模型选择组件

设置页的“模型与连接”分为四部分：

1. **模型来源**：文本、嵌入选择云端 API 或本地模型；选择本地时折叠对应云端通道，选择云端时折叠对应本地模型。
2. **模型通道**：以标签页配置文本、嵌入、图像、语音、视觉的外部端点。
3. **本地模型**：下载、加载、卸载与缓存占用；没有启用本地来源时保持折叠。
4. **调度策略**：线程、精度与并发上限。

连接本机/局域网模型时，除了在界面填写 `baseUrl`，还需要在 `.env.local` 开启 `ALLOW_PRIVATE_UPSTREAM=1`。如果地址是 `http://`，还要开启 `ALLOW_INSECURE_UPSTREAM=1`。生产部署默认拒绝私网地址和明文 HTTP。

## 服务端 API

主要路由：

- `/api/chat`、`/api/image`、`/api/embed`、`/api/transcribe`：模型转发
- `/api/probe`：检测上游端点
- `/api/cursor/plan`、`/api/cursor/transform`：光标规划与文本变换
- `/api/health`、`/api/keys`：运行状态与默认 Key 状态
- `/api/mcp`：MCP 纯函数工具
- `/api/social/ai`：社交场景的 AI 回复代理

服务端转发必须继续遵守：

- 同源校验与限流
- 上游 HTTPS、DNS 校验、私网阻断与重定向拦截
- 生产环境使用服务器默认 Key 的账号校验
- 不在日志、响应、错误信息中回显 API Key

## AI 光标

核心文件：

- `src/lib/cursor/commands.ts`：跨功能命令注册表
- `src/lib/cursor/local-plan.ts`：无模型时的本地规划
- `src/lib/cursor/context-actions.ts`：文本/图片/项目上下文动作
- `src/lib/cursor/handoff.ts`：跨工作台交接队列
- `src/lib/cursor/memory.ts`：按登录身份隔离的最近任务
- `src/components/cursor/cursor-mode.tsx`：光标交互与快捷键

快捷键保持兼容：`Alt+Shift+K` 菜单、`Alt+Shift+P` 命令、`Alt+Shift+C` 多选、`Alt+Shift+M` 记忆、`Alt+Shift+Z` 撤销、`Alt+Shift+.` 重复上次、`Alt+Shift+H` 提示、`Esc` 退出。

新增光标命令时：

1. 先加入 `commands.ts` 的白名单。
2. 确认动作只用 `runCursorActions` 允许的类型。
3. 更新 `local-plan.test.ts` 或 `commands.test.ts`。
4. 涉及交接时同步检查 `handoff.test.ts` 和消费者工作台。

## 设计约束

- 字体和字号使用 `text-display`、`text-title`、`text-headline`、`text-subtitle`、`text-large`、`text-section`、`text-body`、`text-small`、`text-meta`、`text-micro`。
- 卡片/按钮圆角使用 `rounded-control`、`rounded-card`、`rounded-panel`、`rounded-modal`，不要使用 `rounded-xl`、`rounded-2xl`。
- 颜色使用 `--paper`、`--surface`、`--sunken`、`--ink`、`--muted`、`--line`、`--accent`、`--copper`；其中 `--copper` 是当前主题强调色的同色系浅色，不是固定铜色。
- 状态信息不能只靠颜色表达。
- 新增动画优先使用 transform/opacity，尊重 `prefers-reduced-motion`。
- 共享按钮走 `src/components/ui/button.tsx`，不要另写一套主按钮样式。

`src/lib/design-system.test.ts` 会检查原始像素字号、旧圆角类名与按钮圆角。

## 测试

- 单元测试与源码同目录，命名 `*.test.ts` / `*.test.tsx`。
- E2E 由 `scripts/e2e.mjs` 驱动，默认使用本机 Edge/Chrome；CI 使用 bundled Chromium。
- 性能预算由 `scripts/perf.mjs` 检查。
- 浏览器扩展测试使用 `npm run test:extension`。

E2E 覆盖：

- 介绍页与工作台入口
- 本地模型与模型通道
- 设置页来源折叠
- 对话、知识库与引用
- 备份/保险箱
- AI 光标命令与交接
- 移动端布局与无横向溢出

修改界面结构时，优先更新 E2E，而不是只依赖手工点击。

## 构建与部署

生产构建必须运行完整的 Next.js 服务端：

```bash
npm run build
npm start
```

不能导出为纯静态站点，因为 `/api/*` 需要服务端转发、密钥解析和限流。

部署时必须保留：

- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Embedder-Policy: credentialless`
- 同源与自定义来源策略
- 正确的环境变量与 Supabase 回跳地址

如果部署多个实例，限流状态需要改为共享存储。

## 发布流程

1. 修改 `package.json` 版本。
2. 更新 `README.md` 版本与 `src/lib/changelog.ts`。
3. 运行 `npm run verify`、`npm run build`、`npm run test:e2e`、`npm run test:perf`。
4. 确认 `git status` 没有误加入的 `.next`、`node_modules`、`.env.local`、构建缓存、回滚目录或本地工具目录。
5. 提交并推送。
