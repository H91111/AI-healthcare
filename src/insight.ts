import type { Day, Metric, CheckIn } from './engine.ts'

export const signals = ['rhr', 'sleep', 'hrv', 'resp'] as const
export const indicators = [...signals, 'steps'] as const
export type Signal = (typeof signals)[number]
export type Indicator = (typeof indicators)[number]
export type Period = 14 | 28
export const names = {
  rhr: '静息心率',
  sleep: '睡眠时长',
  steps: '步数',
  hrv: '心率变异性',
  resp: '静息呼吸频率',
}
const limits = { rhr: 400, sleep: 24, steps: 500000, hrv: 1000, resp: 150 }
const dayTime = 86400000
function dateNumber(s: string) {
  const t = Date.parse(s + 'T00:00:00Z')
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s ? t : NaN
}
function read(day: Day | undefined, key: Indicator) {
  const v = day?.[key]
  const min = key === 'steps' || key === 'sleep' ? 0 : key === 'rhr' ? 1 : 0.1
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > limits[key]) return null
  if ((key === 'steps' || key === 'rhr') && !Number.isInteger(v)) return null
  return v
}
function quantile(sorted: number[], fraction: number) {
  const i = (sorted.length - 1) * fraction,
    lo = Math.floor(i)
  return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo)
}
function profile(history: (Day | undefined)[], key: Indicator) {
  const values = history
    .map((d) => read(d, key))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b)
  const count = values.length
  if (count < 3) return { count, baseline: null, band: null }
  const baseline = quantile(values, 0.5)
  const q1 = quantile(values, 0.25),
    q3 = quantile(values, 0.75),
    spread = q3 - q1
  const band = count < 7 ? null : { q1, q3, spread, low: q1 - 1.5 * spread, high: q3 + 1.5 * spread }
  return { count, baseline, band }
}
function flag(key: Indicator, value: number | null, band: ReturnType<typeof profile>['band']) {
  if (key === 'steps' || value === null || !band || band.spread <= 1e-9) return null
  return value > band.high + 1e-9 ? ('high' as const) : value < band.low - 1e-9 ? ('low' as const) : null
}
function evaluate(history: (Day | undefined)[], key: Indicator, period: Period) {
  const value = read(history[0], key)
  const { count, baseline, band } = profile(history.slice(1, period + 1), key)
  const normalize = (v: number) =>
    key === 'sleep' ? Math.round(v * 60) / 60 : Math.round(v * 100) / 100
  const metric: Metric = {
    count,
    value,
    baseline: baseline === null ? null : normalize(baseline),
    delta: value === null || baseline === null ? null : normalize(value - normalize(baseline)),
  }
  const direction = flag(key, value, band)
  // A missing day breaks a run. Each historical day gets its own strictly earlier reference.
  let streak = 0
  if (direction) {
    streak = 1
    for (let i = 1; i < 3; i++) {
      const prior = profile(history.slice(i + 1, i + 1 + period), key)
      if (flag(key, read(history[i], key), prior.band) !== direction) break
      streak++
    }
  }
  return {
    key,
    metric,
    band,
    direction,
    streak,
    series: history
      .slice(1, period + 1)
      .reverse()
      .map((d) => read(d, key)),
  }
}
export type Reading = ReturnType<typeof evaluate>
type Rows = Record<Indicator, Reading>

