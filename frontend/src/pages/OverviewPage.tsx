import { lazy, memo, Suspense, useEffect, useMemo, useReducer, useState } from 'react'
import { Activity, ArrowDown, ArrowUp, Cpu, Link2, MemoryStick } from 'lucide-react'
import { api } from '../api/client'
import type { OverviewResponse, TrafficPoint, TrafficSample, ProxyItem, ProviderSnapshot } from '../types/api'
import { usePrefsStore } from '../stores/usePrefsStore'
import { useLiveStore } from '../stores/useLiveStore'
import { useToastStore } from '../stores/useToastStore'
import { formatBytes, formatSpeed, formatRelative } from '../lib/format'
import { Badge, Button, Card, EmptyState, Meter, Modal, PageHeader, Select, Skeleton, Tabs } from '../components/ui'
import { useHistoryDialog } from '../hooks/useHistoryDialog'
import ModeSwitcher from '../components/ModeSwitcher'

const TrafficChart = lazy(() => import('../components/charts/TrafficChart'))
const TrendChart = lazy(() => import('../components/charts/TrendChart'))
type Range = 'live' | '1h' | '24h' | '7d' | '30d'
type ChartPoint = Pick<TrafficSample, 'ts'> & { memInuse: number | null; upBps?: number | null; downBps?: number | null; upBytes?: number | null; downBytes?: number | null }

function historicalPoints(items: Array<TrafficSample & Partial<TrafficPoint>>, gapThreshold: number): ChartPoint[] {
  const points: ChartPoint[] = []
  for (const [index, point] of items.entries()) {
    const previous = items[index - 1]
    if (previous && point.ts - previous.ts > gapThreshold) points.push({ ts: previous.ts + 1, upBps: null, downBps: null, upBytes: null, downBytes: null, memInuse: 0 })
    points.push({ ...point, ts: point.ts, upBps: point.upBps ?? 0, downBps: point.downBps ?? 0, upBytes: point.upBytes ?? 0, downBytes: point.downBytes ?? 0, memInuse: point.memInuse ?? point.avgMem ?? 0 })
  }
  return points
}

const LiveMetricsGrid = memo(function LiveMetricsGrid({ overview }: { overview: OverviewResponse | null }) {
  const traffic = useLiveStore(state => state.traffic)
  const connectionCount = useLiveStore(state => state.connections.length)
  const memory = useLiveStore(state => state.memory)
  const status = useLiveStore(state => state.status)
  const summary = overview?.trafficSummary
  const metrics = [
    { label: '实时速率', icon: Activity, value: formatSpeed(traffic.up + traffic.down), detail: <TrafficPair up={formatSpeed(traffic.up)} down={formatSpeed(traffic.down)} /> },
    { label: '内存占用', icon: MemoryStick, value: formatBytes(memory.inuse), detail: `上限 ${memory.oslimit ? formatBytes(memory.oslimit) : '不限'}` },
    { label: '活跃连接数', icon: Link2, value: String(connectionCount) },
    { label: '上游核心', icon: Cpu, value: status ? (status.connected ? '已连接' : '离线') : '待确认', detail: status?.version || '版本未知', tone: status?.connected ? 'text-success' : 'text-text-muted' },
    { label: '今日流量', value: formatBytes((summary?.todayUp || 0) + (summary?.todayDown || 0)), detail: <TrafficPair up={formatBytes(summary?.todayUp || 0)} down={formatBytes(summary?.todayDown || 0)} /> },
    { label: '近 7 天流量', value: formatBytes((summary?.weekUp || 0) + (summary?.weekDown || 0)) },
    { label: '近 30 天流量', value: formatBytes((summary?.monthUp || 0) + (summary?.monthDown || 0)) },
    { label: '累计流量', value: formatBytes((summary?.cumulativeUp || 0) + (summary?.cumulativeDown || 0)), detail: <TrafficPair up={formatBytes(summary?.cumulativeUp || 0)} down={formatBytes(summary?.cumulativeDown || 0)} /> },
  ]
  return <Card className="overflow-hidden">
    <dl className="grid min-w-0 grid-cols-2 gap-px bg-border-soft lg:grid-cols-4">
      {metrics.map(({ label, value, detail, icon: Icon, tone }) => <div key={label} className="min-w-0 bg-surface px-3.5 py-2.5 sm:px-5 sm:py-3.5">
        <dt className="flex items-center gap-2 text-xs font-medium text-text-muted">{Icon && <Icon size={15} aria-hidden className="shrink-0 text-text-muted" />}{label}</dt>
        <dd className={`mt-1.5 text-lg leading-tight font-semibold tracking-tight tabular-nums sm:text-2xl ${tone ?? ''}`}>{value}</dd>
        {detail && <dd className="mt-1.5 text-xs text-text-muted">{detail}</dd>}
      </div>)}
    </dl>
  </Card>
})

