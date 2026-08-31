# yichen-blog 业务逻辑文档

> 配套阅读：流程图见 [flowcharts.md](flowcharts.md)，接口细节见 [API.md](API.md)

## 1. 角色与权限

| 角色 | 判定依据 | 能做什么 |
|---|---|---|
| 访客 | 无任何凭证 | 浏览所有公开内容、点赞 |
| 站长 | 持有 GitHub App 私钥（.pem） | 写作/编辑/删除文章、管理友链/相册/项目/分享/片段、修改站点配置 |

角色切换即"导入私钥"，无账号密码体系。

## 2. 认证业务逻辑

### 2.1 私钥导入
1. 用户在写作页点击「发布」→ 未导入私钥时弹出文件选择器
2. 选择 `.pem` 文件 → 读取文本 → `useAuthStore.setPrivateKey(key)`
3. 立即置 `isAuth=true`，私钥进内存
4. 若站点配置 `isCachePem=true` → 私钥 AES-256 加密后存 sessionStorage（key=`p_info`）
5. 模块加载时（页面刷新后）自动从缓存解密恢复，实现"一次导入，会话内有效"

### 2.2 Token 获取（getAuthToken）
优先级：**sessionStorage 缓存 token → 现场签发**
签发链：`PEM → JWT(8min) → installationId → Installation Token(1h) → 缓存`

### 2.3 失效处理
- 任何 API 返回 401 → `clearAllAuthCache()` 清空 token+pem → 用户需重新导入私钥
- 422 → 提示操作过快（GitHub 限流）

## 3. 博客发布业务逻辑（核心）

### 3.1 数据模型
```
一篇文章 = 文件夹（slug 命名）
  ├── index.md      正文（图片已替换为仓库路径）
  ├── config.json   { title, tags[], date, summary, cover, hidden, category }
  └── <sha256>.png  图片若干（内容哈希命名）
全局索引 public/blogs/index.json = BlogIndexItem[]（按日期倒序）
```

### 3.2 发布流程逻辑（pushBlog）
1. **校验**：slug 必填；编辑模式 slug 不可变
2. **认证**：getAuthToken
3. **取父提交**：getRef(heads/main) → latestCommitSha
4. **图片处理**：
   - 收集内容图+封面图中的本地文件
   - 每张：哈希（复用已算的）→ `createBlob` 上传 → 文件名 `hash.ext`
   - 哈希集合去重：同图只传一次
   - 替换 markdown 占位符 `(local-image:<id>)` → `(/blogs/<slug>/<hash>.<ext>)`
   - 外链图片直接用 URL；封面记录最终路径
5. **正文**：markdown → Base64 → blob → 树条目 `index.md`
6. **元数据**：组装 config → JSON.stringify → blob → 树条目 `config.json`
7. **索引**：prepareBlogsIndex（读旧 index.json → Map 合并 → 日期倒序）→ blob → 树条目
8. **提交**：createTree(base=父提交树) → createCommit(父=[latestCommitSha]) → updateRef
9. 提交信息：`新增文章: <slug>` / `更新文章: <slug>`

### 3.3 图片去重逻辑（双层）
| 层 | 位置 | 机制 |
|---|---|---|
| 第 1 层 | write-store.addFiles | SHA256 对比已有列表 + 本批次内去重；重复图复用已有项 |
| 第 2 层 | push-blog | uploadedHashes Set，发布时同一内容只 createBlob 一次 |

内存管理：`URL.createObjectURL` 创建的预览 URL 在删除图片 / reset 时 `revokeObjectURL` 释放。

## 4. 博客编辑业务逻辑

1. 列表页点编辑 → 跳 `/write/<slug>`
2. `loadBlogForEdit(slug)`：
   - 拉取 index.md + config.json
   - 正则 `/!\[.*?\]\((.*?)\)/g` 反解析正文图片
   - 过滤封面 URL 和 `local-image:` 占位符 → 全部转为 **url 类型**图片项
   - 封面单独转 url 图片项
   - 填充 form，`mode='edit'`，记录 `originalSlug`
3. 编辑保存：同发布流程，但 slug 校验通过后走 `更新文章` 提交

**注意**：编辑回填的图片全是 url 类型（已上传过），不会再触发上传；只有用户新加的本地文件才上传。

## 5. 博客删除业务逻辑

1. 仅编辑模式显示删除按钮
2. 二次确认
3. 删除 `public/blogs/<slug>/` 全部文件
4. `removeBlogsFromIndex` 从 index.json 移除该 slug
5. 批量提交生效

## 6. 首页卡片系统业务逻辑

### 6.1 渲染规则
每张卡片显隐 = `cardStyles.<name>.enabled !== false`（默认显示）
小屏（maxSM）额外隐藏：时钟、日历、分享卡、写作按钮

### 6.2 配置修改
- 打开方式：Ctrl/Cmd+L 或 Ctrl/Cmd+, 或界面入口
- 配置弹窗多页签：站点设置（meta/社交/头像/备案/首图/背景/帽子）、颜色、布局
- 卡片开关在「布局」页签
- 保存 → `setSiteContent/setCardStyles` 更新 store → 界面即时生效
- **持久化需手动推送**：push-site-content 把配置提交到仓库（下次构建全站生效）

### 6.3 拖拽布局
- 进入编辑模式 → 顶部浮提示条 → 拖拽卡片改偏移
- 「保存偏移」仅存本地 store（toast 明确提示未提交远程）
- 「重置」恢复 card-styles-default.json

## 7. 内容模块通用业务逻辑

about / bloggers / pictures / projects / share / snippets 六个模块完全同构：

```
list.json（数据文件） + page.tsx（展示） + components/（卡片/弹窗） + services/push-*.ts（推送）
```

操作模式：
- **新增**：create-dialog 填表（含图片上传）→ push 到 list.json
- **修改**：卡片上直接编辑 → push
- **图片**：同博客图片逻辑（Base64 → blob 上传 → 记录仓库路径）

## 8. SEO 业务逻辑

| 功能 | 实现 | 数据来源 |
|---|---|---|
| sitemap | `app/sitemap.ts` | 博客索引等 |
| RSS | `app/rss.xml/route.ts` | 博客索引等 |
| 隐藏文章 | config.hidden=true | 索引保留但列表过滤 |

## 9. 边界与异常处理

| 场景 | 行为 |
|---|---|
| 未导入私钥点发布 | 弹 .pem 选择器，不中断流程 |
| token 过期（401） | 清空认证缓存，toast 引导重新导入 |
| 操作过快（422） | toast 提示慢一点 |
| 编辑模式改 slug | 直接抛错拒绝 |
| 重复上传同图 | 静默复用（全重复时 toast 提示"图片已存在"） |
| index.json 不存在/损坏 | 从空列表开始重建 |
| 删除图片为当前封面 | 联动清空封面 |
| 页面离开/重置 | revokeObjectURL 释放预览内存 |
