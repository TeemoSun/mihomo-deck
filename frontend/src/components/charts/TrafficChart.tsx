import { useEffect, useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button, EmptyState, Skeleton } from '../ui'
import { formatBytes, formatSpeed, formatUnixTime } from '../../lib/format'
import { useLiveStore } from '../../stores/useLiveStore'

type Range = 'live' | '1h' | '24h' | '7d' | '30d'
type Point = { ts: number; upBps?: number | null; downBps?: number | null; upBytes?: number | null; downBytes?: number | null; memInuse?: number | null }

export default function TrafficChart({ range, points, loading = false, error = null, onRetry }: {
  range: Range
  points: Point[]
  loading?: boolean
  error?: string | null
  onRetry?: () => void
}) {
  const samples = useLiveStore(s => s.samples)
  const liveSync = useLiveStore(s => s.liveSync)
  const [tickMs, setTickMs] = useState(Date.now)
  useEffect(() => {
    if (range !== 'live') return
    const timer = window.setInterval(() => setTickMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [range])

  const livePoints = useMemo(() => {
    const endTs = Math.max(liveSync ? liveSync.serverTs + Math.max(0, Math.floor((tickMs - liveSync.syncedAtMs) / 1000)) : Math.floor(tickMs / 1000), samples.at(-1)?.ts ?? -Infinity)
    return samples.filter(point => point.ts >= endTs - 59 && point.ts <= endTs)
  }, [liveSync, samples, tickMs])
  const data: Point[] = range === 'live' ? livePoints : points
  const hourly = range === '7d' || range === '30d'
  const allZero = data.length > 0 && data.every(point => hourly
    ? (point.downBytes ?? 0) === 0 && (point.upBytes ?? 0) === 0
    : point.downBps === 0 && point.upBps === 0)
  const formatValue = (value: number) => hourly ? formatBytes(value) : formatSpeed(value)
  const start = data[0]?.ts ?? 0
  const end = data.at(-1)?.ts ?? 0

  if (loading) return <div className="h-64" role="status" aria-label="正在加载流量历史"><Skeleton className="h-full w-full" /></div>
  if (error) return <div className="flex h-64 flex-col items-center justify-center gap-2"><p role="alert" className="text-sm text-danger">{error}</p>{onRetry && <Button onClick={onRetry}>重试</Button>}</div>
  if (!data.length) return <div className="flex h-64 flex-col items-center justify-center"><EmptyState>当前时间窗口暂无流量波动</EmptyState>{range !== 'live' && onRetry && <Button onClick={onRetry}>重新加载</Button>}</div>

  return <div className="min-w-0">
    <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
      <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-500" />下载</span>
      <span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-indigo-500" />上传</span>
      {allZero && <span role="status">当前时间窗口暂无流量波动</span>}
    </div>
    <div className="h-56 min-w-0 sm:h-64">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data as never}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
          <XAxis dataKey="ts" type="number" scale="time" domain={range === 'live' ? [start, end || start + 1] : ['dataMin', 'dataMax']} tickFormatter={value => new Date(Number(value) * 1000).toLocaleTimeString('zh-CN', range === 'live' ? { hour: '2-digit', minute: '2-digit', second: '2-digit' } : { hour: '2-digit', minute: '2-digit' })} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} minTickGap={42} />
          <YAxis tickFormatter={formatValue} tick={{ fontSize: 10, fill: 'var(--text-muted)' }} width={58} />
          <Tooltip labelFormatter={value => formatUnixTime(Number(value))} formatter={(value, name) => [value == null ? '—' : <span className="tabular-nums">{formatValue(Number(value))}</span>, name]} contentStyle={{ background: 'var(--chart-tooltip)', color: 'var(--chart-tooltip-text)', borderColor: 'var(--chart-tooltip-border)', borderRadius: 8 }} />
          <Area type="linear" isAnimationActive={false} connectNulls={false} dataKey={hourly ? 'downBytes' : 'downBps'} name="下载" stroke="#10b981" fill="#10b981" fillOpacity={0.12} />
          <Area type="linear" isAnimationActive={false} connectNulls={false} dataKey={hourly ? 'upBytes' : 'upBps'} name="上传" stroke="#6366f1" fill="#6366f1" fillOpacity={0.1} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  </div>
}
