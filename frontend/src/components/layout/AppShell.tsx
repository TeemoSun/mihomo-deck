import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { ArrowDown, ArrowUp, Link2, LogOut, Moon, MoreHorizontal, Sun } from 'lucide-react'
import { api } from '../../api/client'
import { cn } from '../../lib/cn'
import { formatSpeed } from '../../lib/format'
import { homePath, navigation } from '../../lib/nav'
import { useAuthStore } from '../../stores/useAuthStore'
import { useLiveStore } from '../../stores/useLiveStore'
import { usePrefsStore } from '../../stores/usePrefsStore'
import { useToastStore } from '../../stores/useToastStore'
import { Badge, Button, Drawer } from '../ui'

type NavItem = (typeof navigation)[number]
const mobileItems = navigation.filter(item => item.mobile)
const moreItems = navigation.filter(item => !item.mobile)
const modeLabels: Record<string, string> = { rule: '规则', global: '全局', direct: '直连' }
const navFocus = 'focus-visible:outline-2 focus-visible:outline-accent focus-visible:-outline-offset-2'
const mobileLink = `flex min-h-11 touch-manipulation flex-col items-center justify-center gap-1 rounded-control px-1 py-2 text-xs hover:bg-surface-muted ${navFocus}`

function NavigationLink({ item, mobile = false, onClick }: { item: NavItem; mobile?: boolean; onClick?: () => void }) {
  const Icon = item.icon
  return <NavLink
    to={item.path}
    end={item.path === homePath}
    title={item.description}
    onClick={onClick}
    className={({ isActive }) => cn(
      mobile ? mobileLink : `flex items-center gap-3 rounded-control px-3 py-2 text-sm hover:bg-surface-muted ${navFocus}`,
      isActive ? 'bg-accent-soft font-semibold text-accent' : 'text-text-muted hover:text-text',
    )}
  >
    <Icon size={mobile ? 19 : 17} aria-hidden />
    {mobile ? item.shortLabel : item.title}
  </NavLink>
}

function StatusDot({ tone }: { tone: 'online' | 'waiting' | 'offline' }) {
  return <span aria-hidden className={cn('size-2 shrink-0 rounded-full', {
    online: 'bg-success',
    waiting: 'bg-warning',
    offline: 'bg-text-muted/60',
  }[tone])} />
}

function LiveStatus() {
  const wsConnected = useLiveStore(state => state.connected)
  const coreConnected = useLiveStore(state => state.status?.connected)
  const coreLabel = coreConnected === undefined ? '内核待确认'
    : !wsConnected ? (coreConnected ? '内核上次在线' : '内核上次离线')
    : coreConnected ? '内核在线' : '内核离线'

  return <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
    <span className={cn('inline-flex items-center gap-1.5', wsConnected ? 'text-success' : 'text-warning')}
      title={wsConnected ? '正在接收实时数据' : '实时数据暂停更新，系统将自动重连'}>
      <StatusDot tone={wsConnected ? 'online' : 'waiting'} />
      {wsConnected ? '通道在线' : '通道重连中'}
    </span>
    <span className={cn('inline-flex items-center gap-1.5', wsConnected && coreConnected ? 'text-success' : 'text-text-muted')}>
      <StatusDot tone={!wsConnected || coreConnected === undefined ? 'waiting' : coreConnected ? 'online' : 'offline'} />
      {coreLabel}
    </span>
  </div>
}

function SidebarStatusCard() {
  const version = useLiveStore(state => state.status?.version)
  return <div className="space-y-2 border-t border-border-soft px-1 pt-3">
    <LiveStatus />
    <div className="text-xs text-text-muted">{version || '版本未知'}</div>
  </div>
}

function HeaderLiveMetrics() {
  const upload = useLiveStore(state => state.traffic.up)
  const download = useLiveStore(state => state.traffic.down)
  const connectionCount = useLiveStore(state => state.connections.length)
  return <div className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-xs whitespace-nowrap text-text-muted sm:gap-x-5">
    <span className="inline-flex items-center gap-1"><span className="sr-only">上传 </span><ArrowUp size={13} className="text-[var(--chart-upload)]" aria-hidden />{formatSpeed(upload)}</span>
    <span className="inline-flex items-center gap-1"><span className="sr-only">下载 </span><ArrowDown size={13} className="text-[var(--chart-download)]" aria-hidden />{formatSpeed(download)}</span>
    <span className="hidden items-center gap-1 border-l border-border-soft pl-4 md:inline-flex"><Link2 size={13} aria-hidden />连接 {connectionCount}</span>
  </div>
}

