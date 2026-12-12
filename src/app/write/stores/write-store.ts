// 写作页状态管理 store（zustand）
// 职责：集中管理写博客的全部状态 —— 表单数据、图片列表、封面、加载态、创建/编辑模式
import { create } from 'zustand' // zustand 状态管理库
import { toast } from 'sonner' // toast 提示
import { hashFileSHA256 } from '@/lib/file-utils' // 文件 SHA256 哈希工具（图片去重用）
import { loadBlog } from '@/lib/load-blog' // 从仓库加载博客内容的工具
import type { PublishForm, ImageItem } from '../types' // 类型定义

/**
 * 格式化日期为 datetime-local 输入框需要的格式
 * 输出格式：YYYY-MM-DDTHH:mm（如 2026-08-31T15:30）
 * @param date 默认当前时间
 */
export const formatDateTimeLocal = (date: Date = new Date()): string => {
	// 补零工具函数：把 1 变成 "01"
	const pad = (n: number) => String(n).padStart(2, '0')
	// 获取 4 位年份
	const year = date.getFullYear()
	// 月份（0-11，需 +1 并补零）
	const month = pad(date.getMonth() + 1)
	// 日期（补零）
	const day = pad(date.getDate())
	// 小时（补零）
	const hours = pad(date.getHours())
	// 分钟（补零）
	const minutes = pad(date.getMinutes())
	// 拼接为目标格式字符串
	return `${year}-${month}-${day}T${hours}:${minutes}`
}

// store 的类型定义
type WriteStore = {
	// ===== 模式状态 =====
	mode: 'create' | 'edit' // 当前模式：新建 or 编辑已有文章
	originalSlug: string | null // 编辑模式下的原 slug（用于回跳和防篡改校验）
	setMode: (mode: 'create' | 'edit', originalSlug?: string) => void // 切换模式

	// ===== 表单状态 =====
	form: PublishForm // 文章表单（slug/标题/正文/标签/日期/摘要/隐藏/分类）
	updateForm: (updates: Partial<PublishForm>) => void // 局部更新表单字段
	setForm: (form: PublishForm) => void // 整体替换表单

	// ===== 图片状态 =====
	images: ImageItem[] // 内容图片列表（url 类型=外链图，file 类型=本地上传图）
	addUrlImage: (url: string) => void // 添加外链图片
	addFiles: (files: FileList | File[]) => Promise<ImageItem[]> // 添加本地图片文件（自动去重）
	deleteImage: (id: string) => void // 删除图片

	// ===== 封面状态 =====
	cover: ImageItem | null // 封面图（单张，可为 null）
	setCover: (cover: ImageItem | null) => void // 设置/清除封面

	// ===== 发布状态 =====
	loading: boolean // 发布/删除操作进行中（用于禁用按钮防重复提交）
	setLoading: (loading: boolean) => void // 设置加载态

	// ===== 编辑加载 =====
	loadBlogForEdit: (slug: string) => Promise<void> // 按 slug 加载已有博客并填充表单（进入编辑模式）

	// ===== 重置 =====
	reset: () => void // 重置为全新建模式（释放内存中的图片预览 URL）
}

// 表单初始值
const initialForm: PublishForm = {
	slug: '', // 文章标识（也是仓库里的文件夹名）
	title: '', // 标题
	md: '', // Markdown 正文
	tags: [], // 标签数组
	date: formatDateTimeLocal(), // 发布日期（默认当前时间）
	summary: '', // 摘要
	hidden: false // 是否隐藏
	, category: '' // 分类
}

