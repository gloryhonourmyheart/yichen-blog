'use client'

import { create } from 'zustand'

export const useAuthStore = create<{ isAuth: boolean; clearAuth: () => void }>(set => ({
	isAuth: false,
	clearAuth: () => set({ isAuth: false })
}))

if (typeof window !== 'undefined') {
	sessionStorage.removeItem('p_info')
	sessionStorage.removeItem('github_token')
	fetch('/api/admin/session', { cache: 'no-store' }).then(res => res.json()).then(data => {
		if (data.authenticated) useAuthStore.setState({ isAuth: true })
	}).catch(() => {})
}
