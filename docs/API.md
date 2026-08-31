# yichen-blog API 接口文档

> 本项目**没有自建后端 API**。所有数据操作通过浏览器直接调用 **GitHub REST API**（认证方式：GitHub App Installation Token）。
>
> 代码位置：所有 API 调用封装在 [src/lib/github-client.ts](../src/lib/github-client.ts)

## 1. 认证体系

### 1.1 认证链路

```
PEM 私钥（用户导入）
   ↓ signAppJwt()          用 RS256 签出 JWT（8 分钟有效期）
   ↓ getInstallationId()   JWT 换 App 在仓库上的 installationId
   ↓ createInstallationToken()  JWT + installationId 换 Installation Token
   ↓
Installation Token（1 小时有效，缓存于 sessionStorage，key=github_token）
```

### 1.2 相关环境变量（src/consts.ts）

| 变量 | 默认值 | 说明 |
|---|---|---|
| `NEXT_PUBLIC_GITHUB_OWNER` | `yysuni` | 仓库所有者 |
| `NEXT_PUBLIC_GITHUB_REPO` | `2025-blog-public` | 仓库名 |
| `NEXT_PUBLIC_GITHUB_BRANCH` | `main` | 目标分支 |
| `NEXT_PUBLIC_GITHUB_APP_ID` | `-` | GitHub App ID |
| `NEXT_PUBLIC_GITHUB_ENCRYPT_KEY` | `wudishiduomejimo` | PEM 私钥的 AES 加密密钥 |

### 1.3 统一错误处理

| HTTP 状态码 | 处理 |
|---|---|
| 401 | 清除本地全部认证缓存（token+pem），用户需重新导入私钥 |
| 422 | toast 提示"操作太快了，请操作慢一点" |
| 404 | 业务上视为"资源不存在"，多数函数返回 null/undefined 而不抛错 |

---

## 2. 认证接口（github-client.ts）

### 2.1 签发 JWT
```
signAppJwt(appId: string, privateKeyPem: string): string
```
- 本地 RSA-SHA256 签名，无网络请求
- payload: `{ iat: now-60, exp: now+480, iss: appId }`

### 2.2 查询安装 ID
```
GET https://api.github.com/repos/{owner}/{repo}/installation
Authorization: Bearer {jwt}
→ { id: number }   // installationId
```

### 2.3 创建安装令牌
```
POST https://api.github.com/app/installations/{installationId}/access_tokens
Authorization: Bearer {jwt}
→ { token: string }   // 后续所有请求使用该 token
```

---

## 3. 单文件接口（Contents API）

### 3.1 获取文件 sha
```
GET /repos/{owner}/{repo}/contents/{path}?ref={branch}
→ { sha }             // 文件存在
404 → undefined       // 文件不存在（新建场景）
```

### 3.2 创建/更新文件（putFile）
```
PUT /repos/{owner}/{repo}/contents/{path}
Body: { message, content(Base64), branch, sha? }
// sha 必传于更新场景，缺失时 GitHub 拒绝覆盖
```

### 3.3 读取文本文件（readTextFileFromRepo）
```
GET /repos/{owner}/{repo}/contents/{path}?ref={ref}
→ Base64 内容解码为 UTF-8 字符串
404 → null
```

### 3.4 递归列目录（listRepoFilesRecursive）
```
GET /repos/{owner}/{repo}/contents/{path}?ref={ref}
// 返回数组时逐项判断 file/dir，dir 递归深入
→ string[]   // 所有文件的完整路径
```

---

## 4. 批量提交接口（Git Database API）⭐ 发布核心

一次 commit 修改多个文件的标准流程：

```
getRef → createBlob×N → createTree → createCommit → updateRef
```

### 4.1 获取分支引用
```
GET /repos/{owner}/{repo}/git/ref/heads/{branch}
→ { sha }   // 最新 commit sha（作为父提交）
```

### 4.2 创建 Blob（上传文件内容）
```
POST /repos/{owner}/{repo}/git/blobs
Body: { content, encoding: 'base64' | 'utf-8' }
→ { sha }   // blob 对象 sha
```

