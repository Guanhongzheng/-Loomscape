# 织境 Loomscape

> 面向创作者的多模态工作台：写作、配图、剪辑、配音、故事与对话收在同一个界面里。

Loomscape 是一个 **local-first** 的创作工作台。作品、聊天、记忆和密钥默认保存在浏览器本机，模型权重保存在 Cache Storage；云端账号用于资料同步和社交。没有配置模型时，界面会使用草案或本地能力降级，不会伪装成模型输出。

- 仓库：<https://github.com/Guanhongzheng/-Loomscape>
- 版本：`0.18.2`
- 许可证：MIT

## 功能

- **五个创作工具**：文本写作、图像生成、影像剪辑、语音转写与朗读、故事分镜。
- **对话与知识库**：资料分块入库，关键词与向量混合检索，回答带 `[n]` 引用，可查看检索报告。
- **本地模型**：文本与嵌入模型可在浏览器中运行，支持 WASM 与 WebGPU；首次下载后离线可用。
- **云端账号与社交**：私聊、群聊、好友、共享空间和群聊 `@AI`；访客模式无需登录。
- **AI 光标**：停留后左右晃动鼠标或按 `Alt+Shift+K` 打开菜单，`Alt+Shift+P` 搜索命令，`Alt+Shift+C` 多选，`Alt+Shift+M` 查看记忆，`Alt+Shift+Z` 撤销，`Alt+Shift+.` 重复上次任务，`Alt+Shift+H` 查看快捷键提示。可直接把选区交给文本、图像、故事板、声音、视频或对话；跨工作台交接会排队保留，最近任务进入「光标记忆」。
- **编辑器体验**：六套色卡、磁吸导航、原位展开、卡片追光与原生 `prefers-reduced-motion` 支持。
- **MCP Server**：提供分块、字数统计、标题建议和光标动作规划等纯函数工具。
- **模型通道**：文本、嵌入、图像、语音、视觉统一在设置页的模型通道配置；视觉通道默认使用 PaddleOCR-VL，聊天附图时优先调用。
- **数据与隐私**：支持本地备份导出/导入、密钥保险箱、纯本机模式和网络记录。

## 环境要求

| 项目 | 要求 |
| --- | --- |
| Node.js | 22.12 或更高 |
| 包管理器 | npm |
| 浏览器 | 最新版 Chrome / Edge；其他浏览器可退回 WASM |
| 端口 | 开发默认 `3000` |

本地模型使用 WebAssembly 多线程，需要页面处于 cross-origin isolated 状态。项目已设置 `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy`；如果使用反向代理，请保留这两个响应头。WebGPU 仅在支持的 Chromium 浏览器中启用，没有 WebGPU 时会自动使用 WASM。

## 快速开始

```bash
npm install
npm run dev
```

打开 <http://localhost:3000>。工作台位于 `/studio/*`，可以直接访问 `/studio/create`。

仓库中的 `.env` 已包含本项目公开的 Supabase 客户端配置（URL 与 publishable key），克隆后即可注册、登录云端账号并使用云端社交。`.env` 只放公开的 `NEXT_PUBLIC_` 配置；需要设置模型密钥时，把 `.env.example` 复制为 `.env.local`（该文件不会被 Git 跟踪）。

开发架构、常用命令、测试与发布流程见 [docs/development.md](docs/development.md)。

## 默认模型与 Key

图像、嵌入、语音与视觉通道默认使用以下模型，统一走 SiliconFlow 兼容接口：

| 通道 | 默认模型 |
| --- | --- |
| 图像 | `Kwai-Kolors/Kolors` |
| 嵌入 | `BAAI/bge-m3` |
| 语音 | `XingChenAGI/XingChenGSR-V1.0` |
| 视觉 | `PaddlePaddle/PaddleOCR-VL-1.5` |

这四者共用同一个 `https://api.siliconflow.cn/v1` 地址和同一个 SiliconFlow Key：图像走 `/images/generations`，嵌入走 `/embeddings`，语音走 `/audio/transcriptions`，视觉走 `/chat/completions`。视觉通道用于聊天附图与 OCR 场景。

在 `.env.local` 中设置一个共享 Key 即可作为上述端点的默认 Key：

```dotenv
OPEN_SOURCE_API_KEY=
# 可选：provider 专属 Key，优先级高于共享 Key
SILICONFLOW_API_KEY=
```