// 创建写作 store
export const useWriteStore = create<WriteStore>((set, get) => ({
	// ==================== 模式状态 ====================
	// 初始为新建模式
	mode: 'create',
	// 初始无原始 slug
	originalSlug: null,
	/**
	 * 切换创建/编辑模式
	 * @param originalSlug 编辑模式下必传原 slug
	 */
	setMode: (mode, originalSlug) => set({ mode, originalSlug: originalSlug || null }),

	// ==================== 表单状态 ====================
	// 初始表单为 initialForm 的浅拷贝
	form: { ...initialForm },
	/**
	 * 局部更新表单：只传要改的字段
	 * 例：updateForm({ title: '新标题' })
	 */
	updateForm: updates => set(state => ({ form: { ...state.form, ...updates } })),
	/**
	 * 整体替换表单（编辑模式加载后用）
	 */
	setForm: form => set({ form }),

	// ==================== 图片状态 ====================
	// 初始图片列表为空
	images: [],
	/**
	 * 添加外链图片 URL
	 * 去重逻辑：相同 URL 已存在时不重复添加
	 */
	addUrlImage: url => {
		// 获取当前图片列表
		const { images } = get()
		// 检查是否已存在相同 URL 的图片
		const exists = images.some(it => it.type === 'url' && it.url === url)
		// 已存在则提示并返回
		if (exists) {
			toast.info('该图片已在列表中')
			return
		}
		// 生成随机 ID（36 进制随机串截取 10 位）
		const id = Math.random().toString(36).slice(2, 10)
		// 新图片插入列表头部（最新的显示在最上面）
		set(state => ({ images: [{ id, type: 'url', url }, ...state.images] }))
	},
	/**
	 * 添加本地图片文件（核心去重逻辑：SHA256 内容哈希）
	 * 流程：过滤图片类型 → 计算哈希 → 跳过重复 → 创建本地预览 URL
	 * @returns 本次实际添加/复用的图片列表（供编辑器插入占位符用）
	 */
	addFiles: async (files: FileList | File[]) => {
		// 获取当前图片列表
		const { images } = get()
		// 过滤出图片类型的文件（忽略非图片）
		const arr = Array.from(files).filter(f => f.type.startsWith('image/'))
		// 没有有效图片直接返回空数组
		if (arr.length === 0) return []

		// 构建已有图片的「哈希 → 图片项」映射表（仅 file 类型且有 hash 的）
		const existingHashes = new Map<string, ImageItem>(
			images
				.filter((it): it is Extract<ImageItem, { type: 'file'; hash?: string }> => it.type === 'file' && (it as any).hash)
				.map(it => [(it as any).hash as string, it])
		)

		// 并发计算每个文件的 SHA256 哈希
		const computed = await Promise.all(
			arr.map(async file => {
				// 计算文件内容哈希
				const hash = await hashFileSHA256(file)
				// 返回文件与哈希的对
				return { file, hash }
			})
		)

		// 本批次内的去重集合
		const seen = new Set<string>()
		// 过滤：已有列表中存在的哈希跳过，本批次内重复的也跳过
		const unique = computed.filter(({ hash }) => {
			// 与已有图片重复 → 跳过
			if (existingHashes.has(hash)) return false
			// 与本批次前面的文件重复 → 跳过
			if (seen.has(hash)) return false
			// 新哈希，记录并保留
			seen.add(hash)
			return true
		})

		// 结果数组：收集本次「实际生效」的图片项
		const resultImages: ImageItem[] = []

		// 处理已存在的图片：内容相同 → 直接复用已有项（不重复上传）
		for (const { hash } of computed) {
			// 该哈希在已有列表中存在
			if (existingHashes.has(hash)) {
				// 复用已有图片项
				resultImages.push(existingHashes.get(hash)!)
			}
		}

		// 处理新图片：创建本地预览并加入列表
		if (unique.length > 0) {
			// 为每个新文件创建图片项
			const newItems: ImageItem[] = unique.map(({ file, hash }) => {
				// 生成随机 ID
				const id = Math.random().toString(36).slice(2, 10)
				// 创建本地 Blob 预览 URL（无需上传即可预览）
				const previewUrl = URL.createObjectURL(file)
				// 保留原始文件名
				const filename = file.name
				// 返回图片项对象
				return { id, type: 'file', file, previewUrl, filename, hash }
			})

			// 新图片插入列表头部
			set(state => ({ images: [...newItems, ...state.images] }))
			// 新图片也加入结果
			resultImages.push(...newItems)
		} else if (resultImages.length === 0) {
			// 一个新图都没有且没有复用项 → 全是重复图，提示用户
			toast.info('图片已存在，不重复添加')
		}

		// 返回实际生效的图片列表
		return resultImages
	},
	/**
	 * 删除图片：释放本地预览 URL 内存；若删的是封面则同时清空封面
	 */
	deleteImage: id =>
		set(state => {
			// 遍历图片列表找到目标项
			for (const it of state.images) {
				// 仅 file 类型有需要释放的 Blob URL
				if (it.type === 'file' && it.id === id) {
					// 释放 Blob URL，防止内存泄漏
					URL.revokeObjectURL(it.previewUrl)

					// 如果删除的图片正是当前封面
					if (it.id === state.cover?.id) {
						// 同时清空封面
						set({ cover: null })
					}
				}
			}
			// 返回过滤后的新图片列表
			return { images: state.images.filter(it => it.id !== id) }
		}),

	// ==================== 封面状态 ====================
	// 初始无封面
	cover: null,
	/**
	 * 设置或清除封面
	 */
	setCover: cover => set({ cover }),

	// ==================== 发布状态 ====================
	// 初始非加载态
	loading: false,
	/**
	 * 设置加载态（发布/删除期间禁用按钮）
	 */
	setLoading: loading => set({ loading }),

	// ==================== 编辑模式加载 ====================
	/**
	 * 按 slug 加载已有博客并进入编辑模式
	 * 流程：拉取博客 → 正则提取正文图片 → 分离封面 → 填充表单
	 */
	loadBlogForEdit: async (slug: string) => {
		try {
			// 开启加载态
			set({ loading: true })
			// 从仓库加载博客（含 markdown 和 config 元数据）
			const blog = await loadBlog(slug)

			// 解析 markdown 中的图片
			const images: ImageItem[] = []
			// 全局匹配 markdown 图片语法：![任意alt](任意url)
			const imageRegex = /!\[.*?\]\((.*?)\)/g
			// 正则匹配结果暂存
			let match
			// 循环提取所有图片 URL
			while ((match = imageRegex.exec(blog.markdown)) !== null) {
				// 提取括号里的 URL
				const url = match[1]
				// 跳过封面图（封面单独处理）和未替换的本地占位符
				if (url && url !== blog.cover && !url.startsWith('local-image:')) {
					// 检查是否已添加（同一图片在文中出现多次只收一次）
					if (!images.some(img => img.type === 'url' && img.url === url)) {
						// 生成随机 ID
						const id = Math.random().toString(36).slice(2, 10)
						// 作为 url 类型图片加入列表
						images.push({ id, type: 'url', url })
					}
				}
			}

			// 处理封面图
			let cover: ImageItem | null = null
			// 博客有封面时
			if (blog.cover) {
				// 生成封面项的随机 ID
				const coverId = Math.random().toString(36).slice(2, 10)
				// 封面作为 url 类型图片项
				cover = { id: coverId, type: 'url', url: blog.cover }
			}

			// 一次性填充所有状态，进入编辑模式
			set({
				// 切换为编辑模式
				mode: 'edit',
				// 记录原 slug（用于更新时防篡改、取消时回跳）
				originalSlug: slug,
				// 填充表单
				form: {
					// slug 保持不变（编辑模式不允许改 slug）
					slug,
					// 标题从 config 读取
					title: blog.config.title || '',
					// 正文 markdown
					md: blog.markdown,
					// 标签从 config 读取
					tags: blog.config.tags || [],
					// 日期：有则格式化，无则用当前时间
					date: blog.config.date ? formatDateTimeLocal(new Date(blog.config.date)) : formatDateTimeLocal(),
					// 摘要
					summary: blog.config.summary || '',
					// 隐藏标记
					hidden: blog.config.hidden || false,
					// 分类
					category: blog.config.category || ''
				},
				// 内容图片列表
				images,
				// 封面
				cover,
				// 关闭加载态
				loading: false
			})

			// 提示加载成功
			toast.success('博客加载成功')
		} catch (err: any) {
			// 打印加载失败详情
			console.error('Failed to load blog:', err)
			// 提示错误信息
			toast.error(err?.message || '加载博客失败')
			// 关闭加载态
			set({ loading: false })
			// 继续向上抛出错误
			throw err
		}
	},

	// ==================== 重置 ====================
	/**
	 * 重置为全新建模式：释放所有本地预览 URL 并清空状态
	 * 在进入写作页时调用（useEffect(() => reset(), [])）
	 */
	reset: () => {
		// 获取当前图片和封面
		const { images, cover } = get()
		// 释放所有本地文件的 Blob 预览 URL
		for (const img of images) {
			// 仅 file 类型有 Blob URL
			if (img.type === 'file') {
				// 释放内存
				URL.revokeObjectURL(img.previewUrl)
			}
		}
		// 封面是本地文件时也释放
		if (cover?.type === 'file') {
			// 释放内存
			URL.revokeObjectURL(cover.previewUrl)
		}

		// 重置所有状态为初始值
		set({
			// 回到新建模式
			mode: 'create',
			// 清空原 slug
			originalSlug: null,
			// 表单恢复初始值（日期刷新为当前时间）
			form: { ...initialForm, date: formatDateTimeLocal() },
			// 清空图片列表
			images: [],
			// 清空封面
			cover: null
		})
	}
}))
