// 博客发布服务：把文章（正文 + 元数据 + 图片）用 GitHub Git Database API 提交到仓库
// 本质：一次发布 = 一次 Git commit（getRef → createBlob×N → createTree → createCommit → updateRef）
import { toBase64Utf8, getRef, createTree, createCommit, updateRef, createBlob, type TreeItem } from '@/lib/github-client' // GitHub API 封装
import { fileToBase64NoPrefix, hashFileSHA256 } from '@/lib/file-utils' // 文件转 Base64（不带 data: 前缀）与哈希工具
import { prepareBlogsIndex } from '@/lib/blog-index' // 准备/更新全局博客索引 index.json
import { getAuthToken } from '@/lib/auth' // 统一认证：拿 installation token
import { GITHUB_CONFIG } from '@/consts' // GitHub 仓库配置（OWNER/REPO/BRANCH）
import type { ImageItem } from '../types' // 图片项类型（url 或 file）
import { getFileExt } from '@/lib/utils' // 取文件扩展名工具
import { toast } from 'sonner' // toast 进度提示
import { formatDateTimeLocal } from '../stores/write-store' // 日期格式化工具

// 发布参数类型
export type PushBlogParams = {
	form: {
		slug: string // 文章标识（仓库中的文件夹名），必填
		title: string // 标题
		md: string // Markdown 正文（可能含 local-image:xxx 占位符）
		tags: string[] // 标签
		date?: string // 发布日期
		summary?: string // 摘要
		hidden?: boolean // 是否隐藏
		category?: string // 分类
	}
	cover?: ImageItem | null // 封面图
	images?: ImageItem[] // 内容图片列表
	mode?: 'create' | 'edit' // 模式：新建 or 更新（默认 create）
	originalSlug?: string | null // 编辑模式的原 slug
}

/**
 * 发布博客主函数
 * 产物：public/blogs/<slug>/ 目录下的 index.md + config.json + 图片文件，以及更新的 index.json
 */
