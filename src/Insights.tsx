import { useMemo, useState } from 'react'
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPenLine,
  Compass,
  HeartPulse,
  ClipboardList,
  Info,
  ScanHeart,
  Sparkles,
  Watch,
} from 'lucide-react'
import { dateKey, format, scale, stamp, type Entry, type Profile } from './model'
import {
  assess,
  changeText,
  explain,
  indicators,
  names,
  type Period,
  type Report,
  type Reading,
} from './insight'
import { metrics } from './Charts'
import { Wearable } from './Wearable.tsx'
import type { CheckIn } from './engine'

type Props = {
  begin: (entry: Entry, report: Report) => void
  tracking?: React.ReactNode
  watch: boolean
  profile: Profile
  demo: boolean
  today: string
  period: Period
  setPeriod: (p: Period) => void
  edit: (date: string) => void
  feel: () => void
  explore: () => void
}
const shortDate = (date: string) => date.slice(5).replace('-', '/')
const dayAt = (s: string, n: number) => dateKey(n, new Date(s + 'T12:00:00'))

function HistoryLine({ row }: { row: Reading }) {
  const { key, metric, series, band } = row
  const points = [...series, metric.value]
  const valid = points.filter((v): v is number => v !== null)
  if (!valid.length) return <span className="ir-no">暂无数据</span>
  const yMin = Math.min(...valid),
    yMax = Math.max(...valid)
  const y = (v: number) => (yMin === yMax ? 20 : 34 - (28 * (v - yMin)) / (yMax - yMin))
  const x = (i: number) => 5 + (200 * i) / series.length
  const color = metrics[key].color
  return (
    <svg
      className="ir-line"
      viewBox="0 0 210 40"
      aria-label={
        '历史趋势，按日期从左到右，末点为所选日期。' +
        points.map((v) => (v === null ? '空' : format(v, key))).join('，')
      }
      role="img"
    >
      {band && (
        <rect
          x="3"
          y={y(band.q3)}
          height={Math.max(1, y(band.q1) - y(band.q3))}
          width="204"
          rx="3"
          fill={color}
          opacity=".11"
        />
      )}
      {metric.baseline !== null && (
        <path
          d={'M3 ' + y(metric.baseline) + 'h204'}
          stroke={color}
          strokeDasharray="3 4"
          opacity=".6"
        />
      )}
      {points.map((v, i) =>
        v === null ? null : (
          <g key={i}>
            {i > 0 && points[i - 1] !== null && (
              <line
                x1={x(i - 1)}
                x2={x(i)}
                y1={y(points[i - 1]!)}
                y2={y(v)}
                stroke={color}
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            )}
            <circle
              cx={x(i)}
              cy={y(v)}
              r={i === series.length ? 4 : 1.6}
              fill={i === series.length && row.direction ? '#d85a29' : color}
            >
              <title>{format(v, key)}</title>
            </circle>
          </g>
        ),
      )}
    </svg>
  )
}

