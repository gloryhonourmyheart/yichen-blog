# yichen-blog

> 一个"无服务器、无数据库、零成本"的个人博客系统 —— 用 GitHub 仓库当数据库，用 GitHub App 当后端 API，让你不写代码就能开始写 blog、管理 blog 内容。

fork 自 [YYsuni/2025-blog-public](https://github.com/YYsuni/2025-blog-public)，感谢原作者的优秀设计。

---

## ✨ 核心特性

- **无需服务器**：静态托管即可（Vercel / GitHub Pages）
- **无需数据库**：所有内容（文章/图片/配置）直接存储在 GitHub 仓库文件里
- **无需费用**：完全依赖 GitHub 免费额度
- **在线写作**：Markdown 编辑器 + 实时预览 + 图片管理（内容哈希去重，同图只存一份）
- **可视化配置**：首页卡片自由开关、拖拽布局、主题色自定义
- **版本历史**：每次发布都是一个 Git commit，内容天然有历史记录

## 📦 功能一览

| 模块 | 路由 | 说明 |
|---|---|---|
| 首页 | `/` | 卡片式布局（问候/时钟/日历/文章/社交等 11 张卡片），支持开关与拖拽编辑 |
| 博客 | `/blog` | 列表分类筛选、Markdown 渲染、文章目录、代码高亮、点赞 |
| 写作 | `/write` | 新建/编辑文章、图片上传与外链、封面设置、一键发布 |
| 关于 | `/about` | 个人介绍卡片管理 |
| 友链 | `/bloggers` | 博友卡片、头像上传 |
| 相册 | `/pictures` | 图片墙、随机布局展示 |
| 项目 | `/projects` | 项目展示卡片 |
| 分享 | `/share` | 好物/资源分享卡片 |
| 片段 | `/snippets` | 代码片段管理 |
| 其他 | `/music` `/clock` `/live2d` `/image-toolbox` 等 | 音乐、时钟、Live2D 形象、图片工具箱 |
| SEO | `/sitemap.xml` `/rss.xml` | 自动生成站点地图与 RSS 订阅源 |

> 项目**不包含**聊天/评论功能（社交按钮仅为外链跳转），也没有用户系统 —— 只有"站长"（持有私钥的人）和"访客"两种角色。

## 🛠 技术栈

- **框架**：Next.js 16（App Router + Turbopack）+ React + TypeScript
- **样式**：Tailwind CSS v4
- **状态管理**：zustand
- **动画**：motion/react（Framer Motion）
- **认证**：GitHub App（jsrsasign 签发 JWT，浏览器端完成全部认证）

## 🚀 快速开始

### 本地开发

```bash
# 1. 安装依赖
pnpm i

# 2. 启动开发服务器（端口 2025）
pnpm dev
# 打开 http://localhost:2025
```

### 环境变量

可以直接部署后配置环境变量，也可以直接改 [src/consts.ts](src/consts.ts)：

```ts
export const GITHUB_CONFIG = {
	OWNER: process.env.NEXT_PUBLIC_GITHUB_OWNER || 'yysuni',   // 你的 GitHub 用户名（一般必设）
	REPO: process.env.NEXT_PUBLIC_GITHUB_REPO || '2025-blog-public', // 仓库名
	BRANCH: process.env.NEXT_PUBLIC_GITHUB_BRANCH || 'main',
	APP_ID: process.env.NEXT_PUBLIC_GITHUB_APP_ID || '-',      // GitHub App ID（必设）
	ENCRYPT_KEY: process.env.NEXT_PUBLIC_GITHUB_ENCRYPT_KEY || 'wudishiduomejimo'
} as const
```

### 部署（以 Vercel 为例）

1. 在 Vercel 创建 Project 并 Import 本仓库，无需配置直接部署，约 60 秒完成
2. 部署完成后进行 GitHub App 配置（见下节）
3. 配置好环境变量后**手动再部署一次**使其生效（push 一次代码或手动创建部署均可）

### 创建 GitHub App（关键步骤）

1. GitHub 个人设置 → 最底部 **Developer Settings** → **New GitHub App**
2. App name / Homepage URL 随意填，**Webhook 关闭**
3. 权限只设置**仓库 Contents 的 Read & Write** 即可
4. 创建后必须生成 **Private Key**（自动下载 `.pem` 文件，这是你在网站前端的"登录凭证"，务必保管好，不要上传到公开网上）
5. 复制页面上的 **App ID**
6. 切换到安装页面，**只授权当前项目仓库**
7. 在 Vercel 设置环境变量 `NEXT_PUBLIC_GITHUB_OWNER` 和 `NEXT_PUBLIC_GITHUB_APP_ID`，重新部署

详细图文教程：https://www.yysuni.com/blog/readme

## 📖 使用说明

- **写博客**：进入 `/write`，先点 **+ 号**添加图片（建议先压缩，宽度不超过 1200），再把图片拖入编辑区，写完点右上角发布。首次发布会要求导入 `.pem` 私钥文件
- **改配置**：首页有配置入口（快捷键 `Ctrl/Cmd + L` 或 `Ctrl/Cmd + ,`），可改站点信息、颜色、社交按钮、卡片布局
- **注意**：前端删改提示成功后，需等待 GitHub 触发的后台部署完成，再刷新页面才能看到线上内容更新
- **编辑限制**：编辑模式下不允许修改 slug（防止旧链接失效）
- **第一件事**：使用前请先删除示例博客内容（支持单独/批量删除）

## 📂 项目结构

```
src/
├── app/            # 路由层（App Router：文件夹=路由）
│   ├── (home)/     # 首页（卡片 + 配置弹窗 + 拖拽布局）
│   ├── write/      # 写作模块（编辑器/发布/删除）
│   ├── blog/       # 博客（列表/详情）
│   └── ...         # about/bloggers/pictures 等内容模块
├── lib/            # 核心工具（github-client API 封装 / auth 认证 / blog-index）
├── hooks/          # 自定义 hooks（use-auth / use-blog-index ...）
├── components/     # 跨页面复用组件
├── config/         # 站点默认配置（JSON）
├── styles/         # 全局样式 / 主题变量 / 文章排版
└── consts.ts       # 全局常量（GitHub 环境变量入口）
```

内容存储在仓库文件中：

```
public/blogs/
├── index.json          # 全局博客索引
└── <slug>/
    ├── index.md        # 文章正文
    ├── config.json     # 元数据（标题/标签/日期/摘要/封面等）
    └── <sha256>.<ext>  # 图片（内容哈希命名，天然去重）
```

## 📚 项目文档

更多详细文档见 [docs/](docs/) 目录：

| 文档 | 内容 |
|---|---|
| [PRD.md](docs/PRD.md) | 产品需求文档（定位/功能/验收标准） |
| [API.md](docs/API.md) | GitHub API 调用清单与认证链路 |
| [architecture.md](docs/architecture.md) | 架构设计与技术选型 |
| [business-logic.md](docs/business-logic.md) | 业务逻辑规则（发布/编辑/删除/去重） |
| [flowcharts.md](docs/flowcharts.md) | 核心流程图（Mermaid） |
| [file-structure.md](docs/file-structure.md) | 完整文件结构说明 |

## ⭐ Star History

<a href="https://star-history.dera.page/#YYsuni/2025-blog-public&type=date&legend=top-left">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://star-history.dera.page/svg?repos=YYsuni/2025-blog-public&type=date&theme=dark&legend=top-left" />
    <source media="(prefers-color-scheme: light)" srcset="https://star-history.dera.page/svg?repos=YYsuni/2025-blog-public&type=date&legend=top-left" />
    <img alt="Star History Chart" src="https://star-history.dera.page/svg?repos=YYsuni/2025-blog-public&type=date&legend=top-left" />
  </picture>
</a>
