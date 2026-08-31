# yichen-blog 文件结构文档

> 技术栈：Next.js 16 (App Router, Turbopack) + React + TypeScript + Tailwind CSS v4 + zustand + motion/react

```
yichen-blog/
├── docs/                          # 📚 项目文档（本目录）
├── public/                        # 静态资源 & 内容存储（GitHub 仓库即数据库）
│   └── blogs/
│       ├── index.json             # ⭐ 全局博客索引（列表页数据源）
│       └── <slug>/                # 每篇文章一个文件夹
│           ├── index.md           # 文章正文
│           ├── config.json        # 文章元数据
│           └── <sha256>.<ext>     # 图片（内容哈希命名）
├── src/
│   ├── app/                       # 🧭 路由层（App Router：文件夹=路由）
│   │   ├── (home)/                # 首页（路由组，不影响 URL，实际路径 /）
│   │   │   ├── page.tsx           # ⭐ 首页入口：拼装卡片 + 拖拽编辑 + 快捷键
│   │   │   ├── hi-card.tsx        # 问候卡片
│   │   │   ├── art-card.tsx       # 艺术图卡片
│   │   │   ├── clock-card.tsx     # 时钟卡片
│   │   │   ├── calendar-card.tsx  # 日历卡片
│   │   │   ├── social-buttons.tsx # 社交外链按钮组
│   │   │   ├── share-card.tsx     # 分享卡片
│   │   │   ├── aritcle-card.tsx   # 最新文章卡片
│   │   │   ├── write-buttons.tsx  # 写作入口按钮
│   │   │   ├── like-position.tsx  # 点赞组件
│   │   │   ├── hat-card.tsx       # 帽子装饰卡片
│   │   │   ├── beian-card.tsx     # 备案信息卡片
│   │   │   ├── home-draggable-layer.tsx  # 拖拽层包装
│   │   │   ├── stores/
│   │   │   │   ├── config-store.ts       # ⭐ 站点配置 store（siteContent + cardStyles）
│   │   │   │   └── layout-edit-store.ts  # 拖拽编辑模式状态
│   │   │   ├── services/
│   │   │   │   └── push-site-content.ts  # 推送站点配置到仓库
│   │   │   └── config-dialog/            # 站点配置弹窗
│   │   │       ├── index.tsx             # 弹窗主体（多页签）
│   │   │       ├── color-config.tsx      # 颜色配置
│   │   │       ├── home-layout.tsx       # 卡片开关/布局管理
│   │   │       └── site-settings/        # 站点设置子表单（meta/社交/头像/备案等）
│   │   ├── write/                 # ⭐ 写作模块
│   │   │   ├── page.tsx           # 新建文章页（/write）
│   │   │   ├── [slug]/page.tsx    # 编辑文章页（/write/[slug]）
│   │   │   ├── types.ts           # PublishForm / ImageItem 类型
│   │   │   ├── stores/
│   │   │   │   ├── write-store.ts   # ⭐ 写作状态（表单/图片/封面/加载态）
│   │   │   │   └── preview-store.ts # 预览开关
│   │   │   ├── hooks/
│   │   │   │   ├── use-publish.ts    # 发布动作
│   │   │   │   ├── use-load-blog.ts  # 编辑模式加载
│   │   │   │   └── use-write-data.ts # 数据聚合
│   │   │   ├── services/
│   │   │   │   ├── push-blog.ts    # ⭐ 发布服务（Git Database API 五步链）
│   │   │   │   └── delete-blog.ts  # 删除文章服务
│   │   │   └── components/
│   │   │       ├── editor.tsx      # Markdown 编辑器
│   │   │       ├── preview.tsx     # 预览组件
│   │   │       ├── sidebar.tsx     # 右侧栏（元数据/图片/封面）
│   │   │       ├── actions.tsx     # 顶部操作栏（导入/预览/发布/删除）
│   │   │       └── sections/       # sidebar 分区（meta/images/cover）
│   │   ├── blog/                  # 博客模块
│   │   │   ├── page.tsx           # 列表页
│   │   │   ├── [id]/page.tsx      # 详情页
│   │   │   ├── types.ts           # BlogIndexItem 类型
│   │   │   ├── components/        # 封面悬停/分类弹窗
│   │   │   └── services/          # batch-delete-blogs / save-blog-edits
│   │   ├── about/                 # 关于页（list.json + push-about.ts）
│   │   ├── bloggers/              # 友链页（list.json + push-bloggers.ts）
│   │   ├── pictures/              # 相册页（list.json + push-pictures.ts）
│   │   ├── projects/              # 项目页（list.json + push-projects.ts）
│   │   ├── share/                 # 分享页（list.json + push-shares.ts）
│   │   ├── snippets/              # 代码片段（list.json + push-snippets.ts）
│   │   ├── music/                 # 音乐（list.ts）
│   │   ├── clock/                 # 全屏时钟
│   │   ├── live2d/                # Live2D 虚拟形象查看器（非聊天）
│   │   ├── image-toolbox/         # 图片工具箱
│   │   ├── wuthering-waves/       # 鸣潮页面
│   │   ├── svgs/                  # SVG 图标预览页
│   │   ├── rss.xml/route.ts       # RSS 订阅源端点
│   │   ├── sitemap.ts             # sitemap 生成
│   │   └── layout.tsx             # ⭐ 全站根布局（header/footer/背景）
│   ├── components/                # 🧩 跨页面复用组件
│   │   ├── markdown-renderer 相关  # markdown-image / code-block / blog-toc
│   │   ├── like-button.tsx        # 点赞
│   │   ├── nav-card.tsx           # 导航卡片
│   │   ├── dialog-modal.tsx       # 通用弹窗
│   │   └── ...
│   ├── config/                    # ⚙️ 默认配置（JSON 即类型来源）
│   │   ├── site-content.json      # 站点内容默认配置
│   │   ├── card-styles.json       # 卡片样式默认配置
│   │   └── card-styles-default.json
│   ├── hooks/                     # 🪝 自定义 hooks
│   │   ├── use-auth.ts            # ⭐ 认证 store（zustand）
│   │   ├── use-blog-index.ts      # 博客索引读取
│   │   ├── use-categories.ts      # 分类
│   │   ├── use-size.ts            # 屏幕尺寸（maxSM 小屏判断）
│   │   └── ...
│   ├── layout/                    # 🎨 站点级布局
│   │   ├── header.tsx / footer.tsx
│   │   └── backgrounds/           # 背景（blurred-bubbles / snowfall 雪花）
│   ├── lib/                       # 🔧 工具库（核心）
│   │   ├── github-client.ts       # ⭐ GitHub REST API 全量封装
│   │   ├── auth.ts                # ⭐ token 签发/缓存、PEM 加密存取
│   │   ├── blog-index.ts          # index.json 读写合并
│   │   ├── load-blog.ts           # 拉取单篇博客
│   │   ├── aes256-util.ts         # AES-256 加解密
│   │   ├── file-utils.ts          # SHA256 / Base64 / 扩展名
│   │   ├── markdown-renderer.ts   # Markdown 渲染
│   │   └── utils.ts / color.ts / log.ts
│   ├── styles/                    # 🖌️ 样式文件
│   │   ├── globals.css            # 全局基础样式
│   │   ├── theme.css              # 主题变量（Tailwind v4 @theme）
│   │   └── article.css            # 文章正文排版
│   ├── svgs/                      # SVG 图标库（含中文命名：哔哩哔哩/小红书/知乎）
│   └── consts.ts                  # ⭐ 全局常量（GITHUB_CONFIG 环境变量入口）
├── package.json                   # dev = next dev --turbopack -p 2025
├── postcss.config.mjs             # Tailwind v4 入口
└── next.config.ts                 # Next.js 配置
```

## 关键文件速查表

| 想找什么 | 去哪里 |
|---|---|
| 主页入口 | `src/app/(home)/page.tsx` |
| 全站布局 | `src/app/layout.tsx` |
| 写作页入口 | `src/app/write/page.tsx`（新建）/ `[slug]/page.tsx`（编辑） |
| 发布逻辑 | `src/app/write/services/push-blog.ts` |
| GitHub API | `src/lib/github-client.ts` |
| 认证逻辑 | `src/lib/auth.ts` + `src/hooks/use-auth.ts` |
| 聊天相关 | ❌ **不存在**（live2d 是形象查看器，social-buttons 是外链） |
| 全局样式 | `src/styles/globals.css` |
| 主题变量 | `src/styles/theme.css` |
| 文章排版 | `src/styles/article.css` |
| 环境变量配置 | `src/consts.ts` |
| 组件样式 | Tailwind className 直接写在组件里（无独立 css） |