function Baselines({ report, entry, watch }: { report: Report; entry?: Entry; watch: boolean }) {
  const { rows, period, date } = report
  return (
    <section className="ir-paper ir-base">
      <div className="bar">
        <h2>个人基线</h2>
        <small>
          {shortDate(dayAt(date, -period))} 至 {shortDate(dayAt(date, -1))} · 不含分析日
        </small>
      </div>
      <div className="ir-grid ir-head">
        <span>指标</span>
        <span>分析日</span>
        <span>历史中位数</span>
        <span>变化趋势</span>
        <span>比较结果</span>
      </div>
      {indicators.map((key) => {
        const row = rows[key],
          { metric: m, band, direction } = row
        const { Icon, color } = metrics[key]
        const source = entry?.origins?.[key] ?? entry
        const status =
          m.value === null
            ? '未记录'
            : key === 'steps'
              ? '仅供参考'
              : !band
                ? '积累中'
                : band.spread < 1e-9
                  ? '历史波动小'
                  : direction === 'high'
                    ? '高于提示线'
                    : direction === 'low'
                      ? '低于提示线'
                      : '未越线'
        const v = (num: number) => format(Math.round(num * 100) / 100, key)
        return (
          <details key={key} className="ir-metric">
            <summary className="ir-grid">
              <b className="row">
                <i style={{ color, backgroundColor: color + '16' }}>
                  <Icon size={18} />
                </i>
                {names[key]}
              </b>
              <strong>{format(m.value, key)}</strong>
              <span className="ir-mid">
                {m.baseline === null ? '—' : format(m.baseline, key)}
                <small>
                  {m.count} / {period} 天
                </small>
              </span>
              <HistoryLine row={row} />
              <span className="ir-flag" data-flag={!!direction}>
                {status}
              </span>
              <ChevronDown size={16} />
            </summary>
            <div className="ir-detail">
              <b>
                {changeText(row) || '暂不能计算差值'} · 基线期有效 {m.count} 天
              </b>
              {band && (
                <p>
                  中间 50% 的记录在 {v(band.q1)} 至 {v(band.q3)} 之间。
                  {key !== 'steps' && band.spread > 1e-9 && (
                    <>
                      低于 {v(band.low)} 或高于 {v(band.high)}{' '}
                      才算单项偏离。显示值已取近似，比较使用未舍入的数值。
                    </>
                  )}
                </p>
              )}
              <p>
                {key === 'steps'
                  ? '当日步数可能仍在累积，只展示差值，不参与异常判断。'
                  : !band
                    ? '有 3 个有效日后可显示中位数，至少 7 天才计算提示线。'
                    : band.spread < 1e-9
                      ? '历史中间一半的取值相同，暂不计算提示线。'
                      : ''}
                {key === 'hrv' ? 'HRV 采用 RMSSD 口径，建议核对设备的计算方法。' : ''}
              </p>
              {m.value !== null && (
                <p>
                  {watch
                    ? key === 'sleep' || key === 'hrv'
                      ? '模拟数据 · 独立生成的前夜汇总'
                      : key === 'steps'
                        ? '模拟数据 · 最近一次收到的累计步数'
                        : '模拟数据 · 短时静息片段的中位数，仅供演示'
                    : source?.source === '演示'
                      ? '模拟日汇总'
                      : source
                        ? source.source + ' · 录入于 ' + stamp(source.recorded)
                        : ''}
                </p>
              )}
            </div>
          </details>
        )
      })}
      <p className="ir-caption">
        展开任一指标查看来源和判断依据。虚线为中位数，色带覆盖中间 50% 的历史记录，缺失日期留空。
      </p>
    </section>
  )
}

