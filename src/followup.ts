import { signals, names, type Signal, type Period, type Report } from './insight.ts'
import type { Entry } from './model.ts'
import { readingValue } from '../server/schema.ts'

export type InitialReading = {
  key: Signal
  value: number
  source: '手动' | '导入' | '演示'
  recorded: string
  count: number
  baseline: number | null
  low: number | null
  high: number | null
}
export type Retest = {
  id: string
  measuredAt: string
  createdAt: string
  condition: '相近条件' | '条件不同' | '不确定'
  feeling: '好一些' | '差不多' | '更不舒服' | '未填写'
  note: string
  values: Partial<Record<Signal, number>>
}
export type FollowUp = {
  id: string
  day: string
  period: Period
  startedAt: string
  initial: InitialReading[]
  unusual: boolean
  retests: Retest[]
  dueAt?: string
  closedAt?: string
  outcome?: '已完成核对' | '已寻求专业帮助' | '暂停跟踪'
}

// The reference is fixed when a user opts in. Never inject follow-up values
// into daily observations or count repeat measurements as new reference days.
export function snapshot(entry: Entry, report: Report, startedAt = new Date().toISOString()): FollowUp {
  if (report.date !== entry.date) throw new Error('首测与分析日期不一致。')
  const initial: InitialReading[] = []
  for (const key of signals) {
    const { metric, band } = report.rows[key]
    if (metric.value !== (entry[key] ?? null)) throw new Error('记录已变化，请重新分析。')
    if (metric.value === null) continue
    const { source, recorded } = entry.origins?.[key] ?? entry
    const usable = band && band.spread > 1e-9 ? band : null
    initial.push({
      key,
      value: metric.value,
      source,
      recorded,
      count: metric.count,
      baseline: metric.baseline,
      low: usable?.low ?? null,
      high: usable?.high ?? null,
    })
  }
  if (!initial.length) throw new Error('请先记录至少一项可复测指标。')
  return {
    id: crypto.randomUUID(),
    day: entry.date,
    period: report.period,
    startedAt,
    initial,
    unusual: !!report.model?.unusual,
    retests: [],
  }
}

export function compareReading(row: InitialReading, value: number | undefined) {
  if (value === undefined) return 'missing'
  if (row.low === null || row.high === null) return 'unknown'
  if (value > row.high + 1e-9) return 'high'
  if (value < row.low - 1e-9) return 'low'
  return 'inside'
}
export function orderedTests(item: FollowUp) {
  return item.retests
    .slice()
    .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt) || b.createdAt.localeCompare(a.createdAt))
}
export function compareTest(item: FollowUp, test: Retest | undefined) {
  return item.initial.map((row) => {
    const value = test?.values[row.key]
    const original = compareReading(row, row.value)
    const next = compareReading(row, value)
    const label =
      next === 'missing'
        ? '未复测'
        : next === 'unknown'
          ? '无提示线'
          : test?.condition !== '相近条件'
            ? '条件待核对'
            : next === 'inside'
              ? original === 'inside'
                ? '未越线'
                : '回到线内'
              : next === original
                ? next === 'high'
                  ? '仍偏高'
                  : '仍偏低'
                : next === 'high'
                  ? '高于提示线'
                  : '低于提示线'
    return {
      ...row,
      original,
      next,
      valueAfter: value,
      label,
      flagged: test?.condition === '相近条件' && (next === 'high' || next === 'low'),
    }
  })
}
// Include the first reading even when older retests fall outside the preview.
// Only connect neighbours that the user has marked as comparable.
export function readingSeries(item: FollowUp, key: Signal) {
  const first = item.initial.find((row) => row.key === key)
  if (!first) throw new Error('跟踪中没有此项指标。')
  const recent = orderedTests(item).slice(0, 6).reverse()
  const points = [
    {
      index: 0,
      time: item.day,
      condition: '首测',
      value: first.value as number | undefined,
      join: false,
    },
  ]
  let lastComparable = true
  for (const test of recent) {
    const value = test.values[key]
    const index = item.retests.length - recent.length + points.length
    const comparable = value !== undefined && test.condition === '相近条件'
    const join = comparable && lastComparable && points.at(-1)!.index === index - 1
    points.push({ index, time: test.measuredAt, condition: test.condition, value, join })
    lastComparable = comparable
  }
  return points
}

export function originalLabel(item: FollowUp) {
  const flags = item.initial.filter((r) => ['low', 'high'].includes(compareReading(r, r.value)))
  if (flags.length === 1) return names[flags[0].key] + '偏离'
  if (flags.length > 1) return flags.length + ' 项指标偏离'
  if (item.unusual) return '组合偏离'
  return '日常复核'
}
export function progress(item: FollowUp, now = Date.now()) {
  return item.closedAt
    ? '已结束'
    : item.dueAt && Date.parse(item.dueAt) <= now
      ? '提醒到时'
      : item.retests.length
        ? '跟踪中'
        : '待复测'
}
export function describe(item: FollowUp) {
  const latest = orderedTests(item)[0]
  if (!latest)
    return item.closedAt
      ? '结束时没有保留复测读数。'
      : '尚未复测。只需填写拿到的读数，未填写的项目会留空。'
  const rows = compareTest(item, latest)
  const missing = rows.filter((r) => r.next === 'missing').length
  const available = rows.filter((r) => r.next !== 'missing' && r.next !== 'unknown')
  const flags = rows.filter((r) => r.flagged)
  const untested = rows.filter((r) => r.next === 'unknown').length
  const mood =
    latest.feeling === '更不舒服' ? '你记录了不适加重。请及时寻求专业帮助，不要等待下一次提醒。' : ''
  let result = ''
  if (latest.condition !== '相近条件')
    result = '复测条件和首测不同或尚未确认，仅展示读数，不判断变化方向。'
  else if (available.length)
    result =
      '本次可比较 ' +
      available.length +
      ' 项，' +
      (flags.length
        ? flags.map((r) => names[r.key]).join('、') + '超出首测提示线。'
        : '均未超过首测提示线。')
  if (untested) result += untested + ' 项没有可用提示线。'
  if (missing) result += missing + ' 项未复测。'
  if (item.unusual) result += '首测的组合提示仅供回顾，未用复测值重新计算近邻模型。'
  return mood + result
}
export function addRetest(item: FollowUp, test: Retest): FollowUp {
  if (item.closedAt) throw new Error('这项跟踪已经结束。')
  if (item.retests.length >= 100) throw new Error('本项已记录 100 次复测。')
  if (item.retests.some((t) => t.id === test.id)) throw new Error('本次复测已保存。')
  const measured = Date.parse(test.measuredAt),
    created = Date.parse(test.createdAt)
  if (
    !Number.isFinite(measured) ||
    !Number.isFinite(created) ||
    measured < Date.parse(item.startedAt) ||
    measured > created ||
    created > Date.now()
  )
    throw new Error('复测时间应在开始跟踪之后，且不能晚于现在。')
  if (
    !Object.keys(test.values).length ||
    Object.keys(test.values).some((k) => !item.initial.some((row) => row.key === k))
  )
    throw new Error('请填写首测中至少一项指标。')
  for (const key of Object.keys(test.values) as Signal[]) readingValue(key, test.values[key])
  const { dueAt, ...rest } = item
  return { ...rest, retests: [...item.retests, test] }
}
export function finish(
  item: FollowUp,
  outcome: NonNullable<FollowUp['outcome']>,
  closedAt = new Date().toISOString(),
): FollowUp {
  const { dueAt, ...rest } = item
  return { ...rest, outcome, closedAt }
}
