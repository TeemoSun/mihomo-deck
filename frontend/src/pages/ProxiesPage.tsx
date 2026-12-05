import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Gauge, MoreHorizontal, SearchX, Star } from 'lucide-react'
import { api } from '../api/client'
import type { DelayRecord, ProxyItem } from '../types/api'
import { usePrefsStore } from '../stores/usePrefsStore'
import { useLiveStore } from '../stores/useLiveStore'
import { useToastStore } from '../stores/useToastStore'
import { delayTone, formatAge, groupTypeHints, groupTypeLabels, isInfoPseudoNode } from '../lib/format'
import { Badge, Button, Card, EmptyState, Modal, PageHeader, SearchInput, Skeleton, Switch } from '../components/ui'
import { useHistoryDialog } from '../hooks/useHistoryDialog'
import ModeSwitcher from '../components/ModeSwitcher'

const TrendChart = lazy(() => import('../components/charts/TrendChart'))
const groupTypes = ['Selector', 'URLTest', 'Fallback', 'LoadBalance']
const nodeGrid = 'grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,17rem),1fr))] gap-1'

/*
 * Node row interactions stay on a 44px touch grid (critique F1/F16): the row
 * body switches the selected node, the star pins it, and the delay value opens
 * history. Anything rarer lives in the row menu.
 */
function NodeActionsMenu({ name, onTest, onHide }: { name: string; onTest: () => void; onHide?: () => void }) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const press = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('keydown', key)
    }
  }, [open])

  // Menu items move focus with ArrowUp/ArrowDown and wrap (menu pattern); the
  // trigger regains focus when the menu closes.
  function focusItem(offset: number) {
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
    if (!items?.length) return
    const current = [...items].findIndex(item => item === document.activeElement)
    items[(current + offset + items.length) % items.length]?.focus()
  }

  return <div className="relative shrink-0" ref={menuRef}>
    <Button ref={triggerRef} variant="ghost" size="icon" aria-label={`${name} 更多操作`} aria-expanded={open} aria-haspopup="menu"
      onKeyDown={event => { if (event.key === 'ArrowDown' && open) { event.preventDefault(); focusItem(0) } }}
      onClick={() => setOpen(value => !value)}>
      <MoreHorizontal size={16} aria-hidden />
    </Button>
    {open && <div role="menu" aria-label={`${name} 操作`} className="absolute top-full right-0 z-20 mt-1 min-w-36 rounded-container border border-border-soft bg-surface py-1 shadow-elev-1"
      onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); focusItem(1) }
        if (event.key === 'ArrowUp') { event.preventDefault(); focusItem(-1) }
        if (event.key === 'Escape') {
          event.stopPropagation()
          setOpen(false)
          triggerRef.current?.focus()
        }
      }}>
      <button role="menuitem" type="button" className="min-h-11 w-full cursor-pointer touch-manipulation px-4 text-left text-sm hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none" onClick={() => { setOpen(false); onTest(); triggerRef.current?.focus() }}>测速此节点</button>
      {onHide && <button role="menuitem" type="button" className="min-h-11 w-full cursor-pointer touch-manipulation px-4 text-left text-sm text-danger hover:bg-danger/10 focus-visible:bg-danger/10 focus-visible:outline-none" onClick={() => { setOpen(false); onHide(); triggerRef.current?.focus() }}>隐藏此策略组</button>}
    </div>}
  </div>
}

function GroupSkeleton() {
  return <Card className="overflow-hidden">
    <div className="flex items-center gap-2 px-4 py-3">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-5 w-14" />
      <Skeleton className="h-4 w-16" />
    </div>
    <div className="border-t border-border-soft p-2">
      <div className={nodeGrid}>
        {[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="flex min-h-16 items-center gap-3 rounded-control bg-inset px-3 py-2">
          <div className="min-w-0 flex-1 space-y-1.5"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-1/2" /></div>
          <Skeleton className="h-4 w-12" />
        </div>)}
      </div>
    </div>
  </Card>
}

