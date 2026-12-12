import { NextRequest, NextResponse } from 'next/server'
import { allowedOrigin, authenticated, issueSession, sessionCookie } from '@/lib/server/github-app'

export async function GET(req: NextRequest) {
	return NextResponse.json({ authenticated: allowedOrigin(req) && (await authenticated(req)) }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
	if (!allowedOrigin(req)) return new Response(null, { status: 403 })
	try {
		const { code } = await req.json()
		const value = typeof code === 'string' && (await issueSession(code))
		if (!value) return new Response(null, { status: 401 })
		const res = new NextResponse(null, { status: 204 })
		res.cookies.set(sessionCookie, value, {
			httpOnly: true,
			sameSite: 'strict',
			secure: process.env.NODE_ENV === 'production',
			maxAge: 3600,
			path: '/api/admin'
		})
		return res
	} catch {
		return new Response('GitHub App 认证失败，请检查本地服务端配置和网络', { status: 502 })
	}
}
export async function DELETE(req: NextRequest) {
	if (!allowedOrigin(req)) return new Response(null, { status: 403 })
	const res = new NextResponse(null, { status: 204 })
	res.cookies.set(sessionCookie, '', { maxAge: 0, path: '/api/admin' })
	return res
}
