// 站点配置 store（zustand）
// 职责：管理首页的站点内容配置（siteContent）和卡片样式配置（cardStyles）
// 数据来源：src/config/ 下的两个 JSON 文件作为默认值，前端配置弹窗修改后更新到内存
import { create } from 'zustand' // zustand 状态管理库
import siteContent from '@/config/site-content.json' // 站点内容默认配置（JSON 直接导入为对象）
import cardStyles from '@/config/card-styles.json' // 卡片样式默认配置（每张卡片的开关/样式）

// 类型推导：直接从 JSON 推导出配置的类型结构（JSON 内容变化时类型自动跟随）
export type SiteContent = typeof siteContent
export type CardStyles = {
	[K in keyof typeof cardStyles]: Omit<(typeof cardStyles)[K], 'offsetX' | 'offsetY'> & {
		offsetX: number | null
		offsetY: number | null
	}
}

// store 的类型定义
interface ConfigStore {
	siteContent: SiteContent // 站点内容配置（如圣诞特效开关、社交按钮、备案信息等）
	cardStyles: CardStyles // 卡片样式配置（首页每张卡片的 enabled/位置偏移等）
	regenerateKey: number // 背景气泡的重新生成计数器（递增触发背景动画重绘）
	configDialogOpen: boolean // 站点配置弹窗的开关状态
	setSiteContent: (content: SiteContent) => void // 更新站点内容配置
	setCardStyles: (styles: CardStyles) => void // 更新卡片样式配置
	resetSiteContent: () => void // 重置站点内容为 JSON 默认值
	resetCardStyles: () => void // 重置卡片样式为 JSON 默认值
	regenerateBubbles: () => void // 重新生成背景气泡
	setConfigDialogOpen: (open: boolean) => void // 开关配置弹窗
}

// 创建配置 store
export const useConfigStore = create<ConfigStore>((set, get) => ({
	// 初始状态：用 JSON 默认配置的浅拷贝初始化（拷贝是为了避免后续修改污染原始导入对象）
	siteContent: { ...siteContent },
	// 卡片样式同样用浅拷贝初始化
	cardStyles: { ...cardStyles },
	// 气泡再生计数器从 0 开始
	regenerateKey: 0,
	// 配置弹窗默认关闭
	configDialogOpen: false,
	/**
	 * 更新站点内容配置（配置弹窗保存时调用）
	 */
	setSiteContent: (content: SiteContent) => {
		// 整体替换站点配置
		set({ siteContent: content })
	},
	/**
	 * 更新卡片样式配置（首页布局编辑保存时调用）
	 */
	setCardStyles: (styles: CardStyles) => {
		// 整体替换卡片样式
		set({ cardStyles: styles })
	},
	/**
	 * 重置站点内容为 JSON 文件里的默认值
	 */
	resetSiteContent: () => {
		// 用默认 JSON 的浅拷贝覆盖当前配置
		set({ siteContent: { ...siteContent } })
	},
	/**
	 * 重置卡片样式为 JSON 文件里的默认值
	 */
	resetCardStyles: () => {
		// 用默认 JSON 的浅拷贝覆盖当前样式
		set({ cardStyles: { ...cardStyles } })
	},
	/**
	 * 重新生成背景气泡：仅递增计数器
	 * 背景组件监听该值变化后重建气泡动画
	 */
	regenerateBubbles: () => {
		// 计数器 +1，触发依赖它的组件重渲染
		set(state => ({ regenerateKey: state.regenerateKey + 1 }))
	},
	/**
	 * 开关站点配置弹窗
	 */
	setConfigDialogOpen: (open: boolean) => {
		// 更新弹窗开关状态
		set({ configDialogOpen: open })
	}
}))
