// 首页入口组件（路由：/ ）
// 核心逻辑：读取配置 → 按开关+屏幕尺寸渲染卡片 → 支持拖拽编辑布局
// 括号 (home) 是 Next.js 路由组：不影响 URL，仅用于组织文件
'use client' // 客户端组件：依赖浏览器交互（拖拽、快捷键、动画）

// 导入首页的各张卡片组件
import HiCard from '@/app/(home)/hi-card' // 问候卡片（中间的主内容）
import ArtCard from '@/app/(home)/art-card' // 艺术图片卡片
import ClockCard from '@/app/(home)/clock-card' // 时钟卡片
import CalendarCard from '@/app/(home)/calendar-card' // 日历卡片
import SocialButtons from '@/app/(home)/social-buttons' // 社交外链按钮组
import ShareCard from '@/app/(home)/share-card' // 分享内容卡片
import AritcleCard from '@/app/(home)/aritcle-card' // 最新文章卡片
import WriteButtons from '@/app/(home)/write-buttons' // 写作入口按钮
import LikePosition from './like-position' // 点赞组件
import HatCard from './hat-card' // 帽子装饰卡片（可给头像戴帽子）
import BeianCard from './beian-card' // 备案信息卡片
// 导入屏幕尺寸 hook：判断是否为小屏
import { useSize } from '@/hooks/use-size'
// motion 动画库（framer-motion 的新包名）
import { motion } from 'motion/react'
// 布局编辑 store：管理拖拽编辑模式状态
import { useLayoutEditStore } from './stores/layout-edit-store'
// 站点配置 store：管理卡片开关和站点内容
import { useConfigStore } from './stores/config-store'
// toast 提示
import { toast } from 'sonner'
// 站点配置弹窗（Ctrl+, 打开）
import ConfigDialog from './config-dialog/index'
// React hooks
import { useEffect } from 'react'
// 圣诞雪花背景组件
import SnowfallBackground from '@/layout/backgrounds/snowfall'

