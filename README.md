# yichen-blog

> 一个"无服务器、无数据库、零成本"的个人博客系统 —— 用 GitHub 仓库当数据库，用 GitHub App 当后端 API，让你不写代码就能开始写 blog、管理 blog 内容。

---

## ✨ 核心特性

- **服务端发布**：管理操作由 Next.js 服务端路由处理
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

> 项目**不包含**聊天/评论功能（社交按钮仅为外链跳转），也没有用户系统 —— 只有"站长"（持有管理口令的人）和"访客"两种角色。

## 🛠 技术栈

- **框架**：Next.js 16（App Router + Turbopack）+ React + TypeScript
- **样式**：Tailwind CSS v4
- **状态管理**：zustand
- **动画**：motion/react（Framer Motion）
- **认证**：GitHub App（服务端签名和安装令牌，浏览器使用站长会话）

## 🚀 快速开始

### 本地开发

```bash
# 1. 安装依赖
pnpm i

# 2. 启动开发服务器（端口 2025）
pnpm dev
# 打开 http://localhost:2025
```

### 本地站长登录

在 Git 忽略的 `.env.local` 中设置以下变量。两个文件路径都指向仓库外的受限目录。

```dotenv
NEXT_PUBLIC_GITHUB_OWNER=gloryhonourmyheart
NEXT_PUBLIC_GITHUB_REPO=yichen-blog
NEXT_PUBLIC_GITHUB_BRANCH=feat/blog-publishing-phase1
GITHUB_APP_ID=4813721
GITHUB_INSTALLATION_ID=158682136
GITHUB_PRIVATE_KEY_PATH=/absolute/path/to/signing.pem
BLOG_ADMIN_CODE_PATH=/absolute/path/to/admin-code.txt
BLOG_ADMIN_ORIGIN=http://localhost:2025
```

管理口令文件存放随机生成的高强度口令。在 `/write` 点「站长登录」后输入口令。Next.js 服务端签发 GitHub App JWT，并为指定仓库获取安装令牌。浏览器通过限时 HttpOnly Cookie 使用管理接口。正式运行需要支持服务端路由和安全文件挂载的环境，以及 HTTPS 的管理端来源。

读者页面从本地 `public/blogs` 加载文章。在开发分支执行 `git pull --ff-only` 同步远端发布提交，再刷新页面。

## 📖 使用说明

- **写博客**：进入 `/write`，先点 **+ 号**添加图片（建议先压缩，宽度不超过 1200），再把图片拖入编辑区，写完点右上角发布。首次发布请使用站长管理口令登录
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

<!-- ## ⭐ Star History

<a href="https://star-history.dera.page/#gloryhonourmyheart/yichen-blog&type=date&legend=top-left">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://star-history.dera.page/svg?repos=gloryhonourmyheart/yichen-blog&type=date&theme=dark&legend=top-left" />
    <source media="(prefers-color-scheme: light)" srcset="https://star-history.dera.page/svg?repos=gloryhonourmyheart/yichen-blog&type=date&legend=top-left" />
    <img alt="Star History Chart" src="https://star-history.dera.page/svg?repos=gloryhonourmyheart/yichen-blog&type=date&legend=top-left" />
  </picture>
</a> -->
