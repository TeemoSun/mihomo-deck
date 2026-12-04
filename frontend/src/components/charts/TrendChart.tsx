import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button, EmptyState, Skeleton } from '../ui'

export interface TrendSeries { key: string; name: string; color?: string; kind?: 'line' | 'area' }
export default function TrendChart({ items, xKey, formatX, series, formatY, loading = false, error = null, onRetry, height = 208, ariaLabel = '趋势图' }: {
  items: object[]
  xKey: string
  formatX?: (value: unknown) => string
  series: TrendSeries[]
  formatY: (value: number) => string
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  height?: number
  /** Accessible summary of what the chart shows (SVG charts are opaque to screen readers). */
  ariaLabel?: string
}) {
  if (loading) return <div role="status" aria-label="正在加载历史记录" style={{ height }}><Skeleton className="h-full w-full" /></div>
  if (error) return <div className="flex flex-col items-center justify-center gap-2" style={{ height }}><p role="alert" className="text-sm text-danger">{error}</p>{onRetry && <Button onClick={onRetry}>重试</Button>}</div>
  if (!items.length) return <div style={{ height }}><EmptyState>暂无历史记录</EmptyState></div>

  const hasArea = series.some(item => item.kind === 'area')
  const Chart = hasArea ? AreaChart : LineChart
  return <div className="min-w-0" style={{ height }} role="img" aria-label={ariaLabel}>
    <ResponsiveContainer width="100%" height="100%">
      <Chart data={items as never}>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis dataKey={xKey as never} tickFormatter={formatX} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} tickLine={false} axisLine={{ stroke: 'var(--chart-grid)' }} tickMargin={8} minTickGap={28} />
        <YAxis tickFormatter={value => formatY(Number(value)).replace(' ', '\u00a0')} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} tickLine={false} axisLine={false} tickMargin={8} width={72} />
        <Tooltip labelFormatter={formatX} formatter={(value, name) => [value == null ? '—' : <span className="tabular-nums">{formatY(Number(value))}</span>, name]} contentStyle={{ background: 'var(--chart-tooltip)', color: 'var(--chart-tooltip-text)', borderColor: 'var(--chart-tooltip-border)', borderRadius: 12 }} />
        {series.map(item => item.kind === 'area'
          ? <Area key={item.key} type="monotone" dataKey={item.key as never} name={item.name} stroke={item.color || 'var(--accent)'} fill={item.color || 'var(--accent)'} fillOpacity={0.12} isAnimationActive={false} />
          : <Line key={item.key} type="monotone" dataKey={item.key as never} name={item.name} stroke={item.color || 'var(--accent)'} dot={false} isAnimationActive={false} />)}
      </Chart>
    </ResponsiveContainer>
  </div>
}
