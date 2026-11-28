import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Star } from 'lucide-react'
import { api } from '../api/client'
import type { DelayRecord, ProxyItem } from '../types/api'
import { usePrefsStore } from '../stores/usePrefsStore'
import { useToastStore } from '../stores/useToastStore'
import { delayTone, isInfoPseudoNode, formatUnixTime } from '../lib/format'
import { Badge, Button, Card, EmptyState, Input, Modal, Select, Skeleton, Switch } from '../components/ui'
import { useHistoryDialog } from '../hooks/useHistoryDialog'
import ModeSwitcher from '../components/ModeSwitcher'

const TrendChart = lazy(() => import('../components/charts/TrendChart'))
const groupTypes = ['Selector', 'URLTest', 'Fallback', 'LoadBalance']

export default function ProxiesPage() {
  const [proxies, setProxies] = useState<Record<string, ProxyItem>>({})
  const [mode, setMode] = useState('rule')
  const [search, setSearch] = useState('')
  const [onlyPinned, setOnlyPinned] = useState(false)
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [testingGroup, setTestingGroup] = useState<string | null>(null)
  const [switchingKey, setSwitchingKey] = useState<string | null>(null)
  const { history, openHistory, retry, closeHistory } = useHistoryDialog<DelayRecord>()
  const prefs = usePrefsStore(state => state.prefs)
  const savePrefs = usePrefsStore(state => state.savePrefs)
  const toastSuccess = useToastStore(state => state.success)
  const toastError = useToastStore(state => state.error)
  const pinned = prefs?.pinnedProxies ?? []
  const pinnedSet = useMemo(() => new Set(pinned), [pinned])
  const infoNodeRegex = useMemo(() => {
    try { return new RegExp(prefs?.infoNodePattern || '(?!)', 'i') } catch { return null }
  }, [prefs?.infoNodePattern])
  const isInfoNode = (name: string) => infoNodeRegex ? infoNodeRegex.test(name) : isInfoPseudoNode(name, '')

  function load() {
    void Promise.all([api.proxies(), api.proxyProviders().catch(() => null)]).then(([proxiesResult, providersResult]) => {
      const nodes = new Map<string, ProxyItem>()
      for (const provider of Object.values(providersResult?.providers || {})) {
        if (provider.vehicleType === 'Compatible') continue
        for (const node of provider.proxies ?? []) nodes.set(node.name, { ...node, 'provider-name': node['provider-name'] || provider.name })
      }
      setProxies({ ...Object.fromEntries(nodes), ...proxiesResult.proxies })
    }).catch(() => toastError('加载节点失败'))
    void api.configs().then(result => setMode(result.mode)).catch(() => {})
  }
  useEffect(() => { load() }, [])

  function save(patch: Parameters<typeof savePrefs>[0]) {
    void savePrefs(patch).catch(() => toastError('保存偏好失败'))
  }
  function togglePin(name: string) {
    save({ pinnedProxies: pinnedSet.has(name) ? pinned.filter(item => item !== name) : [...pinned, name] })
  }
  function testGroup(name: string) {
    setTestingGroup(name)
    void api.testGroup(name).then(() => { toastSuccess('测速完成'); load() }).catch(() => toastError('测速失败')).finally(() => setTestingGroup(current => current === name ? null : current))
  }
  function switchNode(key: string, groupName: string, nodeName: string) {
    setSwitchingKey(key)
    void api.selectProxy(groupName, nodeName).then(() => { toastSuccess('节点切换完成'); load() }).catch(() => toastError('切换节点失败')).finally(() => setSwitchingKey(current => current === key ? null : current))
  }
  function action(key: string, fn: () => Promise<unknown>, successMessage = '操作完成') {
    setSwitchingKey(key)
    void fn().then(() => { toastSuccess(successMessage); load() }).catch(() => toastError('操作失败')).finally(() => setSwitchingKey(current => current === key ? null : current))
  }

  const allGroups = Object.values(proxies).filter(proxy => groupTypes.includes(proxy.type) && proxy.all)
  const hiddenGroups = prefs?.hiddenGroups ?? []
  const order = proxies.GLOBAL?.all || []
  const groups = allGroups.filter(group => !hiddenGroups.includes(group.name)).sort((a, b) => {
    if (a.name === 'GLOBAL') return mode.toLowerCase() === 'global' ? -1 : 1
    if (b.name === 'GLOBAL') return mode.toLowerCase() === 'global' ? 1 : -1
    return Number(b.type === 'Selector') - Number(a.type === 'Selector') || (order.indexOf(a.name) < 0 ? Infinity : order.indexOf(a.name)) - (order.indexOf(b.name) < 0 ? Infinity : order.indexOf(b.name))
  })
  const visibleOpen = groups.some(group => !collapsed.includes(group.name))
  const hiddenCount = groups.reduce((count, group) => count + (group.all || []).filter(isInfoNode).length, 0)

  function renderNode(name: string, group?: ProxyItem) {
    const proxy = proxies[name] || { name, type: '未知' }
    const delay = proxy.history?.at(-1)?.delay || 0
    const pinnedNode = pinnedSet.has(name)
    const switchKey = group ? `${group.name}:${name}` : name
    const activeSwitch = switchingKey === switchKey
    return <div key={`${group?.name || 'p'}-${name}`} className={`flex h-[4.5rem] min-w-0 items-center gap-2 rounded-md border p-2.5 ${group?.now === name ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/40' : 'border-border bg-surface'}`}>
      <button type="button" disabled={!group || activeSwitch} className="min-w-0 flex-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-default" title={name} onClick={() => group && switchNode(switchKey, group.name, name)}>
        <span className="block truncate text-sm font-medium">{name}</span>
        <span className="block truncate text-xs text-text-muted">{proxy.type}{proxy.now ? ` · ${proxy.now}` : ''}</span>
      </button>
      <div className="flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="icon" aria-label={pinnedNode ? '取消收藏节点' : '收藏节点'} aria-pressed={pinnedNode} onClick={() => togglePin(name)} className={pinnedNode ? 'text-amber-500' : 'text-text-muted'}><Star size={15} fill={pinnedNode ? 'currentColor' : 'none'} aria-hidden /></Button>
        <button type="button" title="查看延迟历史" aria-label={`${name} 延迟历史`} className={`min-h-9 rounded-md px-2.5 text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${delayTone(delay, proxy.alive)}`} onClick={() => openHistory(name, signal => api.delays(name, proxy['provider-name'], signal), '加载延迟历史失败')}>{delay ? `${delay} ms` : '—'}</button>
        <Button size="sm" loading={switchingKey === `test:${name}`} onClick={() => action(`test:${name}`, () => api.testProxy(name, proxy['provider-name']), '测速完成')}>测速</Button>
      </div>
    </div>
  }

  return <div className="min-w-0 space-y-5">
    <header className="flex min-w-0 flex-wrap items-end justify-between gap-3"><div><h1 className="text-xl font-semibold tracking-tight">代理策略</h1><p className="mt-1 text-sm text-text-muted">管理策略组、节点与测速</p></div><div className="flex min-w-0 flex-wrap items-center justify-end gap-2"><ModeSwitcher mode={mode} onChange={setMode} /><Button variant="secondary" loading={testingGroup === '__all__'} onClick={() => {
      setTestingGroup('__all__')
      void Promise.all(groups.map(group => api.testGroup(group.name))).then(() => { toastSuccess('全部测速完成'); load() }).catch(() => toastError('部分策略组测速失败')).finally(() => setTestingGroup(current => current === '__all__' ? null : current))
    }}>全部测速</Button><Button variant="secondary" onClick={() => setCollapsed(visibleOpen ? groups.map(group => group.name) : [])}>{visibleOpen ? '折叠全部' : '展开全部'}</Button><Switch label="显示信息节点" checked={!prefs?.hideInfoNodes} onChange={value => save({ hideInfoNodes: !value })} /></div></header>
    <Card className="flex min-w-0 flex-wrap items-center gap-3 p-3">
      <Input placeholder="搜索节点或策略组…" aria-label="搜索节点或策略组" value={search} onChange={event => setSearch(event.target.value)} className="w-full sm:w-auto sm:min-w-48 sm:flex-1" />
      <Select aria-label="节点排序" value={prefs?.proxySort || 'default'} onChange={event => save({ proxySort: event.target.value })}><option value="default">默认排序</option><option value="delay">延迟排序</option><option value="name">名称排序</option></Select>
      <Badge>隐藏 {prefs?.hideInfoNodes ? hiddenCount : 0}</Badge>
      <Switch label="仅看收藏" checked={onlyPinned} onChange={setOnlyPinned} />
    </Card>

    {hiddenGroups.length > 0 && <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-text-muted">已隐藏策略组：{hiddenGroups.map(name => <Button key={name} onClick={() => save({ hiddenGroups: hiddenGroups.filter(item => item !== name) })}>{name} · 显示</Button>)}</div>}
    {pinned.length > 0 && <Card className="min-w-0 p-4"><h2 className="mb-3 font-semibold">收藏节点</h2><div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{pinned.filter(name => name.toLowerCase().includes(search.toLowerCase())).map(name => {
      const matches = allGroups.filter(group => group.type === 'Selector' && group.all?.includes(name))
      return <div key={name} className="min-w-0">{renderNode(name, matches.length === 1 ? matches[0] : undefined)}{matches.length > 1 && <div className="mt-1 flex min-w-0 flex-wrap gap-1">{matches.map(group => <Button key={group.name} size="sm" className={group.now === name ? '!border-indigo-400 !text-accent' : ''} loading={switchingKey === `${group.name}:${name}`} onClick={() => switchNode(`${group.name}:${name}`, group.name, name)}>{group.name}{group.now === name ? ' ✓' : ''}</Button>)}</div>}</div>
    })}</div></Card>}

    {groups.map(group => {
      let names = (group.all || []).filter(name => (!prefs?.hideInfoNodes || !isInfoNode(name)) && (!onlyPinned || pinnedSet.has(name)) && (group.name.toLowerCase().includes(search.toLowerCase()) || name.toLowerCase().includes(search.toLowerCase())))
      if (prefs?.proxySort === 'name') names = [...names].sort((a, b) => a.localeCompare(b))
      if (prefs?.proxySort === 'delay') names = [...names].sort((a, b) => (proxies[a]?.history?.at(-1)?.delay || Infinity) - (proxies[b]?.history?.at(-1)?.delay || Infinity))
      const open = !collapsed.includes(group.name)
      const panelId = `proxy-group-${encodeURIComponent(group.name)}`
      return <Card key={group.name} className="min-w-0 p-4">
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2"><button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setCollapsed(current => open ? [...current, group.name] : current.filter(name => name !== group.name))} className="flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"><span className="shrink-0">{open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}</span><span className="min-w-0 truncate font-semibold" title={group.name}>{group.name}</span></button><Badge className="shrink-0">{group.type}</Badge></div>
          <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-end"><span className="min-w-0 truncate text-xs text-text-muted" title={group.now || '—'}>当前：{group.now || '—'}</span><Button size="sm" loading={testingGroup === group.name || testingGroup === '__all__'} onClick={() => testGroup(group.name)}>测速</Button>{group.fixed && <Button size="sm" loading={switchingKey === `unfix:${group.name}`} onClick={() => action(`unfix:${group.name}`, () => api.unfixProxy(group.name), '已取消固定')}>取消固定</Button>}<Button size="sm" onClick={() => save({ hiddenGroups: [...hiddenGroups, group.name] })}>隐藏</Button></div>
        </div>
        {open && <div id={panelId} className="mt-4">{names.length ? <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{names.map(name => renderNode(name, group))}</div> : <EmptyState>没有匹配的节点</EmptyState>}</div>}
      </Card>
    })}
    {!groups.length && <EmptyState>暂无可见策略组</EmptyState>}

    <Modal open={history !== null} onClose={closeHistory} title={`${history?.name ?? ''} 延迟历史`}>
      <Suspense fallback={<div className="h-52"><Skeleton className="h-full w-full" /></div>}><TrendChart items={history?.items ?? []} xKey="testedAt" formatX={value => formatUnixTime(Number(value))} series={[{ key: 'delayMs', name: '延迟', color: '#6366f1', kind: 'area' }]} formatY={value => `${value} ms`} loading={history?.loading} error={history?.error} onRetry={retry} height={208} /></Suspense>
      {!!history?.items.length && <div className="mt-3 max-h-48 space-y-1 overflow-auto text-xs">{history.items.slice(0, 10).map(record => <div key={record.id} className="flex justify-between border-b border-border py-1.5"><span className="text-text-muted">{formatUnixTime(record.testedAt)}</span><span className={record.ok ? 'text-success' : 'text-danger'}>{record.ok ? `${record.delayMs} ms` : '超时/失败'}</span></div>)}</div>}
    </Modal>
  </div>
}
