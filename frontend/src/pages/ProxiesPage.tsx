import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Gauge, Star } from 'lucide-react'
import { api } from '../api/client'
import type { DelayRecord, ProxyItem } from '../types/api'
import { usePrefsStore } from '../stores/usePrefsStore'
import { useToastStore } from '../stores/useToastStore'
import { delayTone, isInfoPseudoNode, formatUnixTime } from '../lib/format'
import { Badge, Button, Card, EmptyState, Modal, PageHeader, SearchInput, Select, Skeleton, Switch } from '../components/ui'
import { useHistoryDialog } from '../hooks/useHistoryDialog'
import ModeSwitcher from '../components/ModeSwitcher'

const TrendChart = lazy(() => import('../components/charts/TrendChart'))
const groupTypes = ['Selector', 'URLTest', 'Fallback', 'LoadBalance']
const nodeGrid = 'grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-1.5 2xl:grid-cols-4'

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

  function testAllGroups() {
    setTestingGroup('__all__')
    void Promise.all(groups.map(group => api.testGroup(group.name)))
      .then(() => { toastSuccess('全部测速完成'); load() })
      .catch(() => toastError('部分策略组测速失败'))
      .finally(() => setTestingGroup(current => current === '__all__' ? null : current))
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
    const selected = group?.now === name
    return <div key={`${group?.name || 'p'}-${name}`} className={`flex min-h-14 min-w-0 items-center gap-1 rounded-lg px-2.5 py-1.5 ${selected ? 'bg-accent-soft ring-1 ring-accent/35 ring-inset' : 'bg-inset hover:bg-surface-muted/70'}`}>
      <button type="button" disabled={!group || activeSwitch} aria-pressed={group ? selected : undefined} className="min-w-0 flex-1 cursor-pointer rounded-sm text-left hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:text-text" title={name} onClick={() => group && switchNode(switchKey, group.name, name)}>
        <span className="flex items-center gap-1.5 text-sm font-medium">{selected && <Check size={13} aria-hidden className="shrink-0 text-accent" />}<span className="truncate">{name}</span></span>
        <span className="block truncate text-xs leading-5 text-text-muted">{proxy.type}{proxy.now ? ` · ${proxy.now}` : ''}</span>
      </button>
      <div className="flex shrink-0 items-center">
        <Button variant="ghost" size="icon" aria-label={pinnedNode ? '取消收藏节点' : '收藏节点'} title={pinnedNode ? '取消收藏' : '收藏节点'} aria-pressed={pinnedNode} onClick={() => togglePin(name)} className={`size-8 min-h-8 min-w-8 ${pinnedNode ? 'text-warning' : 'text-text-muted'}`}><Star size={14} fill={pinnedNode ? 'currentColor' : 'none'} aria-hidden /></Button>
        <button type="button" title="查看延迟历史" aria-label={`${name} 延迟历史`} className={`min-h-8 min-w-13 cursor-pointer rounded-md px-1 text-right text-xs font-medium whitespace-nowrap tabular-nums hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent ${delayTone(delay, proxy.alive)}`} onClick={() => openHistory(name, signal => api.delays(name, proxy['provider-name'], signal), '加载延迟历史失败')}>{delay ? `${delay} ms` : '—'}</button>
        <Button variant="ghost" size="icon" className="ml-0.5 size-8 min-h-8 min-w-8 text-text-muted" title="测速" aria-label={`测速 ${name}`} loading={switchingKey === `test:${name}`} onClick={() => action(`test:${name}`, () => api.testProxy(name, proxy['provider-name']), '测速完成')}>{switchingKey !== `test:${name}` && <Gauge size={15} aria-hidden />}</Button>
      </div>
    </div>
  }

  return <div className="min-w-0 space-y-5">
    <PageHeader title="节点代理" description="切换策略组节点、测速与查看延迟历史">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ModeSwitcher mode={mode} onChange={setMode} />
        <Button loading={testingGroup === '__all__'} onClick={testAllGroups}>
          {testingGroup !== '__all__' && <Gauge size={15} aria-hidden />}全部测速
        </Button>
        <Button onClick={() => setCollapsed(visibleOpen ? groups.map(group => group.name) : [])}>
          {visibleOpen ? '折叠全部' : '展开全部'}
        </Button>
      </div>
    </PageHeader>
    <Card className="flex min-w-0 flex-wrap items-center gap-3 p-3">
      <SearchInput name="proxy-search" placeholder="搜索节点或策略组…" aria-label="搜索节点或策略组" value={search} onChange={event => setSearch(event.target.value)} className="w-full sm:w-auto sm:min-w-40 sm:flex-1" />
      <Select aria-label="节点排序" value={prefs?.proxySort || 'default'} onChange={event => save({ proxySort: event.target.value })}><option value="default">默认排序</option><option value="delay">延迟排序</option><option value="name">名称排序</option></Select>
      <Switch label="显示信息节点" checked={!prefs?.hideInfoNodes} onChange={value => save({ hideInfoNodes: !value })} />
      {prefs?.hideInfoNodes && hiddenCount > 0 && <Badge>隐藏 {hiddenCount} 个</Badge>}
      <Switch label="仅看收藏" checked={onlyPinned} onChange={setOnlyPinned} />
    </Card>

    {hiddenGroups.length > 0 && <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-text-muted">已隐藏策略组：{hiddenGroups.map(name => <Button key={name} onClick={() => save({ hiddenGroups: hiddenGroups.filter(item => item !== name) })}>{name} · 显示</Button>)}</div>}
    {pinned.length > 0 && <Card className="min-w-0 p-3 sm:p-4"><h2 className="mb-3 font-semibold">收藏节点</h2><div className={nodeGrid}>{pinned.filter(name => name.toLowerCase().includes(search.toLowerCase())).map(name => {
      const matches = allGroups.filter(group => group.type === 'Selector' && group.all?.includes(name))
      return <div key={name} className="min-w-0">{renderNode(name, matches.length === 1 ? matches[0] : undefined)}{matches.length > 1 && <div className="mt-1 flex min-w-0 flex-wrap gap-1">{matches.map(group => <Button key={group.name} size="sm" className={group.now === name ? '!border-indigo-400 !text-accent' : ''} loading={switchingKey === `${group.name}:${name}`} onClick={() => switchNode(`${group.name}:${name}`, group.name, name)}>{group.name}{group.now === name ? ' ✓' : ''}</Button>)}</div>}</div>
    })}</div></Card>}

    {groups.map(group => {
      let names = (group.all || []).filter(name => (!prefs?.hideInfoNodes || !isInfoNode(name)) && (!onlyPinned || pinnedSet.has(name)) && (group.name.toLowerCase().includes(search.toLowerCase()) || name.toLowerCase().includes(search.toLowerCase())))
      if (prefs?.proxySort === 'name') names = [...names].sort((a, b) => a.localeCompare(b))
      if (prefs?.proxySort === 'delay') names = [...names].sort((a, b) => (proxies[a]?.history?.at(-1)?.delay || Infinity) - (proxies[b]?.history?.at(-1)?.delay || Infinity))
      const open = !collapsed.includes(group.name)
      const panelId = `proxy-group-${encodeURIComponent(group.name)}`
      return <Card key={group.name} className="min-w-0 overflow-hidden">
        <div className="flex min-w-0 flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2"><h2 className="min-w-0"><button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setCollapsed(current => open ? [...current, group.name] : current.filter(name => name !== group.name))} className="flex min-h-9 max-w-full cursor-pointer items-center gap-2 rounded-md text-left hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"><span className="shrink-0 text-text-muted">{open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}</span><span className="truncate font-semibold" title={group.name}>{group.name}</span></button></h2><Badge className="shrink-0">{group.type}</Badge><span className="text-xs whitespace-nowrap text-text-muted">{names.length} 个节点</span></div>
          <div className="flex min-w-0 items-center gap-1 sm:justify-end"><span className="mr-auto min-w-0 truncate text-xs text-text-muted sm:mr-2" title={group.now || '—'}>当前：{group.now || '—'}</span><Button variant="ghost" size="sm" loading={testingGroup === group.name || testingGroup === '__all__'} onClick={() => testGroup(group.name)}>测速</Button>{group.fixed && <Button variant="ghost" size="sm" loading={switchingKey === `unfix:${group.name}`} onClick={() => action(`unfix:${group.name}`, () => api.unfixProxy(group.name), '已取消固定')}>取消固定</Button>}<Button variant="ghost" size="sm" className="text-text-muted" onClick={() => save({ hiddenGroups: [...hiddenGroups, group.name] })}>隐藏</Button></div>
        </div>
        <div id={panelId} hidden={!open}>{open && <div className="border-t border-border-soft p-2 sm:p-3">{names.length ? <div className={nodeGrid}>{names.map(name => renderNode(name, group))}</div> : <EmptyState>没有匹配的节点</EmptyState>}</div>}</div>
      </Card>
    })}
    {!groups.length && <EmptyState>暂无可见策略组</EmptyState>}

    <Modal open={history !== null} onClose={closeHistory} title={`${history?.name ?? ''} 延迟历史`}>
      <Suspense fallback={<div className="h-52"><Skeleton className="h-full w-full" /></div>}><TrendChart items={history?.items ?? []} xKey="testedAt" formatX={value => formatUnixTime(Number(value))} series={[{ key: 'delayMs', name: '延迟', color: '#6366f1', kind: 'area' }]} formatY={value => `${value} ms`} loading={history?.loading} error={history?.error} onRetry={retry} height={208} /></Suspense>
      {!!history?.items.length && <div className="mt-3 max-h-48 space-y-1 overflow-auto text-xs">{history.items.slice(0, 10).map(record => <div key={record.id} className="flex justify-between border-b border-border py-1.5"><span className="text-text-muted">{formatUnixTime(record.testedAt)}</span><span className={record.ok ? 'text-success' : 'text-danger'}>{record.ok ? `${record.delayMs} ms` : '超时/失败'}</span></div>)}</div>}
    </Modal>
  </div>
}
