# yichen-blog 流程图文档

> 使用 Mermaid 语法，支持 Mermaid 的 Markdown 查看器（GitHub / VS Code 插件 / Typora）可直接渲染。

## 1. 系统总架构流程

```mermaid
flowchart LR
    subgraph 浏览器
        A[访客浏览页面] --> B[静态内容渲染]
        C[站长操作] --> D{操作类型}
        D -->|写作/编辑| E[write 页面]
        D -->|配置/管理| F[各模块管理界面]
    end

    subgraph 认证
        E --> G[getAuthToken]
        F --> G
        G --> H{sessionStorage<br/>有缓存 token?}
        H -->|是| I[直接使用]
        H -->|否| J[PEM私钥签JWT<br/>→ 换installationId<br/>→ 换InstallationToken]
    end

    subgraph GitHub
        J --> K[GitHub REST API]
        I --> K
        K --> L[(仓库文件<br/>= 数据库)]
    end

    L --> M[Vercel/GH Pages<br/>静态构建]
    M --> A
```

## 2. 发布博客流程（核心流程）

```mermaid
flowchart TD
    A[用户在 /write 填写内容] --> B[点击发布按钮]
    B --> C{已导入私钥?}
    C -->|否| D[弹出 .pem 文件选择器<br/>setPrivateKey]
    D --> C
    C -->|是| E[getAuthToken<br/>缓存 token 或现场签发]
    E --> F[getRef 获取 main 分支<br/>最新 commit sha]
    F --> G{有本地图片?}
    G -->|是| H[逐张计算/复用 SHA256 哈希<br/>createBlob 上传<br/>文件名 = hash.ext]
    H --> I[替换 md 中占位符<br/>local-image:id → /blogs/slug/hash.ext]
    G -->|否| I
    I --> J[createBlob 上传 index.md]
    J --> K[生成 config.json 元数据<br/>title/tags/date/summary/cover/hidden/category]
    K --> L[prepareBlogsIndex<br/>读取+合并+排序 index.json]
    L --> M[createTree 基于父提交<br/>叠加所有变更文件]
    M --> N[createCommit<br/>message: 新增/更新文章 slug]
    N --> O[updateRef 移动分支指针<br/>⭐ 此刻改动才生效]
    O --> P[toast 发布成功]
```

## 3. 认证流程

```mermaid
flowchart TD
    A[需要调用 GitHub API] --> B[getAuthToken]
    B --> C{sessionStorage<br/>github_token 存在?}
    C -->|是| D[返回缓存 token]
    C -->|否| E{内存中有 privateKey?}
    E -->|否| F[抛错: 需要先导入私钥]
    E -->|是| G[signAppJwt<br/>RS256 签名 8 分钟有效]
    G --> H[getInstallationId<br/>GET /repos/x/y/installation]
    H --> I[createInstallationToken<br/>POST /app/installations/id/access_tokens]
    I --> J[saveTokenToCache<br/>token 存入 sessionStorage]
    J --> K[返回 token]
    F --> L[UI 弹出 .pem 导入]
    L --> M[setPrivateKey<br/>isCachePem 开启时 AES-256 加密存入缓存]
    M --> B
```

## 4. 图片上传与去重流程

```mermaid
flowchart TD
    A[用户选择图片文件] --> B[过滤仅保留 image/* 类型]
    B --> C[并发计算每张文件 SHA256]
    C --> D{哈希已存在于<br/>已有图片列表?}
    D -->|是| E[复用已有图片项<br/>不重复上传]
    D -->|否| F{本批次内哈希重复?}
    F -->|是| E
    F -->|否| G[创建本地 Blob 预览 URL<br/>生成随机 id<br/>插入列表头部]
    G --> H[编辑器插入占位符<br/>local-image:id]
    E --> I[返回实际生效图片列表]
    G --> I
    I --> J[发布时占位符替换为<br/>真实路径 /blogs/slug/hash.ext]
```

## 5. 编辑已有文章流程

```mermaid
flowchart TD
    A[博客列表点击编辑<br/>跳转 /write/slug] --> B[use-load-blog hook]
    B --> C[loadBlog slug<br/>拉取 index.md + config.json]
    C --> D[正则解析 md 中图片<br/>/!\[.*?\]\(.*?\)/g]
    D --> E[过滤: 排除封面图<br/>排除 local-image: 占位符]
    E --> F[url 类型图片加入列表]
    F --> G[封面单独转为 url 图片项]
    G --> H[填充 form 全部字段<br/>mode=edit, originalSlug=slug]
    H --> I[用户修改内容]
    I --> J[发布: pushBlog mode=edit]
    J --> K{slug 被修改?}
    K -->|是| L[抛错拒绝: 编辑模式不允许改 slug]
    K -->|否| M[走发布流程<br/>commit message: 更新文章 slug]
```

## 6. 删除文章流程

```mermaid
flowchart TD
    A[编辑模式点击删除] --> B[二次确认弹窗]
    B -->|取消| C[终止]
    B -->|确认| D[getAuthToken]
    D --> E[删除 public/blogs/slug/ 下<br/>index.md + config.json + 图片]
    E --> F[removeBlogsFromIndex<br/>从 index.json 移除该 slug]
    F --> G[批量提交: tree/commit/updateRef]
    G --> H[跳转回博客列表]
```

## 7. 首页布局编辑流程

```mermaid
flowchart TD
    A[首页 Ctrl/Cmd+L 或 Ctrl+逗号<br/>打开配置弹窗] --> B[配置弹窗 - 布局页签]
    B --> C[点击 进入主页拖拽布局]
    C --> D[layout-edit-store.startEditing<br/>顶部浮出提示条]
    D --> E[用户拖拽卡片调整位置偏移]
    E --> F{用户选择}
    F -->|取消| G[cancelEditing 恢复原状]
    F -->|保存偏移| H[saveEditing<br/>偏移仅存本地 store]
    H --> I[toast: 尚未提交到远程配置]
    I --> J[配置弹窗内推送站点配置<br/>push-site-content 才持久化到仓库]
```

## 8. 博客阅读流程（访客视角）

```mermaid
flowchart TD
    A[访客访问 /blog] --> B[use-blog-index hook<br/>读取 public/blogs/index.json]
    B --> C[按分类筛选/展示列表]
    C --> D[点击文章 → /blog/id]
    D --> E[loadBlog 拉取 index.md + config.json]
    E --> F[markdown-renderer 渲染正文]
    F --> G[blog-toc 生成目录<br/>code-block 代码高亮<br/>markdown-image 图片渲染]
    G --> H[访客阅读/点赞]
```