function TrafficPair({ up, down }: { up: string; down: string }) {
  return <span className="flex flex-wrap gap-x-2 gap-y-0.5">
    <span className="inline-flex items-center gap-0.5 whitespace-nowrap"><span className="sr-only">上传 </span><ArrowUp size={12} aria-hidden className="text-[var(--chart-upload)]" />{up}</span>
    <span className="inline-flex items-center gap-0.5 whitespace-nowrap"><span className="sr-only">下载 </span><ArrowDown size={12} aria-hidden className="text-[var(--chart-download)]" />{down}</span>
  </span>
}

export default function OverviewPage() {
  const [data, setData] = useState<OverviewResponse | null>(null)
  const [range, setRange] = useState<Range>('live')
  const [chart, setChart] = useState('network')
  const [series, setSeries] = useState<{ range: Range; items: TrafficPoint[] } | null>(null)
  const [chartLoading, setChartLoading] = useState(false)
  const [chartError, setChartError] = useState<string | null>(null)
  const [chartRetry, setChartRetry] = useState(0)
  const [proxies, setProxies] = useState<Record<string, ProxyItem>>({})
  const [revision, reload] = useReducer(value => value + 1, 0)
  const hiddenGroups = usePrefsStore(state => state.prefs?.hiddenGroups)
  const autoRefresh = usePrefsStore(state => state.prefs?.autoRefreshOverview)
  const showSuccess = useToastStore(state => state.success)
  const showError = useToastStore(state => state.error)
  const { history, openHistory, retry, closeHistory } = useHistoryDialog<ProviderSnapshot>()

  useEffect(() => {
    const controller = new AbortController()
    void api.overview(controller.signal).then(result => { if (!controller.signal.aborted) setData(result) }).catch(() => { if (!controller.signal.aborted) showError('加载概览失败') })
    void api.proxies(controller.signal).then(result => { if (!controller.signal.aborted) setProxies(result.proxies) }).catch(() => {})
    return () => controller.abort()
  }, [revision, showError])

  useEffect(() => {
    if (autoRefresh === false) return
    const timer = window.setInterval(reload, 60000)
    return () => window.clearInterval(timer)
  }, [autoRefresh])

  useEffect(() => {
    if (range === 'live') { setChartLoading(false); setChartError(null); return }
    const controller = new AbortController()
    setChartLoading(true)
    setChartError(null)
    void api.traffic(range, controller.signal).then(items => {
      if (!controller.signal.aborted) setSeries({ range, items: items ?? [] })
    }).catch(() => { if (!controller.signal.aborted) setChartError('加载流量历史失败，请重试') }).finally(() => { if (!controller.signal.aborted) setChartLoading(false) })
    return () => controller.abort()
  }, [range, chartRetry])

  const hourly = range === '7d' || range === '30d'
  const chartPoints = useMemo(() => {
    if (range === 'live' || series?.range !== range) return []
    return historicalPoints(series.items, hourly ? 5400 : range === '1h' ? 30 : 900)
  }, [hourly, range, series])
  const groups = Object.values(proxies).filter(proxy => ['Selector', 'URLTest'].includes(proxy.type) && proxy.all?.length && !(hiddenGroups ?? []).includes(proxy.name) && (proxy.name !== 'GLOBAL' || data?.configs?.mode?.toLowerCase() === 'global')).sort((a, b) => Number(b.type === 'Selector') - Number(a.type === 'Selector'))
  const stats = data?.topStats
  const subscriptions = Object.values(data?.providers?.providers ?? {}).filter(provider => provider.subscriptionInfo)

  return <div className="min-w-0 space-y-4 sm:space-y-6">
    <PageHeader title="概览" description="核心运行状态、流量趋势与订阅用量" />

    {data === null
      ? <Card className="overflow-hidden" aria-hidden>
        <dl className="grid min-w-0 grid-cols-2 gap-px bg-border-soft lg:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map(i => <div key={i} className="min-w-0 bg-surface px-3.5 py-2.5 sm:px-5 sm:py-3.5">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="mt-2.5 h-6 w-24" />
            <Skeleton className="mt-2 h-3 w-20" />
          </div>)}
        </dl>
      </Card>
      : <LiveMetricsGrid overview={data} />}

    <Card className="min-w-0 overflow-hidden">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-border-soft px-4 py-3 sm:px-5">
        <h2 className="text-base font-semibold">流量趋势</h2>
        <div className="flex min-w-0 flex-wrap gap-2"><Tabs ariaLabel="图表指标" value={chart} onChange={setChart} items={[{ value: 'network', label: '网络流量' }, { value: 'memory', label: '内存占用' }]} /><Tabs ariaLabel="时间范围" value={range} onChange={value => setRange(value as Range)} items={[{ value: 'live', label: '实时' }, { value: '1h', label: '1小时' }, { value: '24h', label: '24小时' }, { value: '7d', label: '7天' }, { value: '30d', label: '30天' }]} /></div>
      </div>
      <div className="p-3 sm:p-5">
        <Suspense fallback={<div className="h-64"><Skeleton className="h-full w-full" /></div>}>
          {chart === 'network' ? <TrafficChart range={range} points={chartPoints} loading={chartLoading} error={chartError} onRetry={() => setChartRetry(value => value + 1)} /> : <MemoryTrend range={range} points={chartPoints} loading={chartLoading} error={chartError} onRetry={() => setChartRetry(value => value + 1)} />}
        </Suspense>
      </div>
    </Card>

    <Card className="grid min-w-0 divide-y divide-border-soft lg:grid-cols-[minmax(12rem,1fr)_3fr] lg:divide-x lg:divide-y-0">
      <section className="min-w-0 p-4 sm:p-5"><h2 className="mb-2 font-semibold">快速模式</h2><p className="mb-3 text-sm text-text-muted">{data?.configs?.mode?.toLowerCase() === 'global' ? '全局代理' : data?.configs?.mode?.toLowerCase() === 'direct' ? '直连模式' : '规则分流'}</p><ModeSwitcher mode={data?.configs?.mode || 'rule'} onChange={() => reload()} /></section>
      <section className="min-w-0 p-4 sm:p-5"><h2 className="mb-2 font-semibold">快速切换策略组</h2>
        {groups.length ? groups.slice(0, 4).map(group => <div key={group.name} className="flex min-w-0 flex-col gap-2 border-b border-border-soft py-2 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center justify-between gap-2 sm:flex-1"><span className="min-w-0 truncate text-sm" title={group.name}>{group.name}</span>{group.fixed && <Badge className="shrink-0">已固定</Badge>}</div>
          <div className="flex min-w-0 items-center gap-2"><Select aria-label={`${group.name} 节点`} value={group.now || ''} onChange={event => void api.selectProxy(group.name, event.target.value).then(reload).catch(() => showError('切换节点失败'))} className="w-full min-w-0 sm:w-44">{group.all?.map(node => <option key={node} value={node}>{node}</option>)}</Select>{group.fixed && <Button className="shrink-0" onClick={() => void api.unfixProxy(group.name).then(reload).catch(() => showError('取消固定失败'))}>取消固定</Button>}<Button className="shrink-0" onClick={() => void api.testGroup(group.name).then(() => { showSuccess('测速完成'); reload() }).catch(() => showError('测速失败'))}>测速</Button></div>
        </div>) : <EmptyState>暂无可用策略组</EmptyState>}
      </section>
    </Card>

    <section className="min-w-0"><h2 className="mb-3 font-semibold">订阅用量</h2><div className={`grid min-w-0 grid-cols-1 gap-3 ${subscriptions.length > 1 ? 'sm:grid-cols-2' : ''} ${subscriptions.length > 2 ? 'xl:grid-cols-3' : ''}`}>
      {subscriptions.map(provider => {
        const info = provider.subscriptionInfo!
        const used = info.Upload + info.Download
        return <Card key={provider.name} className="min-w-0 space-y-3 p-4 sm:p-5">
          <div className="flex min-w-0 items-center justify-between gap-2"><button type="button" className="min-w-0 truncate rounded-control text-left font-medium hover:text-accent focus-visible:outline-2 focus-visible:outline-accent" onClick={() => openHistory(provider.name, signal => api.providerHistory(provider.name, signal), '加载订阅趋势失败')}>{provider.name}</button><Button className="shrink-0" onClick={() => void api.updateProvider(provider.name).then(() => { showSuccess('订阅已更新'); reload() }).catch(() => showError('更新订阅失败'))}>更新</Button></div>
          <Meter value={used} max={info.Total} label="订阅流量用量" unknown={!info.Total} />
          <p className="break-words text-xs text-text-muted">已用 {formatBytes(used)} / 总计 {info.Total ? formatBytes(info.Total) : '未知'} · 剩余 {info.Total ? formatBytes(Math.max(0, info.Total - used)) : '未知'} · 到期 {info.Expire ? formatRelative(info.Expire) : '未知'}</p>
        </Card>
      })}
    </div>{!subscriptions.length && <Card><EmptyState>暂无订阅用量信息</EmptyState></Card>}</section>

    <section className="min-w-0"><h2 className="mb-3 font-semibold">近 24 小时排行</h2><div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-12">
      {([['域名', stats?.topHosts], ['节点', stats?.topProxies], ['客户端 IP', stats?.topSrcIps]] as const).map(([title, items]) => <Card key={title} className="min-w-0 p-4 lg:col-span-4"><h3 className="mb-3 text-sm font-medium">{title}</h3>{items?.length ? items.slice(0, 5).map(item => <div key={item.name} className="flex min-w-0 items-center justify-between gap-2 border-t border-border py-2 text-xs"><span className="min-w-0 truncate">{item.name}</span><span className="shrink-0 text-right font-mono tabular-nums text-text-muted">{formatBytes(item.bytes)} · {item.count} 次</span></div>) : <EmptyState>暂无数据</EmptyState>}</Card>)}
    </div></section>

    <Modal open={history !== null} onClose={closeHistory} title={`${history?.name ?? ''} · 订阅趋势`}>
      <Suspense fallback={<div className="h-52"><Skeleton className="h-full w-full" /></div>}><TrendChart items={history?.items ?? []} xKey="capturedAt" formatX={value => new Date(Number(value) * 1000).toLocaleString('zh-CN')} series={[{ key: 'downloadBytes', name: '下载', color: 'var(--chart-download)', kind: 'area' }, { key: 'uploadBytes', name: '上传', color: 'var(--chart-upload)', kind: 'area' }]} formatY={formatBytes} loading={history?.loading} error={history?.error} onRetry={retry} /></Suspense>
    </Modal>
  </div>
}

function MemoryTrend({ range, points, loading, error, onRetry }: { range: Range; points: ChartPoint[]; loading: boolean; error: string | null; onRetry: () => void }) {
  const samples = useLiveStore(state => state.samples)
  return <TrendChart items={range === 'live' ? samples : points} xKey="ts" formatX={value => new Date(Number(value) * 1000).toLocaleString('zh-CN')} series={[{ key: 'memInuse', name: '内存占用', color: 'var(--text-muted)' }]} formatY={formatBytes} loading={loading} error={error} onRetry={onRetry} height={256} />
}
