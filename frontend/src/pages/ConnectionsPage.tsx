import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Link2, Pause, Play } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { Badge, Button, Card, ConfirmDialog, EmptyState, Modal, PageHeader, SearchInput, Select, Skeleton, Tabs } from '../components/ui'
import { formatBytes, formatDuration, formatUnixTime } from '../lib/format'
import { useLiveStore } from '../stores/useLiveStore'
import { usePrefsStore } from '../stores/usePrefsStore'
import { useToastStore } from '../stores/useToastStore'
import type { ActiveConnection, ClosedConnection, PagedConnections } from '../types/api'

const noConnections: ActiveConnection[] = []
const parsePage = (value: string | null) => Math.max(1, Number.parseInt(value || '1', 10) || 1)

type ConnectionWithProcess = ActiveConnection['metadata'] & { processPath?: string }

function connectionFields(c: ActiveConnection | ClosedConnection) {
  const active = 'metadata' in c
  const host = active ? c.metadata.host || c.metadata.destinationIP : c.host || c.dstIp
  const ip = active ? c.metadata.destinationIP : c.dstIp
  const port = active ? c.metadata.destinationPort : String(c.dstPort || '')
  const dst = ip && port ? `${ip.includes(':') ? `[${ip}]` : ip}:${port}` : ip || port || '—'
  const chains = active
    ? c.chains
    : (() => {
        try {
          const parsed: unknown = JSON.parse(c.chainJson)
          return Array.isArray(parsed) ? parsed.map(String) : []
        } catch {
          return []
        }
      })()
  return {
    active,
    host,
    dst,
    chains,
    up: active ? c.upload : c.uploadBytes,
    down: active ? c.download : c.downloadBytes,
    rule: c.rule,
    duration: active
      ? formatDuration(Math.max(0, Date.now() - new Date(c.start).getTime()))
      : formatDuration(c.durationMs),
  }
}

