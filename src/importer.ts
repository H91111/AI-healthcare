import Papa from 'papaparse'
import { dailyDecimal, validateProfile } from '../server/schema.ts'
import { dateKey, keepOrigins, now, type Entry, type Profile } from './model.ts'

export const maxBytes = 4 * 1024 * 1024
const limit = 10_000
export const headers = [
  '日期',
  '静息心率',
  '睡眠时长',
  '步数',
  'HRV（RMSSD 毫秒）',
  '静息呼吸频率（次/分）',
]
const keys = ['rhr', 'sleep', 'steps', 'hrv', 'resp'] as const
const aliases = [
  ['日期', '记录日期', 'date'],
  ['静息心率', '静息心率(次/分)', 'rhr', 'resting_heart_rate'],
  ['睡眠时长', '睡眠时长(小时)', '睡眠(小时)', '睡眠', 'sleep', 'sleep_hours'],
  ['步数', '当天步数', 'steps'],
  [
    'hrv',
    'hrv_ms',
    'hrv_rmssd_ms',
    'hrv_rmssd',
    'rmssd',
    'rmssd_ms',
    'hrv(ms)',
    'hrv(毫秒)',
    'hrv(rmssd)',
    'hrv(rmssdms)',
    'hrv(rmssd毫秒)',
    '心率变异性',
    '心率变异性(毫秒)',
    '心率变异性(rmssd)',
    '心率变异性(rmssd毫秒)',
  ],
  [
    'resp',
    'resp_bpm',
    'respiratory_rate',
    'resting_respiratory_rate',
    '呼吸频率',
    '呼吸频率(次/分)',
    '静息呼吸频率',
    '静息呼吸频率(次/分)',
  ],
]

export type CSVData = { entries: Entry[]; duplicates: number }
export type ConflictRule = 'skip' | 'merge'
export type Preview = ReturnType<typeof planCSV>

function asDate(text: string) {
  const parts = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(text)
  if (parts) {
    const day = parts[1] + '-' + parts[2].padStart(2, '0') + '-' + parts[3].padStart(2, '0')
    const parsed = new Date(day + 'T00:00:00Z')
    if (
      Number.isFinite(+parsed) &&
      parsed.toISOString().slice(0, 10) === day &&
      day >= '2000-01-01' &&
      day <= dateKey()
    )
      return day
  }
  throw new Error('日期须为 2000 年至今天的有效日期，如 2025-01-15。')
}

function numberCell(text: string, min: number, max: number, label: string) {
  if (!text) return null
  const value = Number(text)
  if (!/^\d+$/.test(text) || value < min || value > max)
    throw new Error(label + '应为 ' + min + ' 至 ' + max + ' 的整数。')
  return value
}

function parseSleep(text: string) {
  if (!text) return null
  const parts = /^(\d{1,2}):([0-5]\d)$/.exec(text)
  const hours = parts
    ? Number(parts[1]) + Number(parts[2]) / 60
    : /^\d+(\.\d+)?$/.test(text)
      ? Number(text)
      : NaN
  if (!Number.isFinite(hours) || hours > 24)
    throw new Error('睡眠时长应为 0 至 24 小时，可填 7.5 或 07:30。')
  return Math.round(hours * 60) / 60
}