### 4.3 创建树
```
POST /repos/{owner}/{repo}/git/trees
Body: { tree: TreeItem[], base_tree: 父commit的树 }
TreeItem: { path, mode: '100644', type: 'blob', sha }
→ { sha }   // 新树 sha
```

### 4.4 创建提交
```
POST /repos/{owner}/{repo}/git/commits
Body: { message, tree, parents: [父commit sha] }
→ { sha }   // 新 commit sha
```

### 4.5 更新分支指针
```
PATCH /repos/{owner}/{repo}/git/refs/heads/{branch}
Body: { sha: 新commit sha, force: false }
// 执行后改动才真正生效
```

---

## 5. 业务层 API 封装（项目内部函数）

### 5.1 博客发布 — push-blog.ts
```
pushBlog(params: PushBlogParams): Promise<void>
params = { form, cover?, images?, mode: 'create'|'edit', originalSlug? }
```
流程：校验 slug → 取 token → getRef → 上传图片 blob → 替换 md 占位符 → 上传 index.md/config.json/index.json → createTree → createCommit → updateRef

### 5.2 博客删除 — delete-blog.ts
```
删除 public/blogs/<slug>/ 目录下文件 + 从 index.json 移除该条目
```

### 5.3 博客索引 — blog-index.ts
| 函数 | 作用 |
|---|---|
| `upsertBlogsIndex` | 直接 putFile 更新 index.json（单文件场景） |
| `prepareBlogsIndex` | 读取现有 index.json → 合并条目 → 按日期排序 → 返回新 JSON 字符串（批量提交场景） |
| `removeBlogsFromIndex` | 从 index.json 移除指定 slug 列表 |

### 5.4 其他内容模块推送（同构模式）
| 模块 | 服务文件 | 数据文件 |
|---|---|---|
| 站点配置 | `(home)/services/push-site-content.ts` | `src/config/site-content.json` |
| 关于 | `about/services/push-about.ts` | `about/list.json` |
| 友链 | `bloggers/services/push-bloggers.ts` | `bloggers/list.json` |
| 相册 | `pictures/services/push-pictures.ts` | `pictures/list.json` |
| 项目 | `projects/services/push-projects.ts` | `projects/list.json` |
| 分享 | `share/services/push-shares.ts` | `share/list.json` |
| 片段 | `snippets/services/push-snippets.ts` | `snippets/list.json` |
| 博客编辑 | `blog/services/save-blog-edits.ts` | `public/blogs/index.json` |
| 博客批量删除 | `blog/services/batch-delete-blogs.ts` | 同上 |

### 5.5 认证工具 — auth.ts
| 函数 | 作用 |
|---|---|
| `getAuthToken()` | 统一入口：优先返回缓存 token，否则走完整签发链并缓存 |
| `hasAuth()` | 是否已有凭证（token 或 pem 缓存任一存在） |
| `savePemToCache(pem)` | PEM 经 AES-256 加密后存 sessionStorage（key=`p_info`） |
| `getPemFromCache()` | 读取并解密 PEM |
| `clearAllAuthCache()` | 清除 token + pem |

---

## 6. 项目自有 HTTP 端点（仅 2 个）

| 路由 | 类型 | 说明 |
|---|---|---|
| `GET /rss.xml` | Route Handler（[rss.xml/route.ts](../src/app/rss.xml/route.ts)） | 动态生成 RSS 订阅源 |
| `GET /sitemap.xml` | Metadata Route（[sitemap.ts](../src/app/sitemap.ts)） | 动态生成站点地图 |

---

## 7. 数据存储结构（GitHub 仓库即数据库）

```
public/
├── blogs/
│   ├── index.json                    # 全局博客索引（列表页数据源）
│   └── <slug>/
│       ├── index.md                  # 文章正文
│       ├── config.json               # 元数据 { title, tags, date, summary, cover, hidden, category }
│       └── <sha256>.<ext>            # 图片（内容哈希命名，天然去重）
└── ...其他模块静态资源
```
