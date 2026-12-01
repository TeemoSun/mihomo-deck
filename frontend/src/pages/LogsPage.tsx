import { useEffect, useRef, useState } from 'react'
import { Copy, Pause, Play } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { Badge, Button, Card, ConfirmDialog, EmptyState, PageHeader, SearchInput, SegmentedControl, Skeleton, Tabs } from '../components/ui'
import { formatUnixTime } from '../lib/format'
import { useLiveStore, type LiveLogEntry } from '../stores/useLiveStore'
import { usePrefsStore } from '../stores/usePrefsStore'
import { useToastStore } from '../stores/useToastStore'
import type { LogEntry, PagedLogs } from '../types/api'

const levels = { all: '全部', debug: 'DEBUG', info: 'INFO', warning: 'WARNING', error: 'ERROR' } as const
const levelItems = [
  { value: 'all', label: '全部' }, { value: 'debug', label: '调试' }, { value: 'info', label: '信息' },
  { value: 'warning', label: '警告' }, { value: 'error', label: '错误' },
]
const logColumns = 'grid-cols-[auto_minmax(0,1fr)_2rem] items-start gap-x-2 sm:grid-cols-[9rem_4.5rem_minmax(0,1fr)_2rem] sm:gap-x-3'
const levelTones: Record<string, string> = { error: 'bg-danger/10 text-danger', warning: 'bg-warning/10 text-warning', info: 'bg-success/10 text-success' }
const noLogs: LiveLogEntry[] = []
const parsePage = (value: string | null) => Math.max(1, Number.parseInt(value || '1', 10) || 1)

async function copyText(text: string) {
  const clipboard = window.isSecureContext ? navigator.clipboard : undefined
  if (typeof clipboard?.writeText === 'function') {
    await clipboard.writeText(text)
    return
  }
  const field = document.createElement('textarea')
  const focused = document.activeElement
  field.value = text
  field.readOnly = true
  field.tabIndex = -1
  field.className = 'pointer-events-none fixed left-0 top-0 opacity-0'
  document.body.appendChild(field)
  try {
    field.select()
    field.setSelectionRange(0, text.length)
    if (typeof document.execCommand !== 'function' || !document.execCommand('copy')) {
      throw new Error('复制失败')
    }
  } finally {
    field.remove()
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  }
}