export function parseCSV(text: string): CSVData {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
  if (lines.length > limit * 2 + 2 || lines.some((line) => line.length > 1024))
    throw new Error('文件行数过多或单行过长，请按模板精简后重试。')
  const rows = Papa.parse<string[]>(lines.join('\n'), { delimiter: ',', newline: '\n' })
  if (rows.errors.length) throw new Error('CSV 引号或分隔符有误，请检查后重试。')
  const header = rows.data[0] ?? []
  const columns = header.map((s) => {
    const normalized = s.toLowerCase().replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')')
    return aliases.findIndex((group) => group.includes(normalized))
  })
  if (columns.includes(-1))
    throw new Error(
      '发现不支持的列「' + header[columns.indexOf(-1)].slice(0, 25) + '」。请按模板调整表头。',
    )
  if (!columns.includes(0) || columns.length < 2) throw new Error('表头需要日期列和至少一项身体数据。')
  if (new Set(columns).size !== columns.length) throw new Error('表头包含重复列，请每项只保留一列。')
  const recorded = now()
  const map = new Map<string, Entry>()
  let duplicates = 0
  for (let i = 1; i < rows.data.length; i++) {
    const row = rows.data[i]
    if (row.every((s) => !s.trim())) continue
    try {
      if (row.length !== columns.length) throw new Error('列数与表头不一致，空白项也需要保留分隔符。')
      const cell = (col: number) => row[columns.indexOf(col)]?.trim() ?? ''
      const date = asDate(cell(0))
      const item: Entry = {
        date,
        recorded,
        source: '导入',
        rhr: numberCell(cell(1), 1, 400, '静息心率'),
        sleep: parseSleep(cell(2)),
        steps: numberCell(cell(3), 0, 500000, '步数'),
      }
      for (const key of ['hrv', 'resp'] as const) {
        const raw = cell(keys.indexOf(key) + 1)
        if (!raw) continue
        if (!/^\d+(\.\d)?$/.test(raw))
          throw new Error(headers[keys.indexOf(key) + 1] + '请填数字，最多保留 1 位小数。')
        item[key] = dailyDecimal(key, Number(raw))
      }
      if (keys.every((k) => item[k] == null)) throw new Error('至少需要一项身体数据。')
      const prev = map.get(date)
      if (prev) {
        duplicates++
        for (const k of keys) {
          if (item[k] != null && prev[k] != null && item[k] !== prev[k])
            throw new Error(
              date + ' 的' + headers[keys.indexOf(k) + 1] + '与文件内另一条记录冲突，请核对。',
            )
          if (item[k] == null && prev[k] != null) item[k] = prev[k]
        }
      }
      map.set(date, item)
      if (map.size > limit) throw new Error('日期超过 10,000 天。')
    } catch (error) {
      throw new Error(
        '第 ' + (i + 1) + ' 行 · ' + (error instanceof Error ? error.message : '数据有误。'),
      )
    }
  }
  if (!map.size) throw new Error('文件中没有身体数据，请填写模板后再导入。')
  return { entries: Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date)), duplicates }
}

export function planCSV(current: Entry[], data: CSVData, rule: ConflictRule) {
  const map = new Map(current.map((entry) => [entry.date, entry]))
  const actions = data.entries.map((entry) => {
    const old = map.get(entry.date)
    if (old && (rule === 'skip' || keys.every((k) => entry[k] == null || entry[k] === old[k])))
      return { entry, action: '跳过' }
    const merged = { ...entry }
    if (old) {
      for (const k of keys) {
        if (merged[k] == null && old[k] != null) merged[k] = old[k]
      }
    }
    const result = keepOrigins(merged, old)
    map.set(entry.date, result)
    return { entry: result, action: old ? '更新' : '新增' }
  })
  const added = map.size - current.length
  const updated = actions.filter((x) => x.action === '更新').length
  return {
    added,
    updated,
    skipped: actions.length - added - updated,
    overlap: actions.length - added,
    tooMany: map.size > limit,
    actions,
    days: Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date)),
  }
}

export function parseBackup(text: string): Profile {
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('无法解析 JSON，请使用知痛拾趣或旧版知微守护导出的完整备份文件。')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('文件不是有效的个人档案备份。')
  const { mode, version, exportedAt, ...profile } = data as Record<string, unknown>
  if (mode !== 'personal') throw new Error('仅支持个人模式的备份，不能恢复演示档案。')
  if (
    version !== undefined &&
    (typeof version !== 'number' || ![2, 3, 4, 5, 6, 7, 8, 9].includes(version))
  )
    throw new Error('暂不支持此备份版本，请使用 v0.1 至 v0.9 的个人备份。')
  const restored = validateProfile(profile)
  if (
    version !== 9 &&
    restored.journey?.episodes.some((row) => row.skipLearning || row.snapshot?.policy === 'adaptive-v3')
  )
    throw new Error('旧版备份不能包含持续学习记录或同场对照。')
  if (
    version !== 9 &&
    version !== 8 &&
    restored.journey?.episodes.some((row) => row.answers?.impact || row.snapshot?.policy)
  )
    throw new Error('旧版备份不能包含新版顾虑影响追问或候选策略。')
  if (restored.journey?.study) {
    if (version !== 7 && version !== 8 && version !== 9)
      throw new Error('旧版备份不能包含试用设置或试用答卷。')
    // A backup can predate withdrawal. Restoration must not silently opt the user back in.
    restored.journey.study.paused = true
  }
  return restored
}

export function dailyCSV(days: Entry[]): string {
  const rows = days.map((d) => {
    const minutes = d.sleep == null ? null : Math.round(d.sleep * 60)
    const sleep =
      minutes == null ? '' : Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
    return [d.date, d.rhr ?? '', sleep, d.steps ?? '', d.hrv ?? '', d.resp ?? '']
  })
  return '\uFEFF' + Papa.unparse([headers, ...rows], { newline: '\r\n' }) + '\r\n'
}
