'use client'

import { putFile, toBase64Utf8, readTextFileFromRepo } from '@/lib/github-client'

import type { BlogIndexItem } from '@/app/blog/types'

export type { BlogIndexItem } from '@/app/blog/types'

export async function upsertBlogsIndex(token: string, owner: string, repo: string, item: BlogIndexItem, branch: string): Promise<void> {
	const indexPath = 'public/blogs/index.json'
	const text = await readTextFileFromRepo(token, owner, repo, indexPath, branch)
	if (text === null) throw new Error('未找到文章索引，请检查目标仓库和分支')
	const list: BlogIndexItem[] = JSON.parse(text)
	if (!Array.isArray(list)) throw new Error('文章索引格式错误，已停止写入')
	const map = new Map<string, BlogIndexItem>(list.map(i => [i.slug, i]))
	map.set(item.slug, item)
	const next = Array.from(map.values()).sort((a, b) => (b.date || '').localeCompare(a.date || ''))
	const base64 = toBase64Utf8(JSON.stringify(next, null, 2))
	await putFile(token, owner, repo, indexPath, base64, 'Update blogs index', branch)
}

export async function prepareBlogsIndex(token: string, owner: string, repo: string, item: BlogIndexItem, branch: string): Promise<string> {
	const indexPath = 'public/blogs/index.json'
	const text = await readTextFileFromRepo(token, owner, repo, indexPath, branch)
	if (text === null) throw new Error('未找到文章索引，请检查目标仓库和分支')
	const list: BlogIndexItem[] = JSON.parse(text)
	if (!Array.isArray(list)) throw new Error('文章索引格式错误，已停止写入')
	const map = new Map<string, BlogIndexItem>(list.map(i => [i.slug, i]))
	map.set(item.slug, item)
	const next = Array.from(map.values()).sort((a, b) => (b.date || '').localeCompare(a.date || ''))
	return JSON.stringify(next, null, 2)
}

export async function removeBlogsFromIndex(token: string, owner: string, repo: string, slugs: string[], branch: string): Promise<string> {
	const indexPath = 'public/blogs/index.json'
	const text = await readTextFileFromRepo(token, owner, repo, indexPath, branch)
	if (text === null) throw new Error('未找到文章索引，请检查目标仓库和分支')
	const list: BlogIndexItem[] = JSON.parse(text)
	if (!Array.isArray(list)) throw new Error('文章索引格式错误，已停止写入')
	const slugSet = new Set(slugs.filter(Boolean))
	if (slugSet.size === 0) {
		return JSON.stringify(list, null, 2)
	}
	const next = list.filter(item => !slugSet.has(item.slug))
	return JSON.stringify(next, null, 2)
}

export async function removeBlogFromIndex(token: string, owner: string, repo: string, slug: string, branch: string): Promise<string> {
	return removeBlogsFromIndex(token, owner, repo, [slug], branch)
}
