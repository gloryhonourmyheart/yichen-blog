'use client'

import { type RefObject, useRef, useState } from 'react'
import { useAuthStore } from '@/hooks/use-auth'

export function AdminLogin({ dialogRef }: { dialogRef: RefObject<HTMLDialogElement | null> }) {
	const input = useRef<HTMLInputElement>(null)
	const [message, setMessage] = useState('')
	const [busy, setBusy] = useState(false)
	return (
		<dialog ref={dialogRef} className='m-auto rounded-xl border bg-white p-5 text-black backdrop:bg-black/30'>
			<form
				className='grid gap-3'
				onSubmit={async event => {
					event.preventDefault()
					setBusy(true)
					try {
						const res = await fetch('/api/admin/session', {
							method: 'POST',
							headers: { 'Content-Type': 'application/json' },
							body: JSON.stringify({ code: input.current?.value })
						})
						if (!res.ok) throw new Error(res.status === 401 ? '管理口令错误' : 'GitHub App 登录失败，请检查服务端配置和网络')
						useAuthStore.setState({ isAuth: true })
						setMessage('')
						dialogRef.current?.close()
					} catch (error) {
						setMessage(error instanceof Error ? error.message : '登录失败')
					} finally {
						if (input.current) input.current.value = ''
						setBusy(false)
					}
				}}>
				<label>
					站长管理口令 <input ref={input} className='rounded border p-1' type='password' autoComplete='current-password' required />
				</label>
				{message && <p role='alert'>{message}</p>}
				<button type='submit' disabled={busy}>
					{busy ? '验证中…' : '登录'}
				</button>
				<button type='button' onClick={() => dialogRef.current?.close()}>
					取消
				</button>
			</form>
		</dialog>
	)
}