export default function LogsPage() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab = raw === 'history' ? 'history' : 'live'
  const page = parsePage(params.get('page'))

  const setTabPage = (nextTab: string, nextPage = 1) => {
    setParams(current => {
      const next = new URLSearchParams(current)
      next.set('tab', nextTab)
      next.set('page', String(nextPage))
      return next
    })
  }

  const [level, setLevel] = useState('all')
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const prevQuery = useRef(debouncedQuery)
  const [history, setHistory] = useState<PagedLogs | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [revision, setRevision] = useState(0)

  const logs = useLiveStore(s => (tab === 'live' ? s.logs : noLogs))
  const logsPaused = useLiveStore(s => s.logsPaused)
  const setLogsPaused = useLiveStore(s => s.setLogsPaused)
  const showError = useToastStore(s => s.error)
  const showSuccess = useToastStore(s => s.success)
  const logPersistLevel = usePrefsStore(s => s.prefs?.logPersistLevel)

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
    setLoading(true)
    setLoadError(false)
    void api
      .logs({ level: level === 'all' ? undefined : level, q: debouncedQuery, page, pageSize: 50 }, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setHistory(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [tab, level, debouncedQuery, page, revision])

  const entries: (LogEntry & Partial<Pick<LiveLogEntry, 'clientKey'>>)[] =
    tab === 'live'
      ? [...logs]
          .reverse()
          .filter(
            l =>
              (level === 'all' || l.level.toLowerCase() === level) &&
              l.payload.toLowerCase().includes(debouncedQuery.toLowerCase()),
          )
      : history?.items || []

  const retry = () => setRevision(v => v + 1)

  return (
    <div className="min-w-0 space-y-4">
      <PageHeader title="运行日志" description="查看实时内核事件与历史日志">
        <Tabs
          idBase="logs"
          value={tab}
          onChange={value => setTabPage(value)}
          items={[
            { value: 'live', label: '实时日志' },
            { value: 'history', label: '历史日志' },
          ]}
        />
      </PageHeader>

      <div role="tabpanel" id={`logs-panel-${tab}`} aria-labelledby={`logs-tab-${tab}`} className="space-y-4">
        <Card className="flex min-w-0 flex-wrap items-center gap-2 p-3">
          <SearchInput
            name="log-search"
            aria-label="搜索日志"
            placeholder="搜索日志内容…"
            className="min-w-0 flex-1 xl:min-w-48"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          {tab === 'live' ? (
            <Button onClick={() => setLogsPaused(!logsPaused)}>{logsPaused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}{logsPaused ? '恢复日志' : '暂停日志'}</Button>
          ) : (
            <Button variant="danger-outline" onClick={() => setConfirm(true)}>
              清空历史日志
            </Button>
          )}
          <div className="w-full xl:w-auto">
            <SegmentedControl
              ariaLabel="日志级别"
              value={level}
              onChange={value => {
                setLevel(value)
                setTabPage(tab, 1)
              }}
              items={levelItems}
            />
          </div>
        </Card>

        {tab === 'live' && level === 'debug' && logPersistLevel !== 'debug' && (
          <div className="rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-text-muted">
            查看调试日志需要在内核设置中将“日志持久化级别”设为“调试”。
          </div>
        )}

        {tab === 'history' && loading ? (
          <div role="status" aria-label="正在加载历史日志" className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : tab === 'history' && loadError ? (
          <Card className="p-4">
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-danger">加载历史日志失败</span>
              <Button onClick={retry}>重试</Button>
            </div>
          </Card>
        ) : entries.length === 0 ? (
          <Card>
            <EmptyState>暂无日志</EmptyState>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div aria-hidden className={`${logColumns} hidden border-b border-border-soft bg-inset px-3 py-2.5 text-xs font-medium text-text-muted sm:grid`}>
              <span>时间</span><span>级别</span><span>日志内容</span>
            </div>
            <ul aria-label="日志条目" className="divide-y divide-border-soft">
              {entries.map(entry => (
                <li key={tab === 'live' ? entry.clientKey : entry.id} className={`${logColumns} grid px-3 py-1 text-xs hover:bg-surface-muted/45 focus-within:bg-surface-muted/45`}>
                  <span className="col-start-1 row-start-1 self-center font-mono whitespace-nowrap text-text-muted">
                    {formatUnixTime(entry.ts)}
                  </span>
                  <Badge className={`col-start-2 row-start-1 max-w-full justify-self-start self-center text-[11px] font-medium ${levelTones[entry.level.toLowerCase()] ?? ''}`}>
                    <span className="truncate">{levels[entry.level.toLowerCase() as keyof typeof levels] ?? entry.level}</span>
                  </Badge>
                  <code className="col-span-3 col-start-1 row-start-2 min-w-0 pb-2 font-mono leading-relaxed wrap-anywhere whitespace-pre-wrap sm:col-span-1 sm:col-start-3 sm:row-start-1 sm:py-1.5">
                    {entry.payload}
                  </code>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="col-start-3 row-start-1 size-8 min-h-8 min-w-8 text-text-muted sm:col-start-4"
                    aria-label="复制日志"
                    title="复制日志"
                    onClick={() => void copyText(entry.payload).then(() => showSuccess('已复制')).catch(() => showError('复制失败'))}
                  >
                    <Copy size={14} aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {tab === 'history' && !loading && !loadError && history && (
          <div className="flex flex-wrap items-center justify-end gap-2 text-sm tabular-nums">
            <span>
              共 {history.total} 条 · 第 {page} 页
            </span>
            <Button disabled={page <= 1} onClick={() => setTabPage(tab, page - 1)}>
              上一页
            </Button>
            <Button disabled={page * 50 >= history.total} onClick={() => setTabPage(tab, page + 1)}>
              下一页
            </Button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="清空历史日志"
        danger
        confirmLabel="清空日志"
        onConfirm={() =>
          void api
            .clearLogs()
            .then(() => {
              setTabPage(tab, 1)
              setRevision(v => v + 1)
              showSuccess('已清空')
            })
            .catch(() => showError('清空失败'))
        }
      >
        确定删除所有历史日志吗？
      </ConfirmDialog>
    </div>
  )
}