export default function ProxiesPage() {
  const [proxies, setProxies] = useState<Record<string, ProxyItem> | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [mode, setMode] = useState('rule')
  const [search, setSearch] = useState('')
  const [onlyPinned, setOnlyPinned] = useState(false)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [switchingKey, setSwitchingKey] = useState<string | null>(null)
  const { history, openHistory, retry, closeHistory } = useHistoryDialog<DelayRecord>()
  const prefs = usePrefsStore(state => state.prefs)
  const savePrefs = usePrefsStore(state => state.savePrefs)
  const toastSuccess = useToastStore(state => state.success)
  const toastError = useToastStore(state => state.error)
  const groupTest = useLiveStore(state => state.groupTest)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const sessionWasActive = useRef(false)
  const pinned = prefs?.pinnedProxies ?? []
  const pinnedSet = useMemo(() => new Set(pinned), [pinned])
  const infoNodeRegex = useMemo(() => {
    try { return new RegExp(prefs?.infoNodePattern || '(?!)', 'i') } catch { return null }
  }, [prefs?.infoNodePattern])
  const isInfoNode = (name: string) => infoNodeRegex ? infoNodeRegex.test(name) : isInfoPseudoNode(name, '')

  function load(onError?: (message: string) => void) {
    void Promise.all([api.proxies(), api.proxyProviders().catch(() => null)]).then(([proxiesResult, providersResult]) => {
      const nodes = new Map<string, ProxyItem>()
      for (const provider of Object.values(providersResult?.providers || {})) {
        if (provider.vehicleType === 'Compatible') continue
        for (const node of provider.proxies ?? []) nodes.set(node.name, { ...node, 'provider-name': node['provider-name'] || provider.name })
      }
      setProxies({ ...Object.fromEntries(nodes), ...proxiesResult.proxies })
      setLoadError(null)
    }).catch((reason: unknown) => {
      // Surface the server's own detail when present (critique F10).
      const message = reason instanceof Error && reason.message ? reason.message : '加载节点失败'
      if (onError) onError(message)
      else setLoadError(message)
    })
    void api.configs().then(result => setMode(result.mode)).catch(() => {})
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [])
  // Keep the page's mode switch in sync when the mode changes elsewhere
  // (AppShell poll or another tab fires the same event).
  useEffect(() => {
    const sync = (event: Event) => {
      const next = (event as CustomEvent<string>).detail
      if (typeof next === 'string' && next) setMode(next.toLowerCase())
    }
    window.addEventListener('deck-mode', sync)
    return () => window.removeEventListener('deck-mode', sync)
  }, [])

  // Keyboard shortcuts (critique F24): "/" focuses search, "t" runs the group
  // test, Escape clears an active filter. Ignored while typing in a field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'Escape') {
        if (search || onlyPinned) {
          setSearch('')
          setOnlyPinned(false)
        }
        return
      }
      if (typing) return
      if (event.key === '/') {
        event.preventDefault()
        searchRef.current?.focus()
      } else if (event.key === 't' || event.key === 'T') {
        event.preventDefault()
        if (!(groupTest?.active)) startTest(groups.map(group => group.name), '全部')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function save(patch: Parameters<typeof savePrefs>[0]) {
    void savePrefs(patch).catch((reason: unknown) => toastError(reason instanceof Error && reason.message ? reason.message : '保存偏好失败'))
  }
  function togglePin(name: string) {
    save({ pinnedProxies: pinnedSet.has(name) ? pinned.filter(item => item !== name) : [...pinned, name] })
  }

  /*
   * Switch with an undo trail (critique F4): the toast names group, target and
   * the previous node, and offers one-tap restore for 12 seconds.
   */
  /*
   * In auto groups (URLTest/Fallback) selecting a node pins it for the kernel's
   * automatic selection — say so explicitly instead of implying a plain switch
   * (critique F42).
   */
  function switchNode(key: string, groupName: string, nodeName: string, previous: string | undefined, autoGroup = false) {
    setSwitchingKey(key)
    void api.selectProxy(groupName, nodeName).then(() => {
      const verb = autoGroup ? '已固定' : '已切换'
      toastSuccess(`${verb} ${groupName} → ${nodeName}`, {
        duration: 12000,
        action: previous ? {
          label: '撤销',
          run: () => {
            void api.selectProxy(groupName, previous).then(() => {
              toastSuccess(`已恢复 ${groupName} → ${previous}`)
              load()
            }).catch(() => toastError('撤销失败，请手动重新选择'))
          },
        } : undefined,
      })
      load()
    }).catch((reason: unknown) => toastError(reason instanceof Error && reason.message ? reason.message : '切换节点失败')).finally(() => setSwitchingKey(current => current === key ? null : current))
  }

  /*
   * Group delay tests run as a server-side session (critique F12): bounded
   * concurrency, cancellable, progress pushed over the live WebSocket. The
   * completion event also arrives via `groupTest`, where we refresh delays.
   */
  function startTest(groups: string[], label: string) {
    if (!groups.length) return
    void api.startGroupTestSession(groups).catch((reason: unknown) => {
      toastError(reason instanceof Error && reason.message ? reason.message : '测速启动失败')
    })
    void label
  }
  function testGroup(name: string) {
    startTest([name], name)
  }
  function testAllGroups() {
    startTest(groups.map(group => group.name), '全部')
  }
  function cancelTest() {
    void api.cancelGroupTestSession().catch(() => {})
  }

  // Toast the session outcome once when it flips active → done, then reload.
  useEffect(() => {
    if (groupTest?.active) {
      sessionWasActive.current = true
      return
    }
    if (!sessionWasActive.current) return
    sessionWasActive.current = false
    if (groupTest?.error === '已取消') {
      toastError('测速已取消')
    } else if (groupTest?.error) {
      toastError(groupTest.error)
    } else if (groupTest) {
      toastSuccess(`全部 ${groupTest.total} 个策略组测速完成`)
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupTest?.active])
  function testNode(name: string, provider?: string) {
    const key = `test:${name}`
    setSwitchingKey(key)
    void api.testProxy(name, provider).then(() => { toastSuccess(`${name} 测速完成`); load() }).catch(() => toastError('测速失败')).finally(() => setSwitchingKey(current => current === key ? null : current))
  }
  function action(key: string, fn: () => Promise<unknown>, successMessage: string) {
    setSwitchingKey(key)
    void fn().then(() => { toastSuccess(successMessage); load() }).catch(() => toastError('操作失败')).finally(() => setSwitchingKey(current => current === key ? null : current))
  }

  const allGroups = Object.values(proxies ?? {}).filter(proxy => groupTypes.includes(proxy.type) && proxy.all)
  const hiddenGroups = prefs?.hiddenGroups ?? []
  const order = (proxies ?? {}).GLOBAL?.all || []
  const groups = allGroups.filter(group => !hiddenGroups.includes(group.name)).sort((a, b) => {
    if (a.name === 'GLOBAL') return mode.toLowerCase() === 'global' ? -1 : 1
    if (b.name === 'GLOBAL') return mode.toLowerCase() === 'global' ? 1 : -1
    return Number(b.type === 'Selector') - Number(a.type === 'Selector') || (order.indexOf(a.name) < 0 ? Infinity : order.indexOf(a.name)) - (order.indexOf(b.name) < 0 ? Infinity : order.indexOf(b.name))
  })
  const visibleOpen = groups.some(group => !collapsed.includes(group.name))
  const hiddenCount = groups.reduce((count, group) => count + (group.all || []).filter(isInfoNode).length, 0)

  /*
   * Pinned nodes surface where they matter: inside their own groups they sort
   * first (critique F24); the dedicated pinned shelf stays for cross-group use.
   */
  function sortNames(names: string[]) {
    if (prefs?.proxySort === 'name') return [...names].sort((a, b) => a.localeCompare(b))
    if (prefs?.proxySort === 'delay') return [...names].sort((a, b) => (proxies?.[a]?.history?.at(-1)?.delay || Infinity) - (proxies?.[b]?.history?.at(-1)?.delay || Infinity))
    return [...names].sort((a, b) => Number(pinnedSet.has(b)) - Number(pinnedSet.has(a)))
  }

  function renderNode(name: string, group?: ProxyItem) {
    const proxy = proxies?.[name] || { name, type: '未知' }
    const latest = proxy.history?.at(-1)
    const delay = latest?.delay || 0
    // Inline staleness cue (critique F37): quiet until the sample is old,
    // then a small "旧" marker appears so touch users see freshness too.
    const stale = Boolean(latest && Date.now() - new Date(latest.time).getTime() > 3600_000)
    const pinnedNode = pinnedSet.has(name)
    const switchKey = group ? `${group.name}:${name}` : name
    const activeSwitch = switchingKey === switchKey
    const selected = group?.now === name
    const autoType = group && group.type !== 'Selector'
    return <div key={`${group?.name || 'p'}-${name}`} className={`flex min-h-16 min-w-0 items-center gap-1 rounded-control px-2.5 py-1.5 ${selected ? 'bg-accent-soft' : 'bg-inset hover:bg-surface-muted/70'}`}>
      <button type="button" disabled={!group || activeSwitch} role={group ? 'radio' : undefined} aria-checked={group ? selected : undefined}
        title={autoType ? groupTypeHints[group.type] : name}
        className={`hit-44 min-w-0 flex-1 cursor-pointer touch-manipulation rounded-control text-left focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default ${activeSwitch ? 'opacity-60' : ''} ${selected ? 'font-semibold text-accent' : 'text-text disabled:text-text'}`} onClick={() => group && switchNode(switchKey, group.name, name, group.now, autoType)}>
        <span className="flex items-center gap-1.5 text-sm">{selected && <Check size={13} aria-hidden className="shrink-0 text-accent" />}<span className="truncate">{name}</span></span>
        <span className={`block truncate text-xs leading-5 ${selected ? 'text-accent' : 'text-text-muted'}`}>{proxy.type}{proxy.now ? ` · ${proxy.now}` : ''}</span>
      </button>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button variant="ghost" size="icon" className={pinnedNode ? 'text-accent' : 'text-text-muted'} aria-label={pinnedNode ? '取消收藏节点' : '收藏节点'} aria-pressed={pinnedNode} onClick={() => togglePin(name)}><Star size={16} fill={pinnedNode ? 'currentColor' : 'none'} aria-hidden /></Button>
        <button type="button" title={latest ? `测于 ${formatAge(latest.time)}` : '未测'} aria-label={`${name} 延迟 ${delay ? `${delay} 毫秒` : '超时或未测'}${stale ? '，结果已超过 1 小时' : ''}, 点击查看历史`} className={`hit-44 min-w-13 cursor-pointer touch-manipulation rounded-control px-1.5 py-1 text-right text-xs font-medium whitespace-nowrap tabular-nums focus-visible:outline-2 focus-visible:outline-accent ${selected ? 'bg-accent-soft text-accent' : 'hover:bg-surface-muted'}`} onClick={() => openHistory(name, signal => api.delays(name, proxy['provider-name'], signal), '加载延迟历史失败')}>
          {delay ? <span className={selected ? '' : delayTone(delay, proxy.alive)}>{delay} ms{stale && <span className="ml-0.5 align-top text-[10px] text-text-muted" aria-hidden>旧</span>}</span> : <span className={proxy.alive === false ? 'text-danger' : 'text-text-muted'}>{proxy.alive === false ? '不可用' : '未测'}</span>}
        </button>
        <NodeActionsMenu name={name} onTest={() => testNode(name, proxy['provider-name'])} />
      </div>
    </div>
  }
  return <div className="min-w-0 space-y-5">
    {/* Mobile test-progress bar (critique F43): thumb-reachable cancel while a
        group test session is running; desktop keeps the header button. */}
    {groupTest?.active && <div role="status" className="fixed inset-x-2 bottom-[calc(4.2rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 rounded-container border border-border-soft bg-surface px-4 py-2.5 shadow-elev-2 md:hidden">
      <span className="min-w-0 truncate text-sm text-text-muted" aria-live="polite">
        测速中 {(groupTest.done?.length ?? 0) + (groupTest.failed?.length ?? 0)}/{groupTest.total}{groupTest.running ? ` · ${groupTest.running}` : ''}
      </span>
      <Button size="sm" variant="danger-outline" onClick={cancelTest}>取消</Button>
    </div>}
    <PageHeader title="节点代理" description="切换策略组节点、测速与查看延迟历史">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ModeSwitcher mode={mode} onChange={setMode} />
        {groupTest?.active
          ? <Button variant="danger-outline" onClick={cancelTest}>取消测速 {(groupTest.done?.length ?? 0) + (groupTest.failed?.length ?? 0)}/{groupTest.total}</Button>
          : <Button disabled={proxies === null || !groups.length} onClick={testAllGroups}>
            <Gauge size={15} aria-hidden />全部测速
          </Button>}
        <Button variant="secondary" onClick={() => setCollapsed(visibleOpen ? groups.map(group => group.name) : [])}>
          {visibleOpen ? '折叠全部' : '展开全部'}
        </Button>
      </div>
    </PageHeader>

    <Card className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 p-3">
      <SearchInput name="proxy-search" inputRef={searchRef} placeholder="搜索节点或策略组…（按 / 聚焦）" aria-label="搜索节点或策略组" aria-keyshortcuts="/" value={search} onChange={event => setSearch(event.target.value)} className="w-full sm:w-auto sm:min-w-40 sm:flex-1" />
      <div className="flex items-center gap-x-4 gap-y-2">
        <Switch label="仅看收藏" checked={onlyPinned} onChange={setOnlyPinned} />
        {prefs?.hideInfoNodes && hiddenCount > 0 && <Badge>已隐藏信息节点 {hiddenCount} 个</Badge>}
      </div>
    </Card>

    {hiddenGroups.length > 0 && <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-text-muted">已隐藏策略组：{hiddenGroups.map(name => <Button key={name} size="sm" onClick={() => save({ hiddenGroups: hiddenGroups.filter(item => item !== name) })}>{name} · 显示</Button>)}</div>}

    {proxies === null && !loadError && <>
      <GroupSkeleton />
      <GroupSkeleton />
    </>}

    {loadError && <Card className="p-4">
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-danger">加载节点失败：{loadError}</span>
        <Button onClick={() => load()}>重试</Button>
      </div>
    </Card>}

    {proxies !== null && !loadError && pinned.length > 0 && (() => {
      const shelfNames = pinned.filter(name => name.toLowerCase().includes(search.toLowerCase()))
      if (!shelfNames.length && search) return null
      return <Card className="min-w-0 p-3 sm:p-4"><h2 className="mb-3 font-semibold">收藏节点</h2>
        {shelfNames.length ? <div className={nodeGrid}>{shelfNames.map(name => {
          const matches = allGroups.filter(group => group.type === 'Selector' && group.all?.includes(name))
          const autoOnly = matches.length === 0 && allGroups.some(group => group.all?.includes(name))
          return <div key={name} className="min-w-0">{renderNode(name, matches.length === 1 ? matches[0] : undefined)}
            {autoOnly && <p className="mt-1 text-xs text-text-muted">该节点仅在自动选择的组中，由内核自动切换，无法手动指定。</p>}
            {matches.length > 1 && <div className="mt-1 flex min-w-0 flex-wrap gap-1">{matches.map(group => <Button key={group.name} size="sm" className={group.now === name ? 'border-accent bg-accent-soft text-accent' : ''} loading={switchingKey === `${group.name}:${name}`} onClick={() => switchNode(`${group.name}:${name}`, group.name, name, group.now)}>{group.name}{group.now === name ? ' · 当前' : ''}</Button>)}</div>}
          </div>
        })}</div> : <EmptyState>没有匹配的收藏节点</EmptyState>}
      </Card>
    })()}

    {proxies !== null && !loadError && groups.map(group => {
      const names = sortNames((group.all || []).filter(name => (!prefs?.hideInfoNodes || !isInfoNode(name)) && (!onlyPinned || pinnedSet.has(name)) && (group.name.toLowerCase().includes(search.toLowerCase()) || name.toLowerCase().includes(search.toLowerCase()))))
      const open = !collapsed.includes(group.name)
      const panelId = `proxy-group-${encodeURIComponent(group.name)}`
      return <Card key={group.name} className="min-w-0">
        <div className="flex min-w-0 flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2"><h2 className="min-w-0"><button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setCollapsed(current => open ? [...current, group.name] : current.filter(name => name !== group.name))} className="hit-44 flex max-w-full cursor-pointer items-center gap-2 rounded-control text-left focus-visible:outline-2 focus-visible:outline-accent"><span className="shrink-0 text-text-muted">{open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}</span><span className="truncate font-semibold" title={group.name}>{group.name}</span></button></h2>
            <Badge className="shrink-0" title={groupTypeHints[group.type]}>{groupTypeLabels[group.type] ?? group.type}</Badge>
            <span className="text-xs whitespace-nowrap text-text-muted">{search || onlyPinned ? `${names.length}/${(group.all || []).length}` : `${names.length} 个节点`}</span></div>
          <div className="flex min-w-0 items-center gap-1 sm:justify-end"><span className="mr-auto min-w-0 truncate text-xs text-text-muted sm:mr-2" title={group.now || '—'}>当前：{group.now || '—'}</span><Button variant="ghost" size="sm" disabled={groupTest?.active} loading={groupTest?.active && groupTest.running === group.name} onClick={() => testGroup(group.name)}>测速</Button>{group.fixed && <Button variant="ghost" size="sm" loading={switchingKey === `unfix:${group.name}`} onClick={() => action(`unfix:${group.name}`, () => api.unfixProxy(group.name), `已取消固定 ${group.name}`)}>取消固定</Button>}<NodeActionsMenu name={group.name} onTest={() => testGroup(group.name)} onHide={() => save({ hiddenGroups: [...hiddenGroups, group.name] })} /></div>
        </div>
        <div id={panelId} hidden={!open}>{open && <div className="border-t border-border-soft p-2 sm:p-3">{names.length ? <div role="radiogroup" aria-label={`${group.name} 节点选择`} className={nodeGrid}>{names.map(name => renderNode(name, group))}</div> : <EmptyState action={search || onlyPinned ? <Button size="sm" onClick={() => { setSearch(''); setOnlyPinned(false) }}>清除筛选</Button> : undefined}><SearchX size={20} aria-hidden className="mb-1" />没有匹配的节点</EmptyState>}</div>}</div>
      </Card>
    })}
    {proxies !== null && !loadError && !groups.length && <EmptyState>暂无可见策略组</EmptyState>}

    <Modal open={history !== null} onClose={closeHistory} title={`${history?.name ?? ''} 延迟历史`}>
      <Suspense fallback={<div className="h-52"><Skeleton className="h-full w-full" /></div>}><TrendChart items={history?.items ?? []} xKey="testedAt" formatX={value => new Date(Number(value) * 1000).toLocaleString('zh-CN')} series={[{ key: 'delayMs', name: '延迟', color: 'var(--accent)', kind: 'area' }]} formatY={value => `${value} ms`} loading={history?.loading} error={history?.error} onRetry={retry} height={208} ariaLabel={`${history?.name ?? ''} 的延迟趋势图，共 ${history?.items.length ?? 0} 条记录，下方列表为逐条数值`} /></Suspense>
      {!!history?.items.length && <div className="mt-3 max-h-48 space-y-1 overflow-auto text-xs">
        <div className="sticky top-0 flex justify-between border-b border-border bg-surface py-1.5 text-text-muted"><span>最近 {Math.min(10, history.items.length)} 条 · 共 {history.items.length} 条</span><span>时间 · 结果</span></div>
        {[...history.items].sort((a, b) => b.testedAt - a.testedAt).slice(0, 10).map(record => <div key={record.id} className="flex justify-between border-b border-border-soft py-1.5"><span className="text-text-muted">{formatAge(new Date(record.testedAt * 1000).toISOString())}</span><span className={record.ok ? 'text-text' : 'text-danger'}>{record.ok ? `${record.delayMs} ms` : '超时/失败'}</span></div>)}
      </div>}
    </Modal>
  </div>
}
