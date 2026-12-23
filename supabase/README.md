# Supabase 云端账号与社交

织境的主账号和社交使用 Supabase。访客模式仍然可用，但访客不能使用云端社交；未配置 Supabase 时，应用只能以访客模式使用本地功能。

## 1. 环境变量

仓库根目录的 `.env` 已提交本项目的公开客户端配置（`NEXT_PUBLIC_SUPABASE_URL` 与 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`），所以新克隆的电脑可以直接打开登录框注册/登录云端账号。`.env` 中的这两个值会进入浏览器 bundle，不应放 secret key。

需要私有服务端密钥或切换到自己的 Supabase 项目时，在 `.env.local`（已被 git 忽略）中覆盖：

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...

# 仅服务端使用，不要以 NEXT_PUBLIC_ 开头
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
SUPABASE_JWKS_URL=https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json
```

浏览器端只会拿到 publishable key；secret key 不能进入客户端代码。

## 2. 数据库迁移

在 Supabase 控制台的 SQL Editor 中按顺序执行：

1. `migrations/202612160001_cloud_social.sql`
2. `migrations/202612160002_service_role_grants.sql`
3. `migrations/202612230001_shared_space.sql`
4. `migrations/202612240001_shared_posts.sql`
5. `migrations/202612250001_friend_requests.sql`
6. `migrations/202612250002_message_actions.sql`
7. `migrations/202612250003_friend_removal.sql`
8. `migrations/202612250004_message_shares.sql`

第一份迁移创建 `profiles`、`contacts`、`conversations`、
`conversation_members`、`messages`，以及 RLS、Auth 触发器、RPC 和
Realtime publication。第二份给服务端 `service_role` 补上表与函数的
PostgreSQL 权限（RLS bypass 本身不等于表权限）。第三份创建共享空间表
`shared_works`，允许所有已登录云端用户浏览、仅允许作者发布/更新/删除自己的作品。
第四份创建共享动态表 `shared_posts`，动态可以附带作者自己的共享作品。
第五份创建好友申请表 `friend_requests`，并把 `contacts` 的写入收紧到接受申请的服务端函数。第六份增加消息撤回字段与按用户隐藏消息的 `message_deletions`。第七份增加双向删除好友的 `remove_friend`。第八份给消息增加分享附件，并让撤回同时清空附件快照。

## 3. Auth 回跳地址

在 Supabase 控制台 → Authentication → URL Configuration 中：

- Site URL 设为应用地址（本机开发通常是 `http://localhost:3000`）。
- Redirect URLs 加入 `http://localhost:3000/auth/callback`（部署后替换为正式域名）。

注册时 Supabase 发送确认邮件；邮件链接回到 `/auth/callback`，完成会话后跳转到
注册前所在页面。回调只接受站内相对路径。

## 4. 页面与账号

- 主登录/注册：所有页面的「登录 / 注册」入口，使用 Supabase Auth。
- 访客模式：登录对话框里的「以访客身份继续」，数据只保存在当前浏览器。
- `/studio/social`：唯一的社交页面，自动使用当前云端账号；访客会看到登录提示。
- `/studio/social/cloud`：旧地址，自动跳转到 `/studio/social`。

## 5. 数据边界

- 社交数据（资料、联系人、会话、消息、公告）读写全部经过 Supabase Auth + RLS。
- 好友关系必须双方同意：`friend_requests` 只允许参与者读取，写操作只通过 `send_friend_request` / `respond_friend_request` 服务端函数；`contacts` 已撤销客户端直接写入权限。
- 撤回消息会清空原文并标记 `recalled_at`；删除消息只写入当前用户的 `message_deletions`，不会从其他成员视图删除。
- 创作/对话分享保存在 `messages.attachment`，沿用会话成员的读取权限；撤回时正文和附件快照一起清空。
- 共享空间 `shared_works` 对已登录云端用户可读，只有作者本人可以发布、更新或删除自己的分享；共享快照可能包含作品中的图像 data URL。
- 共享动态 `shared_posts` 同样对已登录云端用户可读，只有作者本人可以编辑或删除；动态可以附带作者自己的共享作品。
- 新消息、会话和成员变化通过 Realtime Postgres Changes 订阅；Realtime 事件同样受 RLS 限制。
- 作品、聊天记录、记忆、模型密钥和访客数据仍保存在浏览器 IndexedDB，不会自动上传到云端。
- 升级到云端账号后，旧的本地非访客账号及其作品/对话/记忆会被清理；访客数据保留。
- 本地社交已移除，浏览器内旧的联系人/会话/消息存储会在 IndexedDB 升级时删除。
- `profiles.avatar_url` 目前用于保存压缩后的头像 data URL，后续可替换为 Supabase Storage 地址。
