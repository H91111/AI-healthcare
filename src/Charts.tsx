import { useId } from 'react'
import { ChevronRight, Heart, Moon, Footprints, Activity, Wind } from 'lucide-react'
import type { Day, Metric } from './engine.ts'
import { dateKey, format } from './model.ts'

export const metrics = {
  rhr: { title: '静息心率', key: 'rhr', unit: '次/分', color: '#ff646d', Icon: Heart },
  sleep: { title: '昨夜睡眠', key: 'sleep', unit: '小时', color: '#9865f4', Icon: Moon },
  steps: { title: '今日步数', key: 'steps', unit: '步', color: '#18be97', Icon: Footprints },
  hrv: { title: '心率变异性', key: 'hrv', unit: '毫秒', color: '#4c87ee', Icon: Activity },
  resp: { title: '静息呼吸频率', key: 'resp', unit: '次/分', color: '#109aa8', Icon: Wind },
} as const
export type Key = keyof typeof metrics
export const keys = Object.keys(metrics) as Key[]

export function compareText(k: Key, m: Metric) {
  if (m.value == null) return '点击添加数据'
  if (m.delta == null) return '正在积累基线'
  if (!m.delta) return '与基线持平'
  const delta = k === 'sleep' ? Math.round(m.delta * 60) : m.delta
  return (
    '较基线 ' +
    (delta > 0 ? '+' : '−') +
    Math.abs(delta).toLocaleString() +
    ' ' +
    (k === 'sleep' ? '分钟' : metrics[k].unit)
  )
}
export function Trend({
  days,
  k,
  big = false,
  count = 7,
}: {
  days: Day[]
  k: Key
  big?: boolean
  count?: number
}) {
  const id = useId()
  const entries = Array.from({ length: count }, (_, i) => dateKey(i - count + 1))
  const vals = entries.map((d) => days.find((item) => item.date === d)?.[k] ?? null)
  const present = vals.filter((v) => v != null)
  if (!present.length) return big ? <p className="empty">这段时间还没有记录</p> : null
  const color = metrics[k].color
  const low = Math.min(...present)
  const high = Math.max(...present)
  const span = Math.max(1, high - low)
  const w = big ? 500 : 172,
    h = big ? 150 : 76
  const width = (w - 12) / count
  const pad = k === 'sleep' ? width / 2 + 6 : 6
  const points = vals.map((v, i) => ({
    x: pad + (i * (w - 2 * pad)) / (count - 1),
    y:
      h -
      7 -
      (v === null
        ? 0
        : k === 'sleep'
          ? ((h - 14) * v) / Math.max(1, high)
          : h * 0.24 + ((v - low) / span) * h * 0.59),
    v,
  }))
  const groups: (typeof points)[] = []
  points.forEach((p, i) => {
    if (p.v == null) return
    if (i === 0 || points[i - 1].v == null) groups.push([])
    groups.at(-1)!.push(p)
  })
  return (
    <div className={big ? 'chart big' : 'chart'}>
      <svg
        width="100%"
        viewBox={'0 0 ' + w + ' ' + h}
        preserveAspectRatio="none"
        role="img"
        aria-label={entries.map((d, i) => d + ' ' + format(vals[i], k)).join('，')}
      >
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={color} stopOpacity={k === 'sleep' ? 0.91 : 0.38} />
            <stop offset="100%" stopColor={color} stopOpacity={k === 'sleep' ? 0.38 : 0.02} />
          </linearGradient>
        </defs>
        {big &&
          [0.2, 0.5, 0.8].map((n) => (
            <path key={n} d={'M0 ' + h * n + 'h' + w} stroke="#ecedf6" strokeDasharray="4 4" />
          ))}
        {k !== 'sleep' &&
          groups.map((g, j) => {
            const last = g.at(-1)!
            let d = 'M' + g[0].x + ' ' + g[0].y
            for (let i = 1; i < g.length; i++) {
              const a = g[i - 1],
                b = g[i],
                mid = (a.x + b.x) / 2
              d += ' C' + mid + ' ' + a.y + ' ' + mid + ' ' + b.y + ' ' + b.x + ' ' + b.y
            }
            return (
              <g key={j}>
                <path d={d + ' V' + h + ' H' + g[0].x + 'Z'} fill={'url(#' + id + ')'} />
                <path
                  d={d}
                  stroke={color}
                  vectorEffect="non-scaling-stroke"
                  strokeWidth="2.5"
                  fill="none"
                />
                <circle cx={last.x} cy={last.y} r={3.6} fill={color} />
              </g>
            )
          })}
        {points.map(({ x, y, v }, i) =>
          v === null ? null : (
            <g key={i}>
              <title>{entries[i] + ' · ' + format(v, k)}</title>
              {k === 'sleep' ? (
                <rect
                  x={x - width * 0.375}
                  y={y}
                  width={width * 0.75}
                  rx={4}
                  height={Math.max(1, h - 7 - y)}
                  fill={'url(#' + id + ')'}
                />
              ) : big ? (
                <circle cx={x} cy={y} fill={color} stroke="white" strokeWidth="1.5" r={4} />
              ) : null}
            </g>
          ),
        )}
      </svg>
      {big && (
        <div className="dates">
          {entries.map(
            (d, i) =>
              i % Math.ceil(count / 7) === 0 && <span key={d}>{d.slice(5).replace('-', '/')}</span>,
          )}
        </div>
      )}
    </div>
  )
}
export function MetricCard({
  k,
  m,
  days,
  onClick,
}: {
  k: Key
  m: Metric
  days: Day[]
  onClick: () => void
}) {
  const { title, Icon, unit, color } = metrics[k]
  const min = Math.round((m.value ?? 0) * 60)
  return (
    <button className="tile metric" onClick={onClick}>
      <div className="row metricTitle">
        <span className="iconBox" style={{ color, background: color + '1c' }}>
          <Icon size={24} fill="currentColor" strokeWidth={1.6} />
        </span>
        {title}
        <ChevronRight size={17} />
      </div>
      <div className="metricBody">
        <div>
          <div className="value">
            {m.value == null ? (
              '—'
            ) : k === 'sleep' ? (
              <>
                {Math.floor(min / 60)}
                <small>小时</small>
                {min % 60}
                <small>分</small>
              </>
            ) : (
              <>
                {m.value.toLocaleString('zh-CN')}
                <small>{unit}</small>
              </>
            )}
          </div>
          <div className="comparison">{compareText(k, m)}</div>
        </div>
        <Trend k={k} days={days} />
      </div>
    </button>
  )
}