// k-nearest neighbours on same-person historical days. Require an actual
// intersection of dates; independently observed values never form a synthetic row.
function neighbors(rows: Rows, history: (Day | undefined)[]) {
  const candidates = signals.filter(
    (k) => rows[k].metric.value !== null && (rows[k].band?.spread ?? 0) > 1e-9,
  )
  let keys: Signal[] = [],
    dates: Day[] = []
  for (let mask = 1; mask < 1 << candidates.length; mask++) {
    const subset = candidates.filter((_, i) => mask & (1 << i))
    if (subset.length < 2 || subset.length < keys.length) continue
    const full = history.filter((day): day is Day => !!day && subset.every((k) => read(day, k) !== null))
    if (full.length >= 7 && (subset.length > keys.length || full.length > dates.length)) {
      keys = subset
      dates = full
    }
  }
  if (!keys.length) return null
  const model = fitNeighborhood(rows, dates, keys)
  // Use the same complete days when omitting one feature. Both the chosen
  // neighbours and the distance threshold are recomputed for the remaining set.
  const comparisons =
    keys.length < 3
      ? []
      : model.shares.map(({ key }) => {
          const { score, threshold, unusual } = fitNeighborhood(
            rows,
            dates,
            keys.filter((k) => k !== key),
          )
          return { key, score, threshold, unusual }
        })
  const matches = model.closest.map((date) => {
    const day = dates.find((d) => d.date === date)!
    return { date, values: keys.map((key) => day[key]!) }
  })
  return { ...model, comparisons, matches }
}
function fitNeighborhood(rows: Rows, dates: Day[], keys: Signal[]) {
  const k = 3
  // Use the same historical IQR scales for the query and all reference distances.
  function nearest(point: number[], exclude = -1) {
    const distances = dates
      .flatMap((day, index) => {
        if (index === exclude) return []
        const squares = keys.map((key, i) => ((point[i] - day[key]!) / rows[key].band!.spread) ** 2)
        return [{ date: day.date, squares, sum: squares.reduce((a, b) => a + b, 0) }]
      })
      .sort((a, b) => a.sum - b.sum || b.date.localeCompare(a.date))
      .slice(0, k)
    const totals = keys.map((_, i) => distances.reduce((s, item) => s + item.squares[i], 0))
    const total = totals.reduce((a, b) => a + b, 0)
    return {
      score: Math.sqrt(total / (keys.length * k)),
      closest: distances.map((d) => d.date),
      shares: keys
        .map((key, i) => ({ key, share: total ? totals[i] / total : 0 }))
        .sort((a, b) => b.share - a.share),
    }
  }
  const reference = dates
    .map(
      (day, i) =>
        nearest(
          keys.map((key) => day[key]!),
          i,
        ).score,
    )
    .sort((a, b) => a - b)
  const high = quantile(reference, 0.75)
  const threshold = Math.max(1, high + 1.5 * (high - quantile(reference, 0.25)))
  const result = nearest(keys.map((key) => rows[key].metric.value!))
  return { ...result, threshold, keys, count: dates.length, unusual: result.score > threshold + 1e-9 }
}
export function assess(days: Day[], target?: string, period: Period = 14) {
  const end = target === undefined ? undefined : dateNumber(target)
  const calendar = new Map<number, Day>()
  let latest = -Infinity
  for (const day of days) {
    const t = dateNumber(day.date)
    if (!Number.isFinite(t) || (end !== undefined && (t > end || t < end - (period + 2) * dayTime)))
      continue
    latest = Math.max(latest, t)
    calendar.set(t, day)
  }
  const time = end ?? latest
  const history = Array.from({ length: period + 3 }, (_, i) => calendar.get(time - dayTime * i))
  const rows = Object.fromEntries(indicators.map((key) => [key, evaluate(history, key, period)])) as Rows
  const model = neighbors(rows, history.slice(1, period + 1))
  const flags = signals.filter((k) => rows[k].direction)
  const tested = signals.filter(
    (k) => rows[k].metric.value !== null && (rows[k].band?.spread ?? 0) > 1e-9,
  )
  const recurring = flags.filter((k) => rows[k].streak >= 2)
  const observed = signals.filter((k) => rows[k].metric.value !== null)
  const level =
    flags.length >= 2
      ? 'multiple'
      : recurring.length
        ? 'repeat'
        : flags.length
          ? 'single'
          : model?.unusual
            ? 'pattern'
            : !observed.length
              ? 'empty'
              : !tested.length
                ? 'learning'
                : 'usual'
  return {
    date: Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : '',
    period,
    rows,
    model,
    flags,
    tested,
    recurring,
    observed,
    level,
  }
}
export type Report = ReturnType<typeof assess>
export function changeText(row: Reading) {
  const {
    key,
    metric: { delta },
  } = row
  if (delta === null) return ''
  const amount = key === 'sleep' ? Math.abs(Math.round(delta * 60)) : Math.abs(delta)
  const unit = key === 'sleep' ? '分钟' : key === 'hrv' ? '毫秒' : key === 'steps' ? '步' : '次/分'
  const direction =
    key === 'sleep' || key === 'steps' ? (delta > 0 ? '多' : '少') : delta > 0 ? '高' : '低'
  return names[key] + (amount === 0 ? '与基线持平' : direction + ' ' + amount + ' ' + unit)
}
export function explain(report: Report, check?: CheckIn) {
  const { level, rows, flags, model, recurring, tested, observed } = report
  const title = {
    multiple: flags.length + ' 项指标同时偏离基线',
    repeat: '同一指标连续偏离',
    single: '有 1 项读数值得复核',
    pattern: '这一天的指标组合比较少见',
    usual: '已比较的指标未见明显偏离',
    empty: '还没有可比较的读数',
    learning: '还在建立个人基线',
  }[level]
  const review = !!flags.length || !!model?.unusual
  let evidence = ''
  if (flags.length) evidence = flags.map((k) => changeText(rows[k])).join('，') + '。'
  else if (model?.unusual) evidence = '单项都没越过提示线，但这组数值与以往相近的几天差异较大。'
  else if (!observed.length) evidence = '可以先补充静息心率、睡眠、心率变异性或呼吸频率。步数仅供回顾。'
  else if (!tested.length)
    evidence = observed.some((k) => rows[k].metric.count >= 7)
      ? '历史读数过于集中或样本不足，暂不标记偏离。'
      : '每项积累 3 天记录可看中位数，有 7 天且读数有波动时才提示偏离。'
  else {
    const differences = tested.filter((k) => rows[k].metric.delta !== 0).slice(0, 2)
    evidence = differences.length
      ? '与个人基线相比，' + differences.map((k) => changeText(rows[k])).join('，') + '。'
      : '参与比较的读数均与个人基线持平。'
    if (tested.length < 4) evidence += '未测或基线不足的指标未参与判断。'
  }
  if (recurring.length)
    evidence +=
      recurring
        .map(
          (k) =>
            names[k] +
            '连续 ' +
            rows[k].streak +
            ' 天' +
            (rows[k].direction === 'high' ? '偏高' : '偏低'),
        )
        .join('，') + '。'
  const context = check
    ? check.energy <= 2
      ? '你记录了精力不足。'
      : check.mood <= 2
        ? '你记录了心情低落。'
        : ''
    : ''
  const primary = flags[0] ?? model?.shares[0].key
  const verify =
    primary === 'sleep'
      ? '先核对入睡和醒来的时间，看看有没有漏记。'
      : primary === 'hrv'
        ? '请确认这几次 HRV 都采用 RMSSD，且测量时段一致。'
        : '先确认记录来自静息时段，核对佩戴情况和测量时间。'
  const action = review
    ? verify + (recurring.length ? '可留存这几天的记录和实际感受，供就医时参考。' : '')
    : check && (check.energy <= 2 || check.mood <= 2)
      ? '给自己留几分钟，可以选一项安静的活动。'
      : check
        ? '想放松一下时，可以挑一项感兴趣的小活动。'
        : observed.length
          ? '记录实际感受，方便下次比较。'
          : '按自己的节奏开始记录。'
  return { title, evidence, action, context, review }
}
