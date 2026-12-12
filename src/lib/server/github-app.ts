import 'server-only'
import { createHash, createHmac, createSign, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { NextRequest } from 'next/server'

export const sessionCookie = 'blog_admin'
export const branch = process.env.NEXT_PUBLIC_GITHUB_BRANCH!
export const owner = process.env.NEXT_PUBLIC_GITHUB_OWNER!
export const repo = process.env.NEXT_PUBLIC_GITHUB_REPO!

export function allowedOrigin(req: NextRequest) {
	const origin = process.env.BLOG_ADMIN_ORIGIN
	if (!origin || req.nextUrl.host !== new URL(origin).host) return false
	if (process.env.NODE_ENV === 'production' && !origin.startsWith('https://')) return false
	return req.method === 'GET' || req.headers.get('origin') === origin
}

async function secret() {
	const value = (await readFile(process.env.BLOG_ADMIN_CODE_PATH!, 'utf8')).trim()
	if (value.length < 32) throw new Error('Missing admin configuration')
	return value
}

function equal(a: string, b: string) {
	const hash = (v: string) => createHash('sha256').update(v).digest()
	return timingSafeEqual(hash(a), hash(b))
}

export async function issueSession(code: string) {
	const key = await secret()
	if (!equal(code, key)) return null
	await installationToken()
	const expiry = String(Date.now() + 60 * 60 * 1000)
	return expiry + '.' + createHmac('sha256', key).update(expiry).digest('hex')
}

export async function authenticated(req: NextRequest) {
	const cookie = req.cookies.get(sessionCookie)?.value
	if (!cookie) return false
	const [expiry, signature] = cookie.split('.')
	return (
		Number(expiry) > Date.now() &&
		equal(
			signature || '',
			createHmac('sha256', await secret())
				.update(expiry)
				.digest('hex')
		)
	)
}

let cached: { token: string; expires: number } | undefined
export async function installationToken() {
	if (cached && cached.expires > Date.now() + 60000) return cached.token
	const encode = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url')
	const now = Math.floor(Date.now() / 1000)
	const payload = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iss: process.env.GITHUB_APP_ID, iat: now - 60, exp: now + 480 })
	const pem = await readFile(process.env.GITHUB_PRIVATE_KEY_PATH!)
	let signature: string
	try {
		signature = createSign('RSA-SHA256').update(payload).sign(pem, 'base64url')
	} finally {
		pem.fill(0)
	}
	const result = await fetch('https://api.github.com/app/installations/' + process.env.GITHUB_INSTALLATION_ID + '/access_tokens', {
		method: 'POST',
		cache: 'no-store',
		redirect: 'error',
		headers: { Authorization: 'Bearer ' + payload + '.' + signature, Accept: 'application/vnd.github+json' },
		body: JSON.stringify({ repositories: [repo], permissions: { contents: 'write' } })
	})
	if (!result.ok) throw new Error('GitHub App authentication failed (' + result.status + ')')
	const data = await result.json()
	cached = { token: data.token, expires: Date.parse(data.expires_at) }
	return cached.token
}