export async function pushBlog(params: PushBlogParams): Promise<void> {
	// 解构参数，mode 默认为 create（新建）
	const { form, cover, images, mode = 'create', originalSlug } = params

	// 前置校验：slug 必填（它决定文章的存储路径和访问 URL）
	if (!form?.slug) throw new Error('需要 slug')

	// 编辑模式下禁止修改 slug（slug 变了等于换了一篇文章，会造成旧链接失效）
	if (mode === 'edit' && originalSlug && originalSlug !== form.slug) {
		throw new Error('编辑模式下不支持修改 slug，请保持原 slug 不变')
	}

	// 获取认证 token（自动从全局认证状态获取：优先用缓存 token，否则用私钥现场签发）
	const token = await getAuthToken()

	// 提示进度：获取分支信息
	toast.info('正在获取分支信息...')
	// 拿到 main 分支当前指向的最新 commit sha（作为后续提交的父提交）
	const refData = await getRef(token, GITHUB_CONFIG.OWNER, GITHUB_CONFIG.REPO, `heads/${GITHUB_CONFIG.BRANCH}`)
	// 提取最新 commit sha
	const latestCommitSha = refData.sha

	// 文章在仓库中的存储目录：public/blogs/<slug>
	const basePath = `public/blogs/${form.slug}`
	// 提交信息：区分新增与更新
	const commitMessage = mode === 'edit' ? `更新文章: ${form.slug}` : `新增文章: ${form.slug}`

	// 收集所有本地图片（内容图 + 封面图），统一处理上传
	const allLocalImages: Array<{ img: Extract<ImageItem, { type: 'file' }>; id: string }> = []

	// 收集内容图片中的本地文件
	for (const img of images || []) {
		// 仅处理 file 类型（url 类型是外链，无需上传）
		if (img.type === 'file') {
			// 加入待上传列表
			allLocalImages.push({ img, id: img.id })
		}
	}

	// 封面是本地文件时也加入待上传列表
	if (cover?.type === 'file') {
		// 加入待上传列表
		allLocalImages.push({ img: cover, id: cover.id })
	}

	// 提示进度：准备文件
	toast.info('正在准备文件...')

	// 已上传图片的哈希集合（同一张图在文中出现多次只上传一次）
	const uploadedHashes = new Set<string>()
	// 实际要上传的 markdown（占位符会被替换为真实路径）
	let mdToUpload = form.md
	// 封面图的真实路径（存入 config.json）
	let coverPath: string | undefined

	// 待提交的文件树条目列表（本次 commit 涉及的所有文件）
	const treeItems: TreeItem[] = []

	// ==================== 处理图片上传与占位符替换 ====================
	if (allLocalImages.length > 0) {
		// 提示进度：上传图片
		toast.info('正在上传图片...')
		// 遍历每张本地图片
		for (const { img, id } of allLocalImages) {
			// 优先用已有哈希（添加图片时已算过），没有则现算
			const hash = img.hash || (await hashFileSHA256(img.file))
			// 取文件扩展名（.png/.webp 等）
			const ext = getFileExt(img.file.name)
			// 存储文件名 = 内容哈希 + 扩展名（内容寻址：同图天然复用）
			const filename = `${hash}${ext}`
			// 图片最终的可访问路径（也用于替换 markdown 里的占位符）
			const publicPath = `/blogs/${form.slug}/${filename}`

			// 哈希去重：同一内容只上传一个 blob
			if (!uploadedHashes.has(hash)) {
				// 仓库中的完整路径
				const path = `${basePath}/${filename}`
				// 文件内容转 Base64（不带 data: 前缀）
				const contentBase64 = await fileToBase64NoPrefix(img.file)
				// 上传 blob，拿到 Git 对象 sha
				const blobData = await createBlob(token, GITHUB_CONFIG.OWNER, GITHUB_CONFIG.REPO, contentBase64, 'base64')
				// 把该文件加入待提交的树条目
				treeItems.push({
					path,
					mode: '100644', // 普通文件权限
					type: 'blob',
					sha: blobData.sha
				})
				// 记录已上传哈希
				uploadedHashes.add(hash)
			}

			// 替换 markdown 中的占位符：(local-image:<id>) → (/blogs/<slug>/<hash>.<ext>)
			const placeholder = `local-image:${id}`
			mdToUpload = mdToUpload.split(`(${placeholder})`).join(`(${publicPath})`)

			// 如果这张图正是封面，记录封面路径
			if (cover?.type === 'file' && cover.id === id) {
				coverPath = publicPath
			}
		}
	}

	// 封面是外链 URL 时：直接使用该 URL 作为封面路径
	if (cover?.type === 'url') {
		coverPath = cover.url
	}

	// 提示进度：创建正文文件
	toast.info('正在创建文件...')

	// ==================== 上传正文 index.md ====================
	// 把替换完占位符的 markdown 转 Base64 并上传为 blob
	const mdBlob = await createBlob(token, GITHUB_CONFIG.OWNER, GITHUB_CONFIG.REPO, toBase64Utf8(mdToUpload), 'base64')
	// 加入树条目：public/blogs/<slug>/index.md
	treeItems.push({
		path: `${basePath}/index.md`,
		mode: '100644',
		type: 'blob',
		sha: mdBlob.sha
	})

	// ==================== 生成元数据 config.json ====================
	// 日期：用表单日期，缺省为当前时间
	const dateStr = form.date || formatDateTimeLocal()
	// 组装 config 对象（与 public/blogs/<slug>/config.json 的结构一致）
	const config = {
		title: form.title, // 标题
		tags: form.tags, // 标签
		date: dateStr, // 日期
		summary: form.summary, // 摘要
		cover: coverPath, // 封面路径（可能是仓库路径或外链）
		hidden: form.hidden, // 隐藏标记
		category: form.category // 分类
	}

	// config 序列化后转 Base64 上传为 blob
	const configBlob = await createBlob(token, GITHUB_CONFIG.OWNER, GITHUB_CONFIG.REPO, toBase64Utf8(JSON.stringify(config, null, 2)), 'base64')
	// 加入树条目：public/blogs/<slug>/config.json
	treeItems.push({
		path: `${basePath}/config.json`,
		mode: '100644',
		type: 'blob',
		sha: configBlob.sha
	})

	// ==================== 更新全局博客索引 index.json ====================
	// 读取现有 index.json，合并本篇文章的元数据，生成新的索引内容
	const indexJson = await prepareBlogsIndex(
		token,
		GITHUB_CONFIG.OWNER,
		GITHUB_CONFIG.REPO,
		{
			// 本篇文章的索引数据（与 config 内容一致）
			slug: form.slug,
			title: form.title,
			tags: form.tags,
			date: dateStr,
			summary: form.summary,
			cover: coverPath,
			hidden: form.hidden,
			category: form.category
		},
		GITHUB_CONFIG.BRANCH
	)
	// 新索引转 Base64 上传为 blob
	const indexBlob = await createBlob(token, GITHUB_CONFIG.OWNER, GITHUB_CONFIG.REPO, toBase64Utf8(indexJson), 'base64')
	// 加入树条目：public/blogs/index.json（全局索引，供列表页快速读取）
	treeItems.push({
		path: 'public/blogs/index.json',
		mode: '100644',
		type: 'blob',
		sha: indexBlob.sha
	})

	// ==================== 创建 Git 树 ====================
	// 提示进度
	toast.info('正在创建文件树...')
	// 基于最新 commit 的树，叠加本次变更的文件，生成新树
	const treeData = await createTree(token, GITHUB_CONFIG.OWNER, GITHUB_CONFIG.REPO, treeItems, latestCommitSha)

	// ==================== 创建 commit ====================
	// 提示进度
	toast.info('正在创建提交...')
	// 创建提交：新树 + 父提交指向最新 commit
	const commitData = await createCommit(token, GITHUB_CONFIG.OWNER, GITHUB_CONFIG.REPO, commitMessage, treeData.sha, [latestCommitSha])

	// ==================== 更新分支引用 ====================
	// 提示进度
	toast.info('正在更新分支...')
	// 把 main 分支指针移动到新 commit（这一步完成后改动才真正生效）
	await updateRef(token, GITHUB_CONFIG.OWNER, GITHUB_CONFIG.REPO, `heads/${GITHUB_CONFIG.BRANCH}`, commitData.sha)

	// 全部完成，提示成功
	toast.success('发布成功！')
}