export default function ConnectionsPage() {
  const [params, setParams] = useSearchParams()
  const preferredTab = usePrefsStore(s => s.prefs?.defaultConnectionsTab)
  const showError = useToastStore(s => s.error)
  const showSuccess = useToastStore(s => s.success)

  const rawTab = params.get('tab')
  const tab = rawTab === 'active' || rawTab === 'history' ? rawTab : preferredTab === 'history' ? 'history' : 'active'
  const page = parsePage(params.get('page'))

  const setTabPage = (nextTab: string, nextPage = 1) => {
    setParams(current => {
      const next = new URLSearchParams(current)
      next.set('tab', nextTab)
      next.set('page', String(nextPage))
      return next
    })
  }

  const [paused, setPaused] = useState(false)
  const [frozen, setFrozen] = useState<ActiveConnection[]>([])
  const live = useLiveStore(s => (tab === 'active' && !paused ? s.connections : noConnections))
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const prevQuery = useRef(debouncedQuery)
  const [range, setRange] = useState('all')
  const [history, setHistory] = useState<PagedConnections | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState(false)
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<ActiveConnection | ClosedConnection | null>(null)
  const [confirm, setConfirm] = useState('')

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
    if (tab !== 'history') return
    const controller = new AbortController()
    setHistoryLoading(true)
    setHistoryError(false)
    const seconds = Number(range)
    void api
      .connections(
        {
          q: debouncedQuery,
          from: seconds ? Math.floor(Date.now() / 1000) - seconds : undefined,
          page,
          pageSize: 30,
        },
        controller.signal,
      )
      .then(result => {
        if (!controller.signal.aborted) setHistory(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setHistoryError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false)
      })
    return () => controller.abort()
  }, [tab, debouncedQuery, range, page, revision])

  const entries = useMemo(() => {
    const source = paused ? frozen : live
    const needle = debouncedQuery.toLowerCase()
    if (!needle) return source
    return source.filter(c => {
      const m = c.metadata as ConnectionWithProcess
      const values = [m.host, m.destinationIP, m.sourceIP, m.processPath, c.rule, c.rulePayload, ...(c.chains || [])]
      return values.some(value => value?.toLowerCase().includes(needle))
    })
  }, [paused, frozen, live, debouncedQuery])

  const visible = tab === 'active' ? entries : history?.items || []
  const run = (fn: () => Promise<void>) =>
    void fn()
      .then(() => {
        showSuccess('操作完成')
        setRevision(v => v + 1)
        setSelected(null)
      })
      .catch(() => showError('操作失败'))

  const retryHistory = () => setRevision(v => v + 1)

  const detail = useMemo(() => {
    if (!selected) return null
    const base = connectionFields(selected)
    const active = 'metadata' in selected
    return {
      ...base,
      src: active ? `${selected.metadata.sourceIP}:${selected.metadata.sourcePort}` : `${selected.srcIp}:${selected.srcPort}`,
      network: active
        ? `${selected.metadata.network} / ${selected.metadata.type}`
        : `${selected.network} / ${selected.connType}`,
      inbound: active ? selected.metadata.inboundName : selected.inboundName,
      start: active
        ? selected.start
          ? new Date(selected.start).toLocaleString('zh-CN')
          : '—'
        : formatUnixTime(selected.startAt),
      closed: active ? '—' : formatUnixTime(selected.closedAt),
    }
  }, [selected])

  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="连接审计" description="查看实时会话、代理链路与历史记录">
        <Tabs
          idBase="connections"
          value={tab}
          onChange={value => setTabPage(value)}
          items={[
            { value: 'active', label: '实时连接' },
            { value: 'history', label: '历史连接' },
          ]}
        />
      </PageHeader>

      <div
        role="tabpanel"
        id={`connections-panel-${tab}`}
        aria-labelledby={`connections-tab-${tab}`}
        className="space-y-4"
      >
        <Card className="flex min-w-0 flex-wrap items-center gap-2 p-3">
          <SearchInput
            name="connections-search"
            aria-label="过滤主机、IP、进程或策略链"
            placeholder="过滤主机、IP、进程或策略链…"
            className="w-full sm:w-auto sm:min-w-48 sm:flex-1"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          {tab === 'active' ? (
            <>
              <Button
                onClick={() => {
                  if (!paused) setFrozen(live)
                  setPaused(!paused)
                }}
              >
                {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}{paused ? '恢复更新' : '暂停更新'}
              </Button>
              <Button variant="danger-outline" onClick={() => setConfirm('all')}>
                断开全部
              </Button>
            </>
          ) : (
            <>
              <Select
                aria-label="历史时间范围"
                value={range}
                onChange={e => {
                  setRange(e.target.value)
                  setTabPage(tab, 1)
                }}
              >
                <option value="all">全部时间</option>
                <option value="3600">1 小时</option>
                <option value="86400">24 小时</option>
                <option value="604800">7 天</option>
                <option value="2592000">30 天</option>
              </Select>
              <Button variant="danger-outline" onClick={() => setConfirm('history')}>
                清空历史连接
              </Button>
            </>
          )}
        </Card>

        {tab === 'active' && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-text-muted">
            <span className="inline-flex items-center gap-1.5"><Link2 size={14} aria-hidden className="text-accent" />活跃 <strong className="font-medium text-text">{entries.length} / {(paused ? frozen : live).length}</strong></span>
            <span className="inline-flex items-center gap-1.5"><ArrowUp size={14} aria-hidden className="text-[var(--chart-upload)]" />上传 <strong className="font-medium text-text">{formatBytes(entries.reduce((n, c) => n + c.upload, 0))}</strong></span>
            <span className="inline-flex items-center gap-1.5"><ArrowDown size={14} aria-hidden className="text-[var(--chart-download)]" />下载 <strong className="font-medium text-text">{formatBytes(entries.reduce((n, c) => n + c.download, 0))}</strong></span>
            {paused && <Badge className="text-warning">已暂停</Badge>}
          </div>
        )}

        {tab === 'history' && historyLoading ? (
          <div role="status" aria-label="正在加载历史连接" className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : tab === 'history' && historyError ? (
          <Card className="p-4">
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-danger">加载历史连接失败</span>
              <Button onClick={retryHistory}>重试</Button>
            </div>
          </Card>
        ) : visible.length === 0 ? (
          <Card>
            <EmptyState>暂无连接</EmptyState>
          </Card>
        ) : (
          <>
            <Card className="hidden overflow-hidden xl:block">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[810px] table-fixed border-collapse text-left text-sm">
                  <thead className="border-b border-border-soft bg-inset text-xs text-text-muted">
                    <tr>
                      <th className="w-[24%] px-4 py-2.5 font-medium">主机 / 目标</th>
                      <th className="px-3 py-2.5 font-medium">规则与链路</th>
                      <th className="w-[16%] px-3 py-2.5 font-medium">目标 IP / 端口</th>
                      <th className="w-[10%] px-3 py-2.5 text-right font-medium">上传</th>
                      <th className="w-[10%] px-3 py-2.5 text-right font-medium">下载</th>
                      <th className="w-29 px-4 py-2.5 text-right font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map(c => {
                      const f = connectionFields(c)
                      return (
                        <tr key={c.id} className="border-b border-border-soft last:border-0 hover:bg-surface-muted/45 focus-within:bg-surface-muted/45">
                          <td className="px-4 py-1.5">
                            <button
                              type="button"
                              className="block max-w-full cursor-pointer truncate rounded-sm text-left font-medium text-text underline-offset-3 hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                              title={f.host || f.dst}
                              onClick={() => setSelected(c)}
                            >
                              {f.host || f.dst}
                            </button>
                          </td>
                          <td className="px-3 py-1.5">
                            <div className="flex items-center gap-2" title={[f.rule, ...f.chains].filter(Boolean).join(' · ')}>
                              {f.rule && <Badge className="max-w-[42%] shrink-0"><span className="truncate">{f.rule}</span></Badge>}
                              <span className="truncate text-xs text-text-muted">{f.chains.join(' → ') || '—'}</span>
                            </div>
                          </td>
                          <td className="px-3 py-1.5 text-xs text-text-muted tabular-nums">
                            <span className="block truncate" title={f.dst}>{f.dst}</span>
                          </td>
                          <td className="px-3 py-1.5 text-right text-xs whitespace-nowrap tabular-nums">{formatBytes(f.up)}</td>
                          <td className="px-3 py-1.5 text-right text-xs whitespace-nowrap tabular-nums">{formatBytes(f.down)}</td>
                          <td className="px-3 py-1.5">
                            <div className="flex justify-end">
                              <Button size="sm" variant="ghost" onClick={() => setSelected(c)}>
                                详情
                              </Button>
                              {f.active && (
                                <Button
                                  size="sm"
                                  variant="danger-quiet"
                                  onClick={() => {
                                    setSelected(c)
                                    setConfirm('one')
                                  }}
                                >
                                  断开
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </Card>

            <div className="grid gap-2 sm:grid-cols-2 xl:hidden">
              {visible.map(c => {
                const f = connectionFields(c)
                return (
                  <Card key={c.id} className="min-w-0 space-y-3 p-3">
                    <div>
                      <button
                        type="button"
                        className="mt-0.5 block break-all rounded-sm text-left font-medium text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        onClick={() => setSelected(c)}
                      >
                        {f.host || f.dst}
                      </button>
                      {f.dst !== (f.host || f.dst) && <span className="break-all text-xs text-text-muted">{f.dst}</span>}
                    </div>
                    <div>
                      <span className="text-xs text-text-muted">链路</span>
                      <div className="text-sm wrap-anywhere">
                        {f.rule || '—'} · {f.chains.join(' → ') || '—'}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-sm tabular-nums">
                      <div>
                        <span className="block text-xs text-text-muted">上传 / 下载</span>
                        {formatBytes(f.up)} / {formatBytes(f.down)}
                      </div>
                      <div>
                        <span className="block text-xs text-text-muted">时长</span>
                        {f.duration}
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 border-t border-border-soft pt-2">
                      <Button size="sm" variant="ghost" onClick={() => setSelected(c)}>
                        详情
                      </Button>
                      {f.active && (
                        <Button
                          size="sm"
                          variant="danger-quiet"
                          onClick={() => {
                            setSelected(c)
                            setConfirm('one')
                          }}
                        >
                          断开
                        </Button>
                      )}
                    </div>
                  </Card>
                )
              })}
            </div>
          </>
        )}

        {tab === 'history' && !historyLoading && !historyError && history && (
          <div className="flex flex-wrap items-center justify-end gap-3 text-sm tabular-nums">
            <span>
              共 {history.total} 条 · 第 {page} 页
            </span>
            <Button disabled={page <= 1} onClick={() => setTabPage(tab, page - 1)}>
              上一页
            </Button>
            <Button disabled={page * 30 >= history.total} onClick={() => setTabPage(tab, page + 1)}>
              下一页
            </Button>
          </div>
        )}
      </div>

      <Modal open={!!selected} onClose={() => setSelected(null)} title="连接详情">
        {selected && detail && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {([
                ['目标主机', detail.host],
                ['目标 IP:端口', detail.dst],
                ['来源 IP:端口', detail.src],
                ['网络 / 协议', detail.network],
                ['入站', detail.inbound],
                ['命中规则与载荷', `${selected.rule} · ${selected.rulePayload}`],
                ['上传 / 下载流量', `↑ ${formatBytes(detail.up)} · ↓ ${formatBytes(detail.down)}`],
                ['开始时间', detail.start],
                ['关闭时间', detail.closed],
                ['持续时长', detail.duration],
              ] as const).map(([label, value]) => (
                <div key={label}>
                  <div className="text-xs text-text-muted">{label}</div>
                  <div className="mt-1 break-all">{value || '—'}</div>
                </div>
              ))}
            </div>
            <div>
              <div className="mb-1 text-xs text-text-muted">完整代理链</div>
              <div className="flex flex-wrap gap-1">
                {detail.chains.length ? detail.chains.map((x, i) => <Badge key={i}>{x}</Badge>) : '—'}
              </div>
            </div>
            <details>
              <summary className="cursor-pointer text-text-muted">原始 JSON</summary>
              <pre className="mt-2 overflow-auto whitespace-pre-wrap break-all text-xs">
                {JSON.stringify(selected, null, 2)}
              </pre>
            </details>
            {'metadata' in selected && (
              <Button variant="danger" onClick={() => setConfirm('one')}>
                断开
              </Button>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm('')}
        title={confirm === 'all' ? '断开全部连接' : confirm === 'one' ? '断开连接' : '清空历史连接'}
        danger
        confirmLabel={confirm === 'all' ? '断开全部' : confirm === 'one' ? '断开' : '清空'}
        onConfirm={() => {
          if (confirm === 'all') run(api.closeConnections)
          if (confirm === 'history') run(api.clearConnections)
          if (confirm === 'one' && selected && 'metadata' in selected) {
            run(async () => {
              await api.closeConnection(selected.id)
              if (paused) setFrozen(items => items.filter(c => c.id !== selected.id))
            })
          }
        }}
      >
        此操作无法撤销，确定继续吗？
      </ConfirmDialog>
    </div>
  )
}