function Evidence({ report, visit }: { report: Report; visit?: (date: string) => void }) {
  const model = report.model
  const [excluded, setExcluded] = useState<string>()
  const variant = model?.comparisons.find((item) => item.key === excluded) ?? model?.comparisons[0]
  return (
    <section className="ir-paper ir-ai">
      <div className="bar">
        <h2 className="row">
          <Sparkles size={19} />
          AI 风险解释
        </h2>
        <small>本地近邻模型</small>
      </div>
      {model ? (
        <>
          <p>
            {model.unusual ? '这组指标在近期较少见。' : '这组指标与近期记录较接近。'}
            {model.score > 0 && (
              <>
                与最相似的 3 天相比，<b>{names[model.shares[0].key]}</b>对组合差异的贡献最大。
              </>
            )}
          </p>
          <div className="ir-matches">
            <small>{model.count} 个共同记录日中最相似的 3 天</small>
            {model.closest.map((d) =>
              visit ? (
                <button title={'回看 ' + d} key={d} onClick={() => visit(d)}>
                  {shortDate(d)}
                  <ChevronRight size={14} />
                </button>
              ) : (
                <span key={d}>{shortDate(d)}</span>
              ),
            )}
          </div>
          <div className="bar ir-distance">
            <b>组合距离 {model.score.toFixed(2)}</b>
            <span>提示线 {model.threshold.toFixed(2)}</span>
          </div>
          {model.score > 0 && (
            <div className="ir-share">
              {model.shares.map(({ key, share }) => (
                <i key={key} style={{ width: share * 100 + '%', background: metrics[key].color }} />
              ))}
            </div>
          )}
          <details>
            <summary>查看指标贡献与算法</summary>
            <MatchTable report={report} />
            {variant && (
              <div className="ir-sensitivity">
                <label>
                  暂时排除
                  <select
                    aria-label="排除一项复算"
                    value={variant.key}
                    onChange={(e) => setExcluded(e.target.value)}
                  >
                    {model.keys.map((k) => (
                      <option key={k} value={k}>
                        {names[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  其余 {model.keys.length - 1} 项重新比较后，组合距离为 {variant.score.toFixed(2)}
                  ，新提示线为 {variant.threshold.toFixed(2)}。
                  <b>{variant.unusual ? '组合越线' : '组合未越线'}</b>，
                  {variant.unusual === model.unusual ? '判断与原来一致。' : '判断发生变化。'}
                </p>
                <small>仅在相同的 {model.count} 个历史日上复算。原始记录和主判断保持不变。</small>
              </div>
            )}
            <p>
              模型将{model.keys.map((k) => names[k]).join('、')}按各自的历史四分位距缩放，再与近期相似的
              3 天比较。距离越大，记录组合越少见。
            </p>
            {model.score > 0 ? (
              <>
                {model.shares.map(({ key, share }) => (
                  <div key={key} className="ir-shareRow">
                    <i style={{ background: metrics[key].color }} />
                    {names[key]}
                    <b>{(share * 100).toFixed(1)}%</b>
                  </div>
                ))}
                <p>占比表示该项对总平方距离的贡献，不能换算为患病概率。取整后合计可能略有差异。</p>
              </>
            ) : (
              <p>与相似日没有数值差异，无需分配贡献。</p>
            )}
            <p>
              每个历史日都与其余日期中的 3 个近邻比较。取这些距离的上四分位数加 1.5 倍四分位距，最低设为
              1。距离超过该线时提示组合偏离。单项和组合独立判断。
            </p>
          </details>
        </>
      ) : (
        <>
          <p>
            暂不输出组合判断。至少需要两项可比较的指标，并且它们在此前 {report.period} 天里有至少 7
            天共同记录。
          </p>
          <p>没有足够的共同记录时，仅展示可用的单项比较结果，不填补缺失值。</p>
        </>
      )}
    </section>
  )
}

function MatchTable({ report }: { report: Report }) {
  const m = report.model
  if (!m) return null
  const label = { rhr: '静息心率', sleep: '睡眠', hrv: 'HRV', resp: '静息呼吸' }
  const display = (v: number, k: (typeof m.keys)[number]) =>
    k === 'sleep'
      ? Math.floor(Math.round(v * 60) / 60) +
        '时' +
        String(Math.round(v * 60) % 60).padStart(2, '0') +
        '分'
      : String(v)
  return (
    <div className="ir-comparison">
      <b>与相似日对照</b>
      <table aria-label="与最相似的三天逐项对照">
        <thead>
          <tr>
            <th>指标</th>
            <th>分析日</th>
            {m.matches.map((d) => (
              <th key={d.date}>{shortDate(d.date)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {m.keys.map((key, i) => (
            <tr key={key}>
              <th>{label[key]}</th>
              <td>{display(report.rows[key].metric.value!, key)}</td>
              {m.matches.map((d) => (
                <td key={d.date}>{display(d.values[i], key)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <small>
        日期按相似程度排列。心率和呼吸按次/分，HRV 按毫秒。仅列出本次近邻模型实际比较的指标。
      </small>
    </div>
  )
}

function Result({
  report,
  check,
  children,
  visit,
  entry,
  watch = false,
}: {
  report: Report
  check?: CheckIn
  children?: React.ReactNode
  visit?: (d: string) => void
  entry?: Entry
  watch?: boolean
}) {
  const info = explain(report, check)
  return (
    <>
      <div className="ir-duo">
        <section className={'ir-summary ir-paper' + (info.review ? ' ir-review' : '')}>
          <div className="row ir-eyebrow">
            <ScanHeart size={18} />
            {watch ? '模拟解读' : '状态解读'}
            <span /> 已比较 {report.tested.length} 项
          </div>
          <h2>{info.title}</h2>
          <p>{info.evidence}</p>
          <p>
            {info.context}
            {info.action}
          </p>
          {check && (
            <small>
              心情{scale.mood[check.mood - 1]} · 精力{scale.energy[check.energy - 1]}
              。自评用于调整建议，不改变测量值。
            </small>
          )}
          {children}
          <MatchTable report={report} />
        </section>
        <Evidence report={report} visit={visit} />
      </div>
      <div className="ir-advice">
        <Info size={16} />
        <span>
          只提示与自身记录的差异，无法诊断或排除疾病。请核对设备、测量时段和活动情况。若身体明显不适，请及时就医，紧急情况请直接联系当地急救服务。
        </span>
      </div>
      <Baselines report={report} entry={entry} watch={watch} />
      <details className="ir-help">
        <summary>如何理解提示和数据局限？</summary>
        <p>
          每项取分析日之前 {report.period} 个日历日的有效值。至少 3 天才展示中位数，至少 7
          天且有足够波动才标出单项偏离。连续偏离只看最近 3
          天，每天独立用当天之前的数据计算，缺一天就中断。
        </p>
        <p>
          单项提示采用
          <a
            target="_blank"
            href="https://www.itl.nist.gov/div898/handbook/prc/section1/prc16.htm"
            rel="noreferrer"
          >
            四分位距规则
          </a>
          。历史下四分位数减去 1.5 倍四分位距为下线，上四分位数加上 1.5
          倍四分位距为上线。模型优先使用能满足共同记录天数的最多指标。统计提示线不代表医学参考范围。
        </p>
        <p>
          不同设备和运动状态会影响读数。可查看
          <a href="https://support.apple.com/zh-cn/105002" target="_blank" rel="noreferrer">
            佩戴与测量说明
          </a>
          及
          <a
            href="https://support.google.com/googlehealth/answer/14236917?hl=en"
            target="_blank"
            rel="noreferrer"
          >
            健康指标口径
          </a>
          。分析在本机进行，未将病史、联系人或自由文本输入模型。
        </p>
      </details>
    </>
  )
}

export function Insights({
  begin,
  tracking,
  watch,
  profile,
  demo,
  today,
  period,
  setPeriod,
  feel,
  edit,
  explore,
}: Props) {
  const [selected, select] = useState<string>()
  const day = selected ?? today
  const report = useMemo(() => assess(profile.days, day, period), [profile.days, day, period])
  const check = profile.moods.findLast((item) => item.day === day)
  const entry = profile.days.find((row) => row.date === day)
  const following = profile.followUps?.some((item) => item.day === day && !item.closedAt)
  const last = profile.days.at(-1)?.date
  const [devicePeriod, deviceSet] = useState<Period>(14)
  const activePeriod = watch ? devicePeriod : period
  const pick = watch ? deviceSet : setPeriod
  const visit = (d: string) => {
    select(d === today ? undefined : d)
    window.scrollTo(0, 0)
  }
  return (
    <div className="ir">
      <div className="bar ir-top">
        <h1>状态分析</h1>
        <div className="ir-switch">
          <a href="#insights" aria-current={!watch && !tracking ? 'page' : undefined}>
            <HeartPulse size={17} />
            日常分析
          </a>
          <a href="#tracking" aria-current={tracking ? 'page' : undefined}>
            <ClipboardList size={17} />
            复测跟踪
          </a>
          <a href="#watch" aria-current={watch ? 'page' : undefined}>
            <Watch size={17} />
            模拟手表
          </a>
        </div>
      </div>
      {tracking ?? (
        <>
          <div className="bar ir-tools">
            {watch ? (
              <span className="ir-tag">
                <span />
                合成数据 · 不写入个人档案
              </span>
            ) : (
              <div className="row ir-day">
                <button
                  className="iconButton"
                  aria-label="前一天"
                  disabled={day <= '2000-01-01'}
                  onClick={() => visit(dayAt(day, -1))}
                >
                  <ChevronLeft size={18} />
                </button>
                <input
                  type="date"
                  min="2000-01-01"
                  max={today}
                  value={day}
                  aria-label="分析日期"
                  onChange={(e) => {
                    if (e.target.value && e.currentTarget.validity.valid) select(e.target.value)
                  }}
                />
                <button
                  className="iconButton"
                  aria-label="后一天"
                  disabled={day >= today}
                  onClick={() => visit(dayAt(day, 1))}
                >
                  <ChevronRight size={18} />
                </button>
                {day !== today ? (
                  <button className="ir-today" onClick={() => visit(today)}>
                    回今天
                  </button>
                ) : null}
                {demo && <span className="ir-tag">演示数据</span>}
              </div>
            )}
            <div className="row ir-period">
              <CalendarDays size={16} />
              基线窗口
              {([14, 28] as const).map((n) => (
                <button key={n} onClick={() => pick(n)} aria-pressed={activePeriod === n}>
                  {n} 天
                </button>
              ))}
            </div>
          </div>
          {watch ? (
            <Wearable today={today} period={devicePeriod}>
              {(r, feeling) => <Result report={r} check={feeling} watch />}
            </Wearable>
          ) : (
            <Result report={report} entry={entry} check={check} visit={visit}>
              <div className="row ir-actions">
                {entry && report.observed.length > 0 && (
                  <button className="primary" onClick={() => begin(entry, report)}>
                    <ClipboardList size={16} />
                    {following ? '查看跟踪' : '开始跟踪'}
                  </button>
                )}
                <button
                  className={entry && report.observed.length ? 'secondary' : 'primary'}
                  onClick={() => edit(day)}
                >
                  <ClipboardPenLine size={16} />
                  {entry ? '核对数据' : '录入数据'}
                </button>
                {day === today && (
                  <button className="secondary" onClick={feel}>
                    {check ? '更新感受' : '记录感受'}
                  </button>
                )}
                {!entry && last && last !== day ? (
                  <button className="ir-today" onClick={() => visit(last)}>
                    最近记录
                    <ArrowRight size={15} />
                  </button>
                ) : (
                  day === today && (
                    <button className="ir-today" onClick={explore}>
                      <Compass size={15} />
                      轻松活动
                    </button>
                  )
                )}
              </div>
            </Result>
          )}
        </>
      )}
    </div>
  )
}