// 首页主组件
export default function Home() {
	// 获取屏幕尺寸信息：maxSM 为 true 表示当前是小屏（移动端）
	const { maxSM } = useSize()
	// 从配置 store 取：卡片样式配置、配置弹窗开关、站点内容
	const { cardStyles, configDialogOpen, setConfigDialogOpen, siteContent } = useConfigStore()
	// 从布局编辑 store 取：是否处于拖拽编辑模式
	const editing = useLayoutEditStore(state => state.editing)
	// 取保存编辑动作
	const saveEditing = useLayoutEditStore(state => state.saveEditing)
	// 取取消编辑动作
	const cancelEditing = useLayoutEditStore(state => state.cancelEditing)

	/**
	 * 保存拖拽后的卡片位置偏移
	 * 注意：只保存到本地 store，尚未提交到远程配置
	 */
	const handleSave = () => {
		// 调用 store 的保存逻辑
		saveEditing()
		// 提示用户保存成功但未同步远程
		toast.success('首页布局偏移已保存（尚未提交到远程配置）')
	}

	/**
	 * 取消本次拖拽布局修改，恢复到编辑前状态
	 */
	const handleCancel = () => {
		// 调用 store 的取消逻辑
		cancelEditing()
		// 提示已取消
		toast.info('已取消此次拖拽布局修改')
	}

	// 注册全局快捷键：Ctrl/Cmd + L 或 Ctrl/Cmd + , 打开配置弹窗
	useEffect(() => {
		// 键盘按下的事件处理函数
		const handleKeyDown = (e: KeyboardEvent) => {
			// 匹配 Ctrl（Windows）或 Cmd（Mac）+ L 或逗号键
			if ((e.ctrlKey || e.metaKey) && (e.key === 'l' || e.key === ',')) {
				// 阻止浏览器默认行为（如 Ctrl+L 聚焦地址栏）
				e.preventDefault()
				// 打开配置弹窗
				setConfigDialogOpen(true)
			}
		}

		// 挂载时注册键盘监听
		window.addEventListener('keydown', handleKeyDown)
		// 卸载时移除监听，避免内存泄漏
		return () => {
			window.removeEventListener('keydown', handleKeyDown)
		}
	}, [setConfigDialogOpen]) // 依赖：弹窗开关 setter

	// 页面渲染
	return (
		<>
			{/* 圣诞模式开启时：渲染底层雪花背景（zIndex=0 在卡片后面） */}
			{siteContent.enableChristmas && <SnowfallBackground zIndex={0} count={!maxSM ? 125 : 20} />}

			{/* 拖拽编辑模式：顶部浮出操作提示条 */}
			{editing && (
				<div className='pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center pt-6'>
					{/* 提示条容器：backdrop-blur 毛玻璃效果 */}
					<div className='pointer-events-auto flex items-center gap-3 rounded-2xl bg-white/80 px-4 py-2 shadow-lg backdrop-blur'>
						{/* 提示文案 */}
						<span className='text-xs text-gray-600'>正在编辑首页布局，拖拽卡片调整位置</span>
						{/* 按钮组 */}
						<div className='flex gap-2'>
							{/* 取消按钮：带 hover 放大、点击缩小动画 */}
							<motion.button
								type='button'
								whileHover={{ scale: 1.05 }}
								whileTap={{ scale: 0.95 }}
								onClick={handleCancel}
								className='rounded-xl border bg-white px-3 py-1 text-xs font-medium text-gray-700'>
								取消
							</motion.button>
							{/* 保存按钮：brand-btn 品牌色样式 */}
							<motion.button type='button' whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} onClick={handleSave} className='brand-btn px-3 py-1 text-xs'>
								保存偏移
							</motion.button>
						</div>
					</div>
				</div>
			)}

			{/* 卡片渲染区：max-sm 前缀表示移动端改为纵向排列 */}
			<div className='max-sm:flex max-sm:flex-col max-sm:items-center max-sm:gap-6 max-sm:pt-28 max-sm:pb-20'>
				{/* 每张卡片都通过 cardStyles.xxx?.enabled !== false 控制显隐（未配置或 enabled!==false 都显示） */}
				{/* 艺术图片卡片 */}
				{cardStyles.artCard?.enabled !== false && <ArtCard />}
				{/* 问候卡片 */}
				{cardStyles.hiCard?.enabled !== false && <HiCard />}
				{/* 时钟卡片：仅桌面端显示（!maxSM） */}
				{!maxSM && cardStyles.clockCard?.enabled !== false && <ClockCard />}
				{/* 日历卡片：仅桌面端显示 */}
				{!maxSM && cardStyles.calendarCard?.enabled !== false && <CalendarCard />}
				{/* 社交按钮组 */}
				{cardStyles.socialButtons?.enabled !== false && <SocialButtons />}
				{/* 分享卡片：仅桌面端显示 */}
				{!maxSM && cardStyles.shareCard?.enabled !== false && <ShareCard />}
				{/* 最新文章卡片 */}
				{cardStyles.articleCard?.enabled !== false && <AritcleCard />}
				{/* 写作入口按钮：仅桌面端显示 */}
				{!maxSM && cardStyles.writeButtons?.enabled !== false && <WriteButtons />}
				{/* 点赞组件 */}
				{cardStyles.likePosition?.enabled !== false && <LikePosition />}
				{/* 帽子装饰卡片 */}
				{cardStyles.hatCard?.enabled !== false && <HatCard />}
				{/* 备案信息卡片 */}
				{cardStyles.beianCard?.enabled !== false && <BeianCard />}
			</div>

			{/* 圣诞模式开启时：渲染顶层雪花背景（zIndex=2 在卡片前面，营造前后飘雪层次感） */}
			{siteContent.enableChristmas && <SnowfallBackground zIndex={2} count={!maxSM ? 125 : 20} />}

			{/* 站点配置弹窗：受控组件，开关状态由 store 管理 */}
			<ConfigDialog open={configDialogOpen} onClose={() => setConfigDialogOpen(false)} />
		</>
	)
}