填入后，设置页的模型通道会显示“默认开源 Key”，浏览器中的 API Key 可以留空；没有服务器默认 Key 时，直接在通道的 API Key 输入框填写并保存即可使用。需要覆盖时也可以在那里填写自己的 Key。本地开发时写入 `.env.local`，部署时在平台的配置中心或环境变量中设置同名变量即可。真实 Key 不要提交到仓库。

生产环境默认要求登录云端账号后才能使用服务器默认 Key；如果要把默认 Key 作为公开演示共享，可显式设置 `API_REQUIRE_AUTH_FOR_SERVER_KEYS=0`。浏览器自己填写的 Key 不受此限制。

### 模型通道服务商官网

| 服务商 | 官网 | 用于 |
| --- | --- | --- |
| OpenAI | [platform.openai.com](https://platform.openai.com/) | 图像、嵌入、语音 |
| 硅基流动 SiliconFlow | [siliconflow.cn](https://www.siliconflow.cn/) | 图像、嵌入、语音、视觉 |
| 智谱 AI | [open.bigmodel.cn](https://open.bigmodel.cn/) | 图像、嵌入 |
| 火山方舟 | [volcengine.com/product/ark](https://www.volcengine.com/product/ark) | 图像 |
| 腾讯混元 | [hunyuan.tencent.com](https://hunyuan.tencent.com/) | 图像、嵌入 |
| Stability AI | [platform.stability.ai](https://platform.stability.ai/) | 图像 |
| 通义千问 DashScope | [dashscope.aliyun.com](https://dashscope.aliyun.com/) | 嵌入 |
| Jina AI | [jina.ai](https://jina.ai/) | 嵌入 |
| Groq | [groq.com](https://groq.com/) | 语音 |
| DeepInfra | [deepinfra.com](https://deepinfra.com/) | 语音 |

文本模型默认仍使用 OpenAI 预设，可在 `设置 → 模型与连接` 中选择 OpenAI、Anthropic、Gemini、智谱、DeepSeek、SiliconFlow 或自建兼容端点。

## 本地模型

`/studio/settings` → 本地模型：

- 文本：Qwen3 0.6B / 4B、Llama 3.2 3B、Qwen2.5 1.5B、Gemma 3 270M；
- 嵌入：BGE Small / Base / M3。

WASM 使用 int8；WebGPU 文本可选 fp16 或 4 位，嵌入固定 fp16。首次加载需要联网下载权重，之后从 Cache Storage 读取。

## 云端账号与社交

主登录、云端资料和社交使用 Supabase。如果需要换成自己的 Supabase 项目，请修改 `.env` 或 `.env.local` 中的 `NEXT_PUBLIC_` 变量；数据库迁移与 Auth 回跳地址见 [supabase/README.md](supabase/README.md)。

## 生产构建

```bash
npm run build
npm start
```

构建前会准备 ONNX Runtime 的 WASM 资源。请勿提交构建产物、模型缓存或 `.env.local`。

## 数据与备份

本地作品、会话、记忆、端点和密钥保存在当前浏览器的 IndexedDB。换设备前请使用 `设置 → 数据与隐私` 导出备份。备份包含作品、素材、会话、记忆和端点，但**不包含 provider API Key**，恢复后需要重新填写；光标记忆、光标模式和界面偏好也不在备份中。光标记忆按本机登录身份隔离；清空本地数据会同时清理 IndexedDB、所有身份的光标记忆、光标模式、界面偏好和网络记录，但不会删除云端账号或社交数据。清空本地数据、重置密钥保险箱和删除作品均不可恢复。

## 安全与部署

- API 路由只接受同源请求，并默认按客户端 IP 限流（60 次/分钟）；多实例部署需要把限流状态放到共享存储。
- 上游端点默认必须使用 HTTPS，服务端会解析 DNS、拒绝私网/保留地址，并拒绝重定向；可信内网探针可用 `ALLOW_INSECURE_UPSTREAM=1` 显式放开 HTTP。连接本机或局域网模型（例如 Ollama、LM Studio）时，需要在 `.env.local` 设置 `ALLOW_PRIVATE_UPSTREAM=1`。
- 生产环境使用服务器默认 Key 需要云端登录；浏览器自己的 Key 仍可直接使用。
- `/api/mcp` 只暴露纯函数工具，不读取作品、记忆或会话；公网部署前仍建议限制访问来源。

## License

MIT

