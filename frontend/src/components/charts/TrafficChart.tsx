import { useEffect, useId, useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button, EmptyState, Skeleton } from '../ui'
import { formatBytes, formatSpeed, formatUnixTime } from '../../lib/format'
import { useLiveStore } from '../../stores/useLiveStore'

type Range = 'live' | '1h' | '24h' | '7d' | '30d'
type Point = { ts: number; upBps?: number | null; downBps?: number | null; upBytes?: number | null; downBytes?: number | null; memInuse?: number | null }
const liveTime = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const shortTime = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' })
const longTime = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' })
const axisTick = { fontSize: 11, fill: 'var(--text-muted)' }

export default function TrafficChart({ range, points, loading = false, error = null, onRetry }: {
  range: Range
  points: Point[]
  loading?: boolean
  error?: string | null
  onRetry?: () => void
}) {
  const chartId = useId()
  const downloadFill = `${chartId}-download`
  const uploadFill = `${chartId}-upload`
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
  const timeFormat = range === 'live' ? liveTime : hourly ? longTime : shortTime
  const start = data[0]?.ts ?? 0
  const end = data.at(-1)?.ts ?? 0

  if (loading) return <div className="h-64" role="status" aria-label="正在加载流量历史"><Skeleton className="h-full w-full" /></div>
  if (error) return <div className="flex h-64 flex-col items-center justify-center gap-2"><p role="alert" className="text-sm text-danger">{error}</p>{onRetry && <Button onClick={onRetry}>重试</Button>}</div>
  if (!data.length) return <div className="flex h-64 flex-col items-center justify-center"><EmptyState>当前时间窗口暂无流量波动</EmptyState>{range !== 'live' && onRetry && <Button onClick={onRetry}>重新加载</Button>}</div>

  return <div className="min-w-0">
    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
      <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-3 rounded-full bg-[var(--chart-download)]" />下载</span>
      <span className="inline-flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-3 rounded-full bg-[var(--chart-upload)]" />上传</span>
      {allZero && <span role="status">当前时间窗口暂无流量波动</span>}
    </div>
    <div className="h-56 min-w-0 sm:h-68">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data as never} margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={downloadFill} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-download)" stopOpacity={0.24} />
              <stop offset="100%" stopColor="var(--chart-download)" stopOpacity={0.03} />
            </linearGradient>
            <linearGradient id={uploadFill} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-upload)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--chart-upload)" stopOpacity={0.03} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="ts" type="number" scale="time" domain={range === 'live' ? [start, end || start + 1] : ['dataMin', 'dataMax']} tickFormatter={value => timeFormat.format(Number(value) * 1000)} tick={axisTick} tickLine={false} axisLine={{ stroke: 'var(--chart-grid)' }} tickMargin={10} minTickGap={30} />
          <YAxis tickFormatter={value => formatValue(Number(value)).replace(' ', '\u00a0')} tick={axisTick} tickLine={false} axisLine={false} tickMargin={8} width={72} />
          <Tooltip labelFormatter={value => formatUnixTime(Number(value))} formatter={(value, name) => [value == null ? '—' : <span className="tabular-nums">{formatValue(Number(value))}</span>, name]} cursor={{ stroke: 'var(--border)', strokeDasharray: '3 3' }} contentStyle={{ background: 'var(--chart-tooltip)', color: 'var(--chart-tooltip-text)', borderColor: 'var(--chart-tooltip-border)', borderRadius: 12 }} />
          <Area type="monotoneX" strokeLinejoin="round" strokeWidth={1.75} isAnimationActive={false} connectNulls={false} dataKey={hourly ? 'downBytes' : 'downBps'} name="下载" stroke="var(--chart-download)" fill={`url(#${downloadFill})`} fillOpacity={1} />
          <Area type="monotoneX" strokeLinejoin="round" strokeWidth={1.75} isAnimationActive={false} connectNulls={false} dataKey={hourly ? 'upBytes' : 'upBps'} name="上传" stroke="var(--chart-upload)" fill={`url(#${uploadFill})`} fillOpacity={1} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  </div>
}
