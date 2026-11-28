import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { Badge, Button, Card, EmptyState, Input, Meter, Modal, Skeleton, Tabs } from '../components/ui'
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
      <header>
        <h1 className="text-xl font-semibold tracking-tight">订阅与规则</h1>
        <p className="mt-1 text-sm text-text-muted">管理代理订阅、规则集与路由规则</p>
      </header>

      <div className="flex flex-wrap items-center">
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
      </div>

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
              <div className="grid gap-3 lg:grid-cols-2">
                {providers.map(p => {
                  const info = p.subscriptionInfo
                  const used = info ? info.Upload + info.Download : 0
                  return (
                    <Card key={p.name} className="min-w-0 space-y-3 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="min-w-0 break-all font-semibold">{p.name}</h2>
                        <Badge>{p.vehicleType || p.type}</Badge>
                      </div>
                      <p className="text-xs text-text-muted">
                        更新：{p.updatedAt ? new Date(p.updatedAt).toLocaleString('zh-CN') : '未知'} · 可用{' '}
                        {(p.proxies || []).filter(n => n.alive).length} / {(p.proxies || []).length}
                      </p>
                      {info && (
                        <>
                          <Meter label="订阅流量用量" value={used} max={info.Total} unknown={!info.Total} />
                          <p className="text-xs text-text-muted tabular-nums">
                            已用 {formatBytes(used)} / 总计 {info.Total ? formatBytes(info.Total) : '未知'} · 到期{' '}
                            {info.Expire ? formatRelative(info.Expire) : '未知'}
                          </p>
                        </>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          loading={busy.includes(`update:${p.name}`)}
                          onClick={() => action(`update:${p.name}`, () => api.updateProvider(p.name))}
                        >
                          更新订阅
                        </Button>
                        <Button
                          variant="secondary"
                          loading={busy.includes(`health:${p.name}`)}
                          onClick={() => action(`health:${p.name}`, () => api.healthProvider(p.name))}
                        >
                          健康检查
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => openHistory(p.name, signal => api.providerHistory(p.name, signal), '加载历史趋势失败')}
                        >
                          历史趋势
                        </Button>
                      </div>
                      <details>
                        <summary className="cursor-pointer text-sm text-text-muted">节点列表</summary>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {(p.proxies || []).map(n => (
                            <Badge key={n.name}>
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
                  <Card key={p.name} className="min-w-0 space-y-3 p-4">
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
                <Input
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
                        <div key={i} className="border-b border-border p-3 text-sm last:border-0">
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
              { key: 'downloadBytes', name: '下载', color: '#10b981', kind: 'area' },
              { key: 'uploadBytes', name: '上传', color: '#6366f1', kind: 'area' },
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
