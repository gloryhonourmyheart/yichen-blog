// 全局认证状态 store（zustand）
// 职责：在内存中保存认证状态与私钥，桥接 UI 组件与底层 auth.ts 的缓存逻辑
import { create } from 'zustand' // zustand 状态管理库
import { clearAllAuthCache, getAuthToken as getToken, hasAuth as checkAuth, getPemFromCache, savePemToCache } from '@/lib/auth' // 底层认证工具函数
import { useConfigStore } from '@/app/(home)/stores/config-store' // 站点配置 store（读取 isCachePem 开关）

// store 的类型定义
interface AuthStore {
	// State（状态）
	isAuth: boolean // 是否已认证（决定 UI 上显示"发布"还是"导入密钥"）
	privateKey: string | null // 内存中的 PEM 私钥明文

	// Actions（动作）
	setPrivateKey: (key: string) => Promise<void> // 设置私钥（导入 pem 后调用）
	clearAuth: () => void // 清除认证（登出）
	refreshAuthState: () => void // 从缓存刷新认证状态
	getAuthToken: () => Promise<string> // 获取可用的 GitHub token
}

// 创建认证 store
export const useAuthStore = create<AuthStore>((set, get) => ({
	// 初始状态：未认证、无私钥
	isAuth: false,
	privateKey: null,

	/**
	 * 设置私钥：更新内存状态，并按配置决定是否缓存
	 */
	setPrivateKey: async (key: string) => {
		// 立即更新认证状态为已认证，私钥存入内存
		clearAllAuthCache()
		set({ isAuth: false, privateKey: key })
		try {
			await getToken()
		} catch (error) {
			get().clearAuth()
			throw error
		}
		set({ isAuth: true })
		// 读取站点配置（判断是否允许缓存 pem）
		const { siteContent } = useConfigStore.getState()
		// 仅当配置开启了 isCachePem 时才把私钥加密写入 sessionStorage
		if (siteContent?.isCachePem) {
			// 加密后缓存私钥
			await savePemToCache(key)
		}
	},

	/**
	 * 清除认证：清空所有缓存并重置状态
	 */
	clearAuth: () => {
		// 清掉 sessionStorage 里的 token 和 pem
		clearAllAuthCache()
		// 重置认证标记（私钥置 null 由 clearAllAuthCache 的调用方按需处理）
		set({ isAuth: false, privateKey: null })
	},

	/**
	 * 从底层缓存刷新认证状态（页面加载时调用）
	 */
	refreshAuthState: async () => {
		// 查询缓存中是否有可用凭证，同步到状态
		set({ isAuth: await checkAuth() })
	},

	/**
	 * 获取 GitHub token：透传到底层 getAuthToken，并刷新一次认证状态
	 */
	getAuthToken: async () => {
		// 调用底层的统一 token 获取逻辑（带缓存）
		const token = await getToken()
		// 获取后刷新一次认证状态（token 可能刚被 401 清掉又重建）
		get().refreshAuthState()
		// 返回 token
		return token
	}
}))

// ==================== 模块加载时的初始化 ====================

// 异步恢复私钥：页面刷新后从 sessionStorage 解密恢复 pem 到内存
getPemFromCache().then((key) => {
	// 缓存中有私钥则恢复
	if (key) {
		// 写入 store 状态
		useAuthStore.setState({ privateKey: key })
	}
})

// 异步恢复认证标记：根据缓存情况同步 isAuth 状态
checkAuth().then((isAuth) => {
	// 有任一缓存凭证则标记为已认证
	if (isAuth) {
		// 更新 store 状态
		useAuthStore.setState({ isAuth })
	}
})
