// 认证工具模块：管理 GitHub App 的 token 与私钥缓存
// 核心职责：token 的缓存/签发、PEM 私钥的加密存取
import { createInstallationToken, getInstallationId, signAppJwt } from './github-client' // GitHub API 三件套：签 JWT → 查安装 → 建 token
import { GITHUB_CONFIG } from '@/consts' // 全局 GitHub 配置（OWNER/REPO/BRANCH/APP_ID/ENCRYPT_KEY）
import { useAuthStore } from '@/hooks/use-auth' // 认证相关的 zustand store（读取内存中的私钥）
import { toast } from 'sonner' // toast 提示
import { decrypt,encrypt } from './aes256-util' // AES-256 加解密工具（用于私钥落盘前加密）

// sessionStorage 的 key：缓存 GitHub installation token
const GITHUB_TOKEN_CACHE_KEY = 'github_token'
// sessionStorage 的 key：缓存加密后的 PEM 私钥
const GITHUB_PEM_CACHE_KEY = 'p_info'

/**
 * 从 sessionStorage 读取缓存的 token
 * @returns token 字符串；无缓存或 SSR 环境返回 null
 */
function getTokenFromCache(): string | null {
	// SSR 环境没有 sessionStorage，直接返回 null
	if (typeof sessionStorage === 'undefined') return null
	try {
		// 读取 token 缓存
		return sessionStorage.getItem(GITHUB_TOKEN_CACHE_KEY)
	} catch {
		// 读取异常（如隐私模式禁用存储）返回 null
		return null
	}
}

/**
 * 把 token 写入 sessionStorage 缓存
 * 作用：避免每次操作都重新走一遍「签 JWT → 查安装 → 建 token」的昂贵流程
 */
function saveTokenToCache(token: string): void {
	// SSR 环境跳过
	if (typeof sessionStorage === 'undefined') return
	try {
		// 写入缓存
		sessionStorage.setItem(GITHUB_TOKEN_CACHE_KEY, token)
	} catch (error) {
		// 写入失败只打日志（缓存失败不影响主流程）
		console.error('Failed to save token to cache:', error)
	}
}

/**
 * 清除 token 缓存（token 过期或用户登出时调用）
 */
function clearTokenCache(): void {
	// SSR 环境跳过
	if (typeof sessionStorage === 'undefined') return
	try {
		// 移除 token 缓存
		sessionStorage.removeItem(GITHUB_TOKEN_CACHE_KEY)
	} catch (error) {
		// 移除失败只打日志
		console.error('Failed to clear token cache:', error)
	}
}

/**
 * 从缓存读取 PEM 私钥（解密后返回）
 * @returns 明文 PEM 字符串；无缓存或解密失败返回 null
 */
export async function getPemFromCache(): Promise<string | null> {
	// SSR 环境跳过
	if (typeof sessionStorage === 'undefined') return null
	try {
		// 读取加密后的 pem
		const encryptedPem = sessionStorage.getItem(GITHUB_PEM_CACHE_KEY)
		// 没有缓存直接返回 null
		if (!encryptedPem) return null
		// 用 AES-256 解密后返回明文
		return await decrypt(encryptedPem, GITHUB_CONFIG.ENCRYPT_KEY)
	} catch {
		// 解密失败（如密钥不匹配）返回 null
		return null
	}
}

/**
 * 把 PEM 私钥加密后写入缓存
 * 安全设计：私钥不明文落盘，先 AES 加密再存储
 */
export async function savePemToCache(pem: string): Promise<void> {
	// SSR 环境跳过
	if (typeof sessionStorage === 'undefined') return
	try {
		// 加密 pem 后存储
		const encryptedPem = await encrypt(pem, GITHUB_CONFIG.ENCRYPT_KEY)
		// 写入 sessionStorage
		sessionStorage.setItem(GITHUB_PEM_CACHE_KEY, encryptedPem)
	} catch (error) {
		// 写入失败只打日志
		console.error('Failed to save pem to cache:', error)
	}
}

/**
 * 清除 PEM 私钥缓存
 */
function clearPemCache(): void {
	// SSR 环境跳过
	if (typeof sessionStorage === 'undefined') return
	try {
		// 移除 pem 缓存
		sessionStorage.removeItem(GITHUB_PEM_CACHE_KEY)
	} catch (error) {
		// 移除失败只打日志
		console.error('Failed to clear pem cache:', error)
	}
}

/**
 * 清除所有认证缓存（token + pem）
 * 用户主动登出或 401 失效时调用
 */
export function clearAllAuthCache(): void {
	// 分别清除两类缓存
	clearTokenCache()
	clearPemCache()
}

/**
 * 判断当前是否已有可用认证
 * 有 token 缓存 或 有 pem 缓存 都算已认证
 */
export async function hasAuth(): Promise<boolean> {
	// token 或 pem 任一存在即视为已认证
	return !!getTokenFromCache() || !!(await getPemFromCache())
}

/**
 * 统一的认证 Token 获取
 * 自动处理缓存、签发等逻辑
 * @returns GitHub Installation Token
 */
export async function getAuthToken(): Promise<string> {
	// 1. 先尝试从缓存获取 token（命中则免去整套签发流程）
	const cachedToken = getTokenFromCache()
	if (cachedToken) {
		// 提示用户当前使用缓存令牌
		toast.info('使用缓存的令牌...')
		// 直接返回缓存的 token
		return cachedToken
	}

	// 2. 缓存未命中，从全局 store 获取私钥（用户之前导入的）
	const privateKey = useAuthStore.getState().privateKey
	if (!privateKey) {
		// 没有私钥无法认证，抛出明确错误引导用户先导入
		throw new Error('需要先设置私钥。请使用 useAuth().setPrivateKey()')
	}

	// 提示开始签发 JWT
	toast.info('正在签发 JWT...')
	// 用 App ID + 私钥签出 JWT
	if (!/^\d+$/.test(GITHUB_CONFIG.APP_ID)) throw new Error('请在 .env.local 配置 NEXT_PUBLIC_GITHUB_APP_ID 后重启开发服务')
	const jwt = signAppJwt(GITHUB_CONFIG.APP_ID, privateKey)

	// 提示开始查询安装信息
	toast.info('正在获取安装信息...')
	// 用 JWT 查询本 App 在目标仓库上的 installationId
	const installationId = await getInstallationId(jwt, GITHUB_CONFIG.OWNER, GITHUB_CONFIG.REPO)

	// 提示开始创建安装令牌
	toast.info('正在创建安装令牌...')
	// 用 JWT + installationId 换取真正的操作令牌
	const token = await createInstallationToken(jwt, installationId)

	// 把新 token 存入缓存，下次免签发
	saveTokenToCache(token)

	// 返回可用 token
	return token
}
