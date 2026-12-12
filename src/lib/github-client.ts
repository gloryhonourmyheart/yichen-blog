'use client' // 标记为客户端模块：本文件所有代码只在浏览器端运行，不会打包进服务端

// 导入全局认证状态 store：用于 401 时清除本地认证缓存
import { useAuthStore } from '@/hooks/use-auth'
// 导入 jsrsasign 库：用于 RSA 签名（生成 GitHub App 的 JWT）
import { KJUR, KEYUTIL } from 'jsrsasign'
// 导入 toast 提示组件：用于错误提示
import { toast } from 'sonner'

// GitHub REST API 的统一基地址
export const GH_API = 'https://api.github.com'

/**
 * 处理 401（未授权）错误的统一入口
 * 说明 token 已过期或失效，需要清除本地所有认证缓存，让用户重新导入私钥
 */
function handle401Error(): void {
	// SSR 环境下没有 sessionStorage，直接返回避免报错
	if (typeof sessionStorage === 'undefined') return
	try {
		// 调用 zustand store 的静态方法清除认证状态（不依赖 React 组件上下文）
		useAuthStore.getState().clearAuth()
	} catch (error) {
		// 清除失败只打印日志，不抛出（避免掩盖原始的 401 错误）
		console.error('Failed to clear auth cache:', error)
	}
}

/**
 * 处理 422（请求过快/校验失败）错误的统一入口
 * GitHub API 有速率限制，操作太快会返回 422
 */
function handle422Error(): void {
	// 弹出友好提示，让用户放慢操作
	toast.error('操作太快了，请操作慢一点')
}

/**
 * 将 UTF-8 字符串编码为 Base64
 * btoa 原生只支持 Latin1，所以先用 encodeURIComponent + unescape 把 UTF-8 转成 Latin1 字节序列
 * @param input 任意 UTF-8 字符串（如中文内容）
 * @returns Base64 编码后的字符串
 */
export function toBase64Utf8(input: string): string {
	return btoa(unescape(encodeURIComponent(input)))
}

/**
 * 用 GitHub App 的私钥签发 JWT（JSON Web Token）
 * 这是 GitHub App 认证的第一步：JWT 用来证明"我是这个 App"
 * @param appId GitHub App 的 ID
 * @param privateKeyPem 用户导入的 PEM 格式 RSA 私钥
 * @returns 签名好的 JWT 字符串
 */
export function signAppJwt(appId: string, privateKeyPem: string): string {
	// 获取当前时间戳（秒级），JWT 的时间字段都用秒
	const now = Math.floor(Date.now() / 1000)
	// JWT 头：使用 RS256 算法（RSA + SHA256）签名
	const header = { alg: 'RS256', typ: 'JWT' }
	// JWT 载荷：iat=签发时间（提前 60 秒补偿时钟偏差），exp=过期时间（8 分钟，GitHub 要求最长 10 分钟），iss=签发者（App ID）
	const payload = { iat: now - 60, exp: now + 8 * 60, iss: appId }
	// 将 PEM 文本解析为密钥对象
	const prv = KEYUTIL.getKey(privateKeyPem) as unknown as string
	// 用 RS256 算法对 header.payload 进行签名，生成完整的 JWT
	return KJUR.jws.JWS.sign('RS256', JSON.stringify(header), JSON.stringify(payload), prv)
}

/**
 * 用 JWT 查询 GitHub App 在指定仓库上的安装 ID
 * 一个 App 可以安装到多个仓库，每个安装有唯一的 installationId
 * @param jwt 刚签发的 JWT
 * @param owner 仓库所有者（用户名/组织名）
 * @param repo 仓库名
 * @returns installationId（数字）
 */
export async function getInstallationId(jwt: string, owner: string, repo: string): Promise<number> {
	// 调用 GitHub API：查询某仓库上本 App 的安装信息
	const res = await fetch(`${GH_API}/repos/${owner}/${repo}/installation`, {
		headers: {
			Authorization: `Bearer ${jwt}`, // 用 JWT 作为Bearer凭证
			Accept: 'application/vnd.github+json', // GitHub API 要求的 Accept 头
			'X-GitHub-Api-Version': '2022-11-28' // 固定 API 版本，避免行为变化
		}
	})
	// 401 = JWT 无效或过期，清除认证缓存
	if (res.status === 401) handle401Error()
	// 422 = 请求过快，弹提示
	if (res.status === 422) handle422Error()
	// 其他非 2xx 状态直接抛错
	if (!res.ok) throw new Error(`installation lookup failed: ${res.status}`)
	// 解析响应 JSON
	const data = await res.json()
	// 返回安装 ID
	return data.id
}

