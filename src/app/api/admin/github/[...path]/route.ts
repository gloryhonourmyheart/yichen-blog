import { NextRequest } from 'next/server'
import { allowedOrigin, authenticated, branch, installationToken, owner, repo } from '@/lib/server/github-app'

async function forward(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
	if (!allowedOrigin(req) || !(await authenticated(req))) return new Response(null, { status: 403 })
	const { path } = await ctx.params
	if (path.some(p => !p || p === '.' || p === '..' || /[/\\?#]/.test(p))) return new Response(null, { status: 400 })
	const endpoint = path.join('/')
	const data = req.method === 'GET' ? undefined : await req.json()
	const contents = endpoint.startsWith('contents/public/') || endpoint.startsWith('contents/src/config/')
	const valid =
		(req.method === 'GET' && (endpoint === 'git/ref/heads/' + branch || contents)) ||
		(req.method === 'POST' && ['git/blobs', 'git/trees', 'git/commits'].includes(endpoint)) ||
		(req.method === 'PATCH' && endpoint === 'git/refs/heads/' + branch && data.force === false) ||
		(req.method === 'PUT' && contents && data.branch === branch)
	if (!valid) return new Response(null, { status: 403 })
	const url = new URL('https://api.github.com/repos/' + owner + '/' + repo + '/' + path.map(encodeURIComponent).join('/'))
	if (req.method === 'GET' && contents) url.searchParams.set('ref', branch)
	try {
		const result = await fetch(url, {
			method: req.method,
			cache: 'no-store',
			redirect: 'error',
			headers: { Authorization: 'Bearer ' + (await installationToken()), Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
			body: data && JSON.stringify(data)
		})
		return new Response(result.body, { status: result.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
	} catch {
		return new Response(null, { status: 502 })
	}
}
export { forward as GET, forward as POST, forward as PATCH, forward as PUT }