function HeaderMode() {
  const [mode, setMode] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const load = () => void api.configs(controller.signal).then(config => {
      if (!controller.signal.aborted) setMode(config.mode.toLowerCase())
    }).catch(() => {})
    load()
    const interval = setInterval(load, 30000)
    window.addEventListener('deck-mode', load)
    return () => {
      controller.abort()
      clearInterval(interval)
      window.removeEventListener('deck-mode', load)
    }
  }, [])

  return <Badge>{modeLabels[mode] ?? '模式未知'}</Badge>
}

function SessionActions({ mobile = false }: { mobile?: boolean }) {
  const dark = usePrefsStore(state => state.dark)
  const savePrefs = usePrefsStore(state => state.savePrefs)
  const logout = useAuthStore(state => state.logout)
  return <div className="flex gap-2">
    <Button size={mobile ? 'md' : 'icon'} aria-label="切换主题" onClick={() => {
      void savePrefs({ theme: dark ? 'light' : 'dark' }).catch(() => useToastStore.getState().error('切换主题失败'))
    }}>
      {dark ? <Sun size={15} aria-hidden /> : <Moon size={15} aria-hidden />}
      {mobile && '切换主题'}
    </Button>
    <Button onClick={() => void logout()}><LogOut size={15} aria-hidden />退出登录</Button>
  </div>
}

export default function AppShell() {
  const [more, setMore] = useState(false)
  const { pathname } = useLocation()
  const currentPath = pathname.toLowerCase().replace(/\/+$/, '') || homePath
  const page = navigation.find(item => item.path === currentPath)
  const title = page?.title ?? '控制台'
  const connect = useLiveStore(state => state.connect)
  const disconnect = useLiveStore(state => state.disconnect)
  const loadPrefs = usePrefsStore(state => state.loadPrefs)
  const coreConnected = useLiveStore(state => state.status?.connected)
  const wsConnected = useLiveStore(state => state.connected)

  useEffect(() => {
    document.title = `${title} · Mihomo Deck`
  }, [title])

  useEffect(() => {
    connect()
    void loadPrefs().catch(() => {})
    return disconnect
  }, [connect, disconnect, loadPrefs])

  return <div className="min-h-screen bg-canvas text-text">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-surface focus:px-4 focus:py-2 focus:text-accent focus:outline-2">
      跳转到主内容
    </a>
    <aside className="fixed inset-y-0 left-0 hidden w-[220px] flex-col overflow-y-auto border-r border-border-soft bg-surface p-4 md:flex">
      <div className="mb-7 flex items-center gap-2.5 px-1 pt-1 text-sm font-bold tracking-wide" translate="no">
        <span className="grid size-8 shrink-0 place-items-center rounded-control bg-accent text-accent-contrast" aria-hidden>M</span> MIHOMO DECK
      </div>
      <nav aria-label="主导航" className="space-y-1">
        {navigation.map(item => <NavigationLink key={item.path} item={item} />)}
      </nav>
      <div className="mt-auto space-y-3">
        <SidebarStatusCard />
        <SessionActions />
      </div>
    </aside>
    <div className="md:pl-[220px]">
      <header className="sticky top-0 z-20 border-b border-border-soft bg-canvas/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="workspace-content">
          <div className="flex min-h-13 items-center justify-between gap-2 py-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-sm font-medium text-text md:text-text-muted">{title}</span>
              <HeaderMode />
            </div>
            <HeaderLiveMetrics />
          </div>
          <div className="pb-2 md:hidden"><LiveStatus /></div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="workspace-content min-w-0 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:py-7">
        {wsConnected && coreConnected === false && <div role="alert" className="mb-4 rounded-container border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
          内核离线，以下数据可能不是最新。可检查 Mihomo 进程或上游地址后刷新。
        </div>}
        <Outlet />
      </main>
    </div>
    <nav aria-label="移动端导航" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 gap-1 border-t border-border-soft bg-surface px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden">
      {mobileItems.map(item => <NavigationLink key={item.path} item={item} mobile />)}
      <button type="button" aria-expanded={more} aria-haspopup="dialog" onClick={() => setMore(true)}
        className={cn(mobileLink, 'cursor-pointer', page?.mobile === false ? 'bg-accent-soft font-semibold text-accent' : 'text-text-muted')}>
        <MoreHorizontal size={19} aria-hidden />更多
      </button>
    </nav>
    <Drawer open={more} onClose={() => setMore(false)} title="更多">
      <nav aria-label="更多页面" className="space-y-1">
        {moreItems.map(item => <NavigationLink key={item.path} item={item} onClick={() => setMore(false)} />)}
      </nav>
      <div className="mt-4"><SessionActions mobile /></div>
    </Drawer>
  </div>
}