/**
 * 用 JWT 为指定安装创建 access_token（安装令牌）
 * 这是认证链的最后一步：后续所有仓库操作都用这个 token
 * 注意：该 token 有效期只有 1 小时，且权限仅限 App 被授权的范围
 * @param jwt 刚签发的 JWT
 * @param installationId 安装 ID
 * @returns installation access token 字符串
 */
export async function createInstallationToken(jwt: string, installationId: number): Promise<string> {
	// 调用 GitHub API：为安装创建 access_token（POST 请求）
	const res = await fetch(`${GH_API}/app/installations/${installationId}/access_tokens`, {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${jwt}`, // JWT 凭证
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2022-11-28'
		}
	})
	// 401 = JWT 无效，清除缓存
	if (res.status === 401) handle401Error()
	// 422 = 请求过快
	if (res.status === 422) handle422Error()
	// 非 2xx 抛错
	if (!res.ok) throw new Error(`create token failed: ${res.status}`)
	// 解析响应
	const data = await res.json()
	// 返回安装令牌
	return data.token as string
}

/**
 * 获取仓库中某个文件的 sha（Git 对象哈希）
 * 用途：更新文件时必须带上原文件的 sha，否则 GitHub 会拒绝（防止覆盖他人修改）
 * @param token installation token
 * @param path 文件在仓库中的路径，如 "public/blogs/index.json"
 * @param branch 分支名
 * @returns 文件的 sha；文件不存在时返回 undefined
 */
export async function getFileSha(token: string, owner: string, repo: string, path: string, branch: string): Promise<string | undefined> {
	// 调用 Contents API 获取文件元信息（?ref 指定分支）
	const res = await fetch(`${GH_API}/repos/${owner}/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(branch)}`, {
		headers: {
			Authorization: `Bearer ${token}`, // 安装令牌凭证
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2022-11-28'
		}
	})
	// 401 清除认证缓存
	if (res.status === 401) handle401Error()
	// 422 弹提示
	if (res.status === 422) handle422Error()
	// 404 = 文件不存在，这是正常业务场景（新建文件），返回 undefined 而不报错
	if (res.status === 404) return undefined
	// 其他错误抛出
	if (!res.ok) throw new Error(`get file sha failed: ${res.status}`)
	// 解析响应
	const data = await res.json()
	// 返回文件的 sha（防御性处理：data 可能为 null）
	return (data && data.sha) || undefined
}

/**
 * 创建或更新单个文件（Contents API 的 PUT 方法）
 * 适合单文件操作；多文件批量提交请用下方的 tree/commit 系列 API（一个 commit 改多个文件）
 * @param contentBase64 文件内容的 Base64 编码
 * @param message 提交信息
 * @param branch 目标分支
 */
export async function putFile(token: string, owner: string, repo: string, path: string, contentBase64: string, message: string, branch: string) {
	// 先查询文件现有 sha（更新时必须带上；新建时为 undefined 可以不带）
	const sha = await getFileSha(token, owner, repo, path, branch)
	// 调用 Contents API 创建/更新文件
	const res = await fetch(`${GH_API}/repos/${owner}/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`, {
		method: 'PUT',
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2022-11-28',
			'Content-Type': 'application/json'
		},
		// 请求体：提交信息 + Base64 内容 + 分支 + （若文件已存在）原 sha
		body: JSON.stringify({ message, content: contentBase64, branch, ...(sha ? { sha } : {}) })
	})
	// 统一错误处理
	if (res.status === 401) handle401Error()
	if (res.status === 422) handle422Error()
	if (!res.ok) throw new Error(`put file failed: ${res.status}`)
	// 返回 GitHub 的响应（包含新 commit 信息）
	return res.json()
}

// ==================== 批量提交 API（Git Database API 系列） ====================
// 以下 4 个函数组合使用，可以用一次 commit 修改多个文件（发布博客的核心流程）：
// getRef → createBlob(多个) → createTree → createCommit → updateRef

/**
 * 获取某个引用（分支/标签）当前指向的 commit sha
 * 批量提交流程的第一步：拿到最新 commit 作为父提交
 * @param ref 引用名，如 "heads/main" 表示 main 分支
 */
export async function getRef(token: string, owner: string, repo: string, ref: string): Promise<{ sha: string }> {
	// 调用 Git References API 查询引用
	const res = await fetch(`${GH_API}/repos/${owner}/${repo}/git/ref/${ref.split('/').map(encodeURIComponent).join('/')}`, {
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2022-11-28'
		}
	})
	if (res.status === 401) handle401Error()
	if (res.status === 422) handle422Error()
	if (!res.ok) throw new Error(`get ref failed: ${res.status}`)
	const data = await res.json()
	// 返回该引用指向的 commit sha
	return { sha: data.object.sha }
}

/**
 * Git 树中单个条目的类型定义
 * 描述"这次提交要创建/修改哪些文件"
 */
export type TreeItem = {
	path: string // 文件路径，如 "public/blogs/xxx/index.md"
	mode: '100644' | '100755' | '040000' | '160000' | '120000' // 文件模式：100644=普通文件，100755=可执行文件，040000=目录，160000=子模块，120000=符号链接
	type: 'blob' | 'tree' | 'commit' // 对象类型：blob=文件，tree=目录，commit=子模块引用
	content?: string // 文件内容（与 sha 二选一，直接内联内容时用）
	sha?: string | null // 已有 blob 的 sha（引用已上传的 blob 时用）
}

/**
 * 创建一个 Git 树（tree 对象）
 * 树 = 一次提交中所有文件路径与内容的快照
 * @param tree 要变更的文件条目列表
 * @param baseTree 基础树的 sha：新树在旧树基础上叠加变更（只传变更的文件，其余保持不变）
 */
export async function createTree(token: string, owner: string, repo: string, tree: TreeItem[], baseTree?: string): Promise<{ sha: string }> {
	// 调用 Git Trees API 创建树
	const res = await fetch(`${GH_API}/repos/${owner}/${repo}/git/trees`, {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2022-11-28',
			'Content-Type': 'application/json'
		},
		// base_tree 指定旧树，tree 数组里只放变更的文件
		body: JSON.stringify({ tree, base_tree: baseTree })
	})
	if (res.status === 401) handle401Error()
	if (res.status === 422) handle422Error()
	if (!res.ok) throw new Error(`create tree failed: ${res.status}`)
	const data = await res.json()
	// 返回新树的 sha
	return { sha: data.sha }
}

/**
 * 创建一个 commit（提交对象）
 * @param message 提交信息
 * @param tree 本次提交对应的树 sha
 * @param parents 父提交 sha 数组（普通提交只有 1 个父；合并提交有 2 个）
 */
export async function createCommit(token: string, owner: string, repo: string, message: string, tree: string, parents: string[]): Promise<{ sha: string }> {
	// 调用 Git Commits API 创建提交
	const res = await fetch(`${GH_API}/repos/${owner}/${repo}/git/commits`, {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2022-11-28',
			'Content-Type': 'application/json'
		},
		// 提交 = 提交信息 + 树快照 + 父提交链
		body: JSON.stringify({ message, tree, parents })
	})
	if (res.status === 401) handle401Error()
	if (res.status === 422) handle422Error()
	if (!res.ok) throw new Error(`create commit failed: ${res.status}`)
	const data = await res.json()
	// 返回新提交的 sha
	return { sha: data.sha }
}

/**
 * 更新引用：把分支指针移动到新 commit 上（相当于 git push 的最后一步）
 * 注意：此时改动才真正在远程分支上生效
 * @param ref 引用名，如 "heads/main"
 * @param sha 新 commit 的 sha
 * @param force 是否强制移动（默认 false；true 相当于 git push --force）
 */
export async function updateRef(token: string, owner: string, repo: string, ref: string, sha: string, force = false): Promise<void> {
	// 调用 Git References API 的 PATCH 方法更新引用指向
	const res = await fetch(`${GH_API}/repos/${owner}/${repo}/git/refs/${ref.split('/').map(encodeURIComponent).join('/')}`, {
		method: 'PATCH',
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2022-11-28',
			'Content-Type': 'application/json'
		},
		body: JSON.stringify({ sha, force })
	})
	if (res.status === 401) handle401Error()
	if (res.status === 422) handle422Error()
	if (!res.ok) throw new Error(`update ref failed: ${res.status}`)
	// 无返回值，成功即分支已更新
}

/**
 * 从仓库读取一个文本文件的内容
 * @param ref 分支名或 commit sha
 * @returns 文件的 UTF-8 文本内容；文件不存在时返回 null
 */
export async function readTextFileFromRepo(token: string, owner: string, repo: string, path: string, ref: string): Promise<string | null> {
	// 调用 Contents API 获取文件（带 ?ref 指定分支/提交）
	const res = await fetch(`${GH_API}/repos/${owner}/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`, {
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2022-11-28'
		}
	})
	if (res.status === 401) handle401Error()
	if (res.status === 422) handle422Error()
	// 404 = 文件不存在，返回 null（业务上常用于"首次创建索引文件"的判断）
	if (res.status === 404) return null
	if (!res.ok) throw new Error(`read file failed: ${res.status}`)
	const data: any = await res.json()
	// 如果返回的是数组（目录）或没有 content 字段，视为读取失败
	if (Array.isArray(data) || !data.content) return null
	try {
		// GitHub 返回的 content 是 Base64，先 atob 解码，再用 escape/decodeURIComponent 还原 UTF-8 中文
		return decodeURIComponent(escape(atob(data.content)))
	} catch {
		// 解码失败时降级：直接返回 atob 结果（适用于纯 ASCII 内容）
		return atob(data.content)
	}
}

/**
 * 递归列出仓库中某个目录下的所有文件路径
 * 通过 Contents API 逐层遍历目录树实现
 * @param path 起始目录，如 "public/blogs"
 * @returns 该目录下所有文件的完整路径数组
 */
export async function listRepoFilesRecursive(token: string, owner: string, repo: string, path: string, ref: string): Promise<string[]> {
	// 内部递归函数：抓取某个路径的内容
	async function fetchPath(targetPath: string): Promise<string[]> {
		// 调用 Contents API（路径指向目录时返回数组）
		const res = await fetch(`${GH_API}/repos/${owner}/${repo}/contents/${targetPath.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`, {
			headers: {
				Authorization: `Bearer ${token}`,
				Accept: 'application/vnd.github+json',
				'X-GitHub-Api-Version': '2022-11-28'
			}
		})
		if (res.status === 401) handle401Error()
		if (res.status === 422) handle422Error()
		// 目录不存在返回空数组
		if (res.status === 404) return []
		if (!res.ok) throw new Error(`read directory failed: ${res.status}`)
		const data: any = await res.json()
		// 返回值是数组 = 目录，遍历其子项
		if (Array.isArray(data)) {
			const files: string[] = []
			// 遍历目录下的每个条目
			for (const item of data) {
				// 文件：直接收集路径
				if (item.type === 'file') {
					files.push(item.path)
					// 目录：递归深入，把子目录里的文件也收进来
				} else if (item.type === 'dir') {
					const nested = await fetchPath(item.path)
					files.push(...nested)
				}
			}
			return files
		}
		// 返回值不是数组但 type=file = 路径本身就是单个文件
		if (data?.type === 'file') return [data.path]
		// 返回值是单个目录对象 = 继续递归该目录
		if (data?.type === 'dir') return fetchPath(data.path)
		// 其他情况返回空
		return []
	}

	// 从指定路径开始递归
	return fetchPath(path)
}

/**
 * 创建 blob（Git 文件内容对象）
 * 批量提交流程中用来上传文件内容，先拿到 blob sha 再放进 tree
 * @param content 文件内容（编码后）
 * @param encoding 内容编码：'base64'（图片/二进制用）或 'utf-8'（纯文本用）
 */
export async function createBlob(
	token: string,
	owner: string,
	repo: string,
	content: string,
	encoding: 'utf-8' | 'base64' = 'base64' // 默认 base64，因为图片是二进制必须走 base64
): Promise<{ sha: string }> {
	// 调用 Git Blobs API 创建 blob
	const res = await fetch(`${GH_API}/repos/${owner}/${repo}/git/blobs`, {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2022-11-28',
			'Content-Type': 'application/json'
		},
		// 请求体：内容 + 编码方式
		body: JSON.stringify({ content, encoding })
	})
	if (res.status === 401) handle401Error()
	if (res.status === 422) handle422Error()
	if (!res.ok) throw new Error(`create blob failed: ${res.status}`)
	const data = await res.json()
	// 返回 blob 的 sha（后续 createTree 时引用它）
	return { sha: data.sha }
}
