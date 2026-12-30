import { useState } from 'react'
import { ChartNoAxesCombined } from 'lucide-react'
import { readingSeries, type FollowUp } from './followup'
import { names, type Signal } from './insight'
import { format } from './model'
import './trackingTrend.css'

export function TrackingTrend({ item }: { item: FollowUp }) {
  const [key, setKey] = useState<Signal>(
    () =>
      item.initial.find(({ key }) => item.retests.some((t) => t.values[key] != null))?.key ??
      item.initial[0].key,
  )
  const [focus, inspect] = useState<number>()
  const points = readingSeries(item, key)
  const selected = points.find((p) => p.index === focus) ?? points.at(-1)!
  const unit = key === 'sleep' ? '分钟' : key === 'hrv' ? '毫秒' : '次/分'
  const values = points.flatMap((p) => (p.value === undefined ? [] : [p.value]))
  const lo = Math.min(...values),
    hi = Math.max(...values)
  const middle = (lo + hi) / 2
  const range = Math.max(hi - lo, middle * 0.15, key === 'sleep' ? 1 / 60 : 1)
  const y = (value: number) => 62 - ((value - middle) / range) * 60
  const x = (i: number) => (100 * (i + 0.5)) / points.length
  const label = (index: number) => (index === 0 ? '首测' : '第 ' + index + ' 次')
  return (
    <section className="ft-trend" aria-label="历次读数">
      <div className="bar">
        <h3 className="row">
          <ChartNoAxesCombined size={18} />
          历次读数
        </h3>
        <select aria-label="查看复测指标" value={key} onChange={(e) => setKey(e.target.value as Signal)}>
          {item.initial.map((r) => (
            <option value={r.key} key={r.key}>
              {names[r.key]}
            </option>
          ))}
        </select>
      </div>
      <small>
        首测与最近 {points.length - 1} 次复测 · {unit} · 横轴按测量顺序排列
      </small>
      <div className="ft-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {points.map(
            (p, i) =>
              p.join && (
                <line
                  key={p.index}
                  x1={x(i - 1)}
                  y1={y(points[i - 1].value!)}
                  x2={x(i)}
                  y2={y(p.value!)}
                  stroke="currentColor"
                  vectorEffect="non-scaling-stroke"
                  strokeWidth="2"
                />
              ),
          )}
        </svg>
        {points.map((p) => (
          <button
            key={p.index}
            type="button"
            aria-label={
              label(p.index) +
              ' · ' +
              (p.value == null ? '未复测' : format(p.value, key)) +
              ' · ' +
              p.condition
            }
            aria-pressed={p.index === selected.index}
            onClick={() => inspect(p.index)}
          >
            {p.value === undefined ? (
              <span className="ft-absent">—</span>
            ) : (
              <span
                className="ft-dot"
                style={{ top: y(p.value) + '%' }}
                data-hollow={p.index > 0 && p.condition !== '相近条件'}
              >
                <b>{key === 'sleep' ? Math.round(p.value * 60) : p.value}</b>
              </span>
            )}
            <span className="ft-number">{p.index || '首测'}</span>
          </button>
        ))}
      </div>
      <p aria-live="polite">
        <b>
          {label(selected.index)} · {selected.value == null ? '未复测' : format(selected.value, key)}
        </b>
        <span>
          {selected.index
            ? new Date(selected.time).toLocaleString('zh-CN', { hour12: false }) +
              ' · ' +
              selected.condition
            : selected.time}
        </span>
      </p>
      <small>
        点选读数可查看时间。空心点表示条件不同或不确定，短横线表示未复测。仅连接条件相近的相邻读数。
      </small>
    </section>
  )
}
