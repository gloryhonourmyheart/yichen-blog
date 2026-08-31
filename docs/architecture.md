# yichen-blog 架构文档

## 1. 架构总览

**架构一句话**：Serverless 前端 + GitHub 作为后端。

```
┌─────────────────────────────────────────────────────────────┐
│                        浏览器（客户端）                        │
│                                                             │
│  Next.js App Router (React 19 / Turbopack)                  │
│  ┌───────────┐ ┌───────────┐ ┌──────────┐ ┌─────────────┐  │
│  │ 页面层     │ │ 组件层     │ │ 状态层    │ │ 服务层       │  │
│  │ src/app/  │ │ components│ │ zustand  │ │ services/   │  │
│  └───────────┘ └───────────┘ └──────────┘ └──────┬──────┘  │
│                                                  │          │
│  ┌────────────────────────────────────────┐      │          │
│  │ 基础设施层 src/lib/                      │      │          │
│  │  github-client (API封装)  auth (认证)    │◄─────┘          │
│  │  aes256-util  file-utils  markdown      │                 │
│  └────────────────────┬───────────────────┘                  │
└───────────────────────┼─────────────────────────────────────┘
                        │ HTTPS (JWT → Installation Token)
                        ▼
┌─────────────────────────────────────────────────────────────┐
│                   GitHub REST API                            │
│   Contents API ｜ Git Database API（blob/tree/commit/ref）   │
└───────────────────────┬─────────────────────────────────────┘
                        ▼
┌─────────────────────────────────────────────────────────────┐
│              GitHub 仓库（数据库 + 对象存储 + CMS）             │
│   public/blogs/index.json ｜ public/blogs/<slug>/* ｜ list.json │
└───────────────────────┬─────────────────────────────────────┘
                        │ push 触发
                        ▼
              Vercel / GitHub Pages 静态构建部署
```

## 2. 技术选型

| 层 | 技术 | 说明 |
|---|---|---|
| 框架 | Next.js 16.0.10 (App Router) | 全客户端渲染为主，仅 rss/sitemap 走服务端 |
| 构建 | Turbopack | `next dev --turbopack -p 2025` |
| 语言 | TypeScript | 严格类型；配置类型直接从 JSON 推导（`typeof json`） |
| 状态管理 | zustand | 轻量 store：config / layout-edit / write / preview / auth |
| 样式 | Tailwind CSS v4 | 无 tailwind.config，`@theme` 写在 CSS 里；样式内联 className |
| 动画 | motion/react（Framer Motion 新包） | 卡片/按钮动效、拖拽 |
| UI 增强 | sonner（toast）、lucide（图标） | |
| 加密 | jsrsasign（RSA 签 JWT）、自研 aes256-util | 浏览器端完成全部认证 |
| 包管理 | pnpm | |

## 3. 分层架构说明

### 3.1 页面层（src/app/）
- App Router 约定：**文件夹 = 路由**
- `(home)` 路由组括号不进 URL
- `[slug]` / `[id]` 动态路由
- 每个内容模块自带 `services/`（推送）+ `list.json`（数据），高度同构

### 3.2 状态层（zustand stores）
| Store | 文件 | 职责 |
|---|---|---|
| useConfigStore | `(home)/stores/config-store.ts` | 站点配置 + 卡片样式（默认值来自 JSON） |
| useLayoutEditStore | `(home)/stores/layout-edit-store.ts` | 首页拖拽编辑模式 |
| useWriteStore | `write/stores/write-store.ts` | 写作表单/图片/封面/加载态 |
| useAuthStore | `hooks/use-auth.ts` | 认证状态 + 私钥内存持有 |
| usePreviewStore | `write/stores/preview-store.ts` | 预览开关 |

设计特点：**状态全部前端化**，无服务端 session；认证持久化用 sessionStorage（会话级）。

### 3.3 服务层（services/）
每个模块一个 push 服务，统一模式：
1. `getAuthToken()` 拿凭证
2. 读现有数据 → 合并修改
3. 序列化 JSON/MD → Base64
4. 走 GitHub API 提交

博客发布特殊：使用 **Git Database API 五步链**（blob×N → tree → commit → ref）实现一次 commit 改多文件。

### 3.4 基础设施层（src/lib/）
| 文件 | 职责 | 关键点 |
|---|---|---|
| github-client.ts | GitHub API 全量封装 | 统一 401（清认证）/422（限流提示）处理 |
| auth.ts | 认证编排 | token 缓存优先；PEM AES-256 加密落 sessionStorage |
| aes256-util.ts | 对称加密 | 密钥来自 env `NEXT_PUBLIC_GITHUB_ENCRYPT_KEY` |
| file-utils.ts | 文件工具 | SHA256（图片去重）、Base64（不带前缀） |
| blog-index.ts | 索引维护 | upsert / prepare / remove |
| markdown-renderer.ts | MD 渲染 | 配合 blog-toc / code-block / markdown-image |

## 4. 关键架构决策（ADR）

### 4.1 为什么用 GitHub 仓库当数据库？
- 零成本：无服务器/数据库费用
- 内容版本化：每次发布都是一个 Git commit，天然有历史记录
- 部署联动：push 即触发 Vercel/GH Pages 重新构建

### 4.2 为什么认证全在浏览器端？
- 无后端可托管密钥校验
- PEM 私钥由站长本地导入，AES 加密后仅存 sessionStorage（关浏览器即失效）
- 代价：`ENCRYPT_KEY` 前端可见，属于"防君子不防小人"级别的混淆（面向个人博客可接受）

### 4.3 为什么编辑模式禁止改 slug？
- slug = 仓库路径 = 文章 URL，改 slug 等于"删除旧文+新建新文"
- 会造成旧链接 404、SEO 失效，因此直接禁止

### 4.4 为什么图片用内容哈希命名？
- SHA256 内容寻址：同内容图片天然只存一份
- 仓库体积可控，上传前（store 层）和提交时（push 层）双重去重

## 5. 数据流

### 5.1 读流（访客）
```
仓库 JSON/MD →（构建时打包或运行时 fetch）→ hooks（use-blog-index/load-blog）→ 页面渲染
```

### 5.2 写流（站长）
```
UI 表单 → zustand store → services/push-* → lib/github-client → GitHub API → 仓库 → 触发部署
```

## 6. 安全模型

| 资产 | 存储位置 | 保护措施 |
|---|---|---|
| PEM 私钥 | sessionStorage（加密） | AES-256-CBC；会话级生命周期 |
| Installation Token | sessionStorage（明文） | 1 小时自动过期；401 即清缓存 |
| 写权限 | GitHub App 权限 | 仅授权仓库的 Contents 读写 |

## 7. 部署架构

- **开发**：`pnpm dev` → http://localhost:2025
- **生产**：push 到 main → Vercel/GH Pages 自动构建 → 静态站点
- **环境变量**：全部 `NEXT_PUBLIC_` 前缀（构建时注入前端），见 `src/consts.ts`
