import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, ChartNoAxesCombined, ChevronRight, RefreshCw } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { Badge, Button, Card, EmptyState, Meter, Modal, PageHeader, SearchInput, Skeleton, Tabs } from '../components/ui'
import { useHistoryDialog } from '../hooks/useHistoryDialog'
import { formatBytes, formatRelative, formatUnixTime } from '../lib/format'
import { useToastStore } from '../stores/useToastStore'
import type { ProviderSnapshot, ProxyProvider, RuleItem, RuleProvider } from '../types/api'

const TrendChart = lazy(() => import('../components/charts/TrendChart'))
const parsePage = (value: string | null) => Math.max(1, Number.parseInt(value || '1', 10) || 1)

type ProviderTab = 'proxy' | 'providers' | 'rules'

export default function ProvidersPage() {
  const [params, setParams] = useSearchParams()
  const rawTab = params.get('tab')
  const tab: ProviderTab = rawTab === 'providers' || rawTab === 'rules' ? rawTab : 'proxy'
  const page = parsePage(params.get('page'))

  const setTabPage = (nextTab: string, nextPage = 1) => {
    setParams(current => {
      const next = new URLSearchParams(current)
      next.set('tab', nextTab)
      next.set('page', String(nextPage))
      return next
    })
  }

  const [providers, setProviders] = useState<ProxyProvider[]>([])
  const [ruleProviders, setRuleProviders] = useState<RuleProvider[]>([])
  const [rules, setRules] = useState<RuleItem[]>([])
  const [states, setStates] = useState<Record<ProviderTab, { loading: boolean; error: boolean }>>({
    proxy: { loading: false, error: false },
    providers: { loading: false, error: false },
    rules: { loading: false, error: false },
  })
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const prevQuery = useRef(debouncedQuery)
  const [busy, setBusy] = useState<string[]>([])
  const [revision, setRevision] = useState(0)
  const { history, openHistory, retry, closeHistory } = useHistoryDialog<ProviderSnapshot>()
  const showSuccess = useToastStore(s => s.success)
  const showError = useToastStore(s => s.error)

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedQuery(query.trim()), 250)
    return () => window.clearTimeout(id)
  }, [query])

  useEffect(() => {
    if (prevQuery.current === debouncedQuery) return
    prevQuery.current = debouncedQuery
    if (page !== 1) setTabPage(tab, 1)
  }, [debouncedQuery, page, tab])

  useEffect(() => {
    const controller = new AbortController()
    const targetTab = tab
    setStates(s => ({ ...s, [targetTab]: { loading: true, error: false } }))

    const request =
      targetTab === 'proxy'
        ? api
            .proxyProviders(controller.signal)
            .then(v => {
              if (!controller.signal.aborted) {
                setProviders(Object.values(v.providers).filter(p => p.vehicleType !== 'Compatible'))
              }
            })
        : targetTab === 'providers'
          ? api.ruleProviders(controller.signal).then(v => {
              if (!controller.signal.aborted) setRuleProviders(Object.values(v.providers))
            })
          : api.rules(controller.signal).then(v => {
              if (!controller.signal.aborted) setRules(v.rules || [])
            })

    void request
      .then(() => {
        if (!controller.signal.aborted) {
          setStates(s => ({ ...s, [targetTab]: { loading: false, error: false } }))
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStates(s => ({ ...s, [targetTab]: { loading: false, error: true } }))
        }
      })

    return () => controller.abort()
  }, [tab, revision])

  const state = states[tab]
  const action = (key: string, fn: () => Promise<unknown>) => {
    setBusy(b => [...b, key])
    void fn()
      .then(() => {
        showSuccess('操作完成')
        setRevision(v => v + 1)
      })
      .catch(() => showError('操作失败'))
      .finally(() => setBusy(b => b.filter(x => x !== key)))
  }

  const filteredRules = useMemo(() => {
    const needle = debouncedQuery.toLowerCase()
    const indexed = rules.map((r, i) => ({ r, i }))
    if (!needle) return indexed
    return indexed.filter(({ r }) => `${r.type} ${r.payload} ${r.proxy}`.toLowerCase().includes(needle))
  }, [rules, debouncedQuery])

  const retryTab = () => setRevision(v => v + 1)

  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="订阅与规则" description="查看订阅用量、规则集与路由规则">
        <Tabs
          idBase="providers"
          value={tab}
          onChange={value => setTabPage(value)}
          items={[
            { value: 'proxy', label: '代理订阅' },
            { value: 'providers', label: '规则集' },
            { value: 'rules', label: '路由规则' },
          ]}
        />
      </PageHeader>

      <div role="tabpanel" id={`providers-panel-${tab}`} aria-labelledby={`providers-tab-${tab}`} className="space-y-4">
        {state.loading ? (
          <div role="status" aria-label="正在加载数据" className="grid gap-3 md:grid-cols-2">
            {[1, 2, 3, 4].map(x => (
              <Skeleton key={x} className="h-40" />
            ))}
          </div>
        ) : state.error ? (
          <Card className="p-4">
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-danger">
                加载{tab === 'proxy' ? '代理订阅' : tab === 'providers' ? '规则集' : '路由规则'}失败
              </span>
              <Button onClick={retryTab}>重试</Button>
            </div>
          </Card>
        ) : (
          <>
            {tab === 'proxy' && (
              <div className="grid items-start gap-4 lg:grid-cols-2">
                {providers.map(p => {
                  const info = p.subscriptionInfo
                  const used = info ? info.Upload + info.Download : 0
                  const nodes = p.proxies ?? []
                  const available = nodes.filter(node => node.alive).length
                  return (
                    <Card key={p.name} className="min-w-0 overflow-hidden">
                      <div className="space-y-4 p-4 sm:p-5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h2 className="break-all text-lg font-semibold" translate="no">{p.name}</h2>
                            <p className="mt-1 text-xs text-text-muted">更新于 {p.updatedAt ? new Date(p.updatedAt).toLocaleString('zh-CN') : '未知时间'}</p>
                          </div>
                          <Badge className="shrink-0">{p.vehicleType || p.type}</Badge>
                        </div>
                        {info && (
                          <div className="space-y-3 rounded-lg bg-inset p-3 sm:p-4">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                              <span className="text-xl font-semibold tracking-tight">{formatBytes(used)}</span>
                              <span className="text-xs text-text-muted">已用 / {info.Total ? formatBytes(info.Total) : '总量未知'}</span>
                            </div>
                            <Meter label="订阅流量用量" value={used} max={info.Total} unknown={!info.Total} />
                            <p className="text-xs text-text-muted">到期 {info.Expire ? formatRelative(info.Expire) : '未知'}</p>
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <Button
                            variant="secondary"
                            loading={busy.includes(`update:${p.name}`)}
                            onClick={() => action(`update:${p.name}`, () => api.updateProvider(p.name))}
                          >
                            <RefreshCw size={14} aria-hidden />更新订阅
                          </Button>
                          <Button
                            variant="secondary"
                            loading={busy.includes(`health:${p.name}`)}
                            onClick={() => action(`health:${p.name}`, () => api.healthProvider(p.name))}
                          >
                            <Activity size={14} aria-hidden />健康检查
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={() => openHistory(p.name, signal => api.providerHistory(p.name, signal), '加载历史趋势失败')}
                          >
                            <ChartNoAxesCombined size={14} aria-hidden />历史趋势
                          </Button>
                        </div>
                      </div>
                      <details className="group border-t border-border-soft bg-inset/60">
                        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 text-sm text-text-muted hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:px-5 [&::-webkit-details-marker]:hidden">
                          <span className="flex items-center gap-1.5"><ChevronRight size={15} aria-hidden className="group-open:rotate-90" />节点列表</span>
                          <span className="text-xs tabular-nums"><strong className={`font-semibold ${available ? 'text-success' : ''}`}>{available}</strong> / {nodes.length} 可用</span>
                        </summary>
                        <div className="flex flex-wrap gap-1 px-4 pb-4 sm:px-5">
                          {nodes.map(n => (
                            <Badge key={n.name} className="break-all">
                              {n.name} · {n.alive ? '可用' : '未知或不可用'}
                            </Badge>
                          ))}
                        </div>
                      </details>
                    </Card>
                  )
                })}
                {!providers.length && (
                  <Card className="lg:col-span-2">
                    <EmptyState>暂无代理订阅</EmptyState>
                  </Card>
                )}
              </div>
            )}

            {tab === 'providers' && (
              <div className="grid gap-3 lg:grid-cols-2">
                {ruleProviders.map(p => (
                  <Card key={p.name} className="min-w-0 space-y-3 p-4 sm:p-5">
                    <div className="flex justify-between gap-2">
                      <h2 className="min-w-0 break-all font-semibold">{p.name}</h2>
                      <Badge className="shrink-0">{p.behavior}</Badge>
                    </div>
                    <p className="text-sm text-text-muted">
                      {p.vehicleType} · {p.ruleCount} 条规则 · 更新：
                      {p.updatedAt ? new Date(p.updatedAt).toLocaleString('zh-CN') : '未知'}
                    </p>
                    <Button
                      variant="secondary"
                      loading={busy.includes(`rule:${p.name}`)}
                      onClick={() => action(`rule:${p.name}`, () => api.updateRuleProvider(p.name))}
                    >
                      更新规则集
                    </Button>
                  </Card>
                ))}
                {!ruleProviders.length && (
                  <Card className="lg:col-span-2">
                    <EmptyState>暂无规则集</EmptyState>
                  </Card>
                )}
              </div>
            )}

            {tab === 'rules' && (
              <>
                <SearchInput
                  name="rule-search"
                  aria-label="搜索规则"
                  placeholder="搜索规则类型、目标或策略…"
                  className="w-full"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                />
                {filteredRules.length ? (
                  <>
                    <Card className="overflow-hidden">
                      {filteredRules.slice((page - 1) * 100, page * 100).map(({ r, i }) => (
                        <div key={i} className="border-b border-border-soft p-3 text-sm last:border-0 hover:bg-surface-muted/45">
                          <div className="grid gap-1 lg:grid-cols-[4rem_9rem_minmax(0,1fr)_9.5rem_auto] lg:items-center lg:gap-3">
                            <span className="font-mono text-text-muted tabular-nums">#{i + 1}</span>
                            <span>{r.type}</span>
                            <span className="min-w-0 break-all">{r.payload || '—'}</span>
                            <span className="min-w-0 truncate">{r.proxy}</span>
                            <span className="flex flex-wrap gap-1">
                              {r.extra?.hitCount !== undefined && <Badge>命中 {r.extra.hitCount}</Badge>}
                              {r.extra?.missCount !== undefined && <Badge>未命中 {r.extra.missCount}</Badge>}
                            </span>
                          </div>
                        </div>
                      ))}
                    </Card>
                    <div className="flex flex-wrap items-center justify-end gap-2 text-sm tabular-nums">
                      <span>
                        共 {filteredRules.length} 条 · 第 {page} 页
                      </span>
                      <Button disabled={page <= 1} onClick={() => setTabPage(tab, page - 1)}>
                        上一页
                      </Button>
                      <Button disabled={page * 100 >= filteredRules.length} onClick={() => setTabPage(tab, page + 1)}>
                        下一页
                      </Button>
                    </div>
                  </>
                ) : (
                  <Card>
                    <EmptyState>暂无匹配规则</EmptyState>
                  </Card>
                )}
              </>
            )}
          </>
        )}
      </div>

      <Modal open={history !== null} onClose={closeHistory} title={`${history?.name ?? ''} · 历史趋势`}>
        <Suspense fallback={<div className="h-52"><Skeleton className="h-full w-full" /></div>}>
          <TrendChart
            items={[...(history?.items ?? [])].sort((a, b) => a.capturedAt - b.capturedAt)}
            xKey="capturedAt"
            formatX={v => new Date(Number(v) * 1000).toLocaleDateString('zh-CN')}
            series={[
              { key: 'downloadBytes', name: '下载', color: 'var(--chart-download)', kind: 'area' },
              { key: 'uploadBytes', name: '上传', color: 'var(--chart-upload)', kind: 'area' },
            ]}
            formatY={formatBytes}
            loading={history?.loading}
            error={history?.error}
            onRetry={retry}
          />
        </Suspense>
        {!!history?.items.length && (
          <div className="mt-3 max-h-48 space-y-1 overflow-auto">
            {history.items.map(h => (
              <div key={h.id} className="flex flex-wrap justify-between gap-2 border-b border-border py-2 text-sm tabular-nums">
                <span>{formatUnixTime(h.capturedAt)}</span>
                <span>
                  上传 {formatBytes(h.uploadBytes)} · 下载 {formatBytes(h.downloadBytes)} · 可用 {h.aliveCount} /{' '}
                  {h.nodeCount}
                </span>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  )
}
