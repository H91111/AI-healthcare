// One validation boundary for restored files and HTTP writes. Only type imports
// so the packaged SQLite service can run with the Node runtime alone.
import type { Profile, HealthInfo, Entry } from '../src/model.ts'
import type { FollowUp, InitialReading, Retest } from '../src/followup.ts'

export function createProfile(): Profile {
  return {
    name: '朋友',
    health: {},
    days: [],
    moods: [],
    feedback: [],
    events: [],
    auto: true,
    personalize: true,
  }
}
function requireThat(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
function obj(x: unknown, label: string) {
  requireThat(x && typeof x === 'object' && !Array.isArray(x), label + '格式不正确')
  return x as Record<string, unknown>
}
function list(x: unknown, label: string, limit = 10000) {
  requireThat(Array.isArray(x) && x.length <= limit, label + '应为数组，最多 ' + limit + ' 项')
  return x as unknown[]
}
function text(x: unknown, label: string, max: number, allowEmpty = false) {
  requireThat(
    typeof x === 'string' && x.length <= max && (allowEmpty || x.trim().length > 0),
    label + '需填写且不超过 ' + max + ' 个字符',
  )
  return x.trim()
}
function range(x: unknown, label: string, min: number, max: number, integer = false) {
  requireThat(
    typeof x === 'number' &&
      Number.isFinite(x) &&
      x >= min &&
      x <= max &&
      (!integer || Number.isInteger(x)),
    label + '应为 ' + min + ' 至 ' + max + ' 的' + (integer ? '整数' : '数值'),
  )
  return x
}
export function dailyDecimal(key: 'hrv' | 'resp', raw: unknown) {
  const label = key === 'hrv' ? 'HRV（RMSSD 毫秒）' : '静息呼吸频率（次/分）'
  const value = range(raw, label, 0.1, key === 'hrv' ? 1000 : 150)
  requireThat(Number.isInteger(value * 10), label + '最多保留 1 位小数')
  return value
}
function oneOf<T extends string>(x: unknown, items: readonly T[], label: string): T {
  requireThat(typeof x === 'string' && items.includes(x as T), label + '选项无效')
  return x as T
}
function day(x: unknown, label: string, min = '2000-01-01') {
  const d = new Date()
  const today = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  requireThat(
    typeof x === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(x) &&
      x >= min &&
      x <= today &&
      Number.isFinite(Date.parse(x)) &&
      new Date(x).toISOString().slice(0, 10) === x,
    label + '应为有效日期，不能晚于今天',
  )
  return x
}
function time(x: unknown) {
  requireThat(
    typeof x === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(x) &&
      Number.isFinite(Date.parse(x)) &&
      new Date(x).toISOString().slice(0, 10) === x.slice(0, 10),
    '记录时间应为有效的 UTC 时间',
  )
  return new Date(x).toISOString()
}
function boolean(x: unknown) {
  requireThat(typeof x === 'boolean', '偏好开关格式错误')
  return x
}
function context(row: Record<string, unknown>) {
  return { mood: range(row.mood, '心情', 1, 5, true), energy: range(row.energy, '精力', 1, 5, true) }
}
function healthInfo(value: unknown): HealthInfo {
  const h = obj(value, '健康资料')
  const out: HealthInfo = {}
  if (h.birthDate !== undefined) out.birthDate = day(h.birthDate, '出生日期', '1900-01-01')
  if (h.sex !== undefined) out.sex = oneOf(h.sex, ['男', '女', '其他'] as const, '性别')
  if (h.bloodType !== undefined)
    out.bloodType = oneOf(h.bloodType, ['A', 'B', 'AB', 'O', '未知'] as const, '血型')
  if (h.height !== undefined) out.height = range(h.height, '身高', 30, 280)
  if (h.weight !== undefined) {
    out.weight = range(h.weight, '体重', 1, 500)
    out.measuredOn = day(h.measuredOn, '体重测量日期')
    requireThat(!out.birthDate || out.measuredOn >= out.birthDate, '体重测量日期不能早于出生日期')
  } else requireThat(h.measuredOn === undefined, '缺少体重数值')
  if (h.stepGoal !== undefined) out.stepGoal = range(h.stepGoal, '步数目标', 100, 100000, true)
  if (h.sleepGoal !== undefined) out.sleepGoal = range(h.sleepGoal, '睡眠目标', 1, 24)
  for (const key of ['conditions', 'allergies', 'medications'] as const) {
    if (h[key] !== undefined) out[key] = text(h[key], '健康备注', 500, true)
  }
  if (h.contactName !== undefined || h.contactPhone !== undefined) {
    out.contactName = text(h.contactName, '联系人姓名', 40)
    out.contactPhone = text(h.contactPhone, '联系人电话', 30)
    requireThat(
      /^[0-9 +()-]{5,30}$/.test(out.contactPhone) && out.contactPhone.replace(/\D/g, '').length >= 5,
      '联系人电话需包含至少 5 位数字',
    )
  }
  if (h.interests !== undefined)
    out.interests = [
      ...new Set(
        list(h.interests, '兴趣', 4).map((v) => oneOf(v, ['自然', '音乐', '创作', '摄影'], '兴趣')),
      ),
    ]
  return out
}
const trackedSignals = ['rhr', 'sleep', 'hrv', 'resp'] as const
type TrackedSignal = InitialReading['key']
const signalLimits = { rhr: [1, 400], sleep: [0, 24], hrv: [0.1, 1000], resp: [0.1, 150] }
export function readingValue(key: TrackedSignal, value: unknown) {
  if (key === 'hrv' || key === 'resp') return dailyDecimal(key, value)
  if (key === 'rhr') return range(value, '静息心率', 1, 400, true)
  return range(value, '睡眠时长', 0, 24)
}

function snapshot(raw: unknown, period: number): InitialReading {
  const row = obj(raw, '跟踪初值')
  const key = oneOf(row.key, trackedSignals, '跟踪指标')
  const [min, max] = signalLimits[key]
  const count = range(row.count, '基线样本数', 0, period, true)
  const baseline = row.baseline === null ? null : range(row.baseline, '历史中位数', min, max)
  requireThat(count < 3 === (baseline === null), '中位数与基线样本数不符')
  // Tukey fences can be negative or greater than the upper limit for a measurement.
  const low = row.low === null ? null : range(row.low, '下提示线', -1.5 * max, max)
  const high = row.high === null ? null : range(row.high, '上提示线', min, 2.5 * max)
  requireThat(
    (low === null && high === null) ||
      (count >= 7 &&
        low !== null &&
        high !== null &&
        low < high &&
        baseline !== null &&
        baseline >= low - 0.01 &&
        baseline <= high + 0.01),
    '跟踪提示线和基线不一致',
  )
  return {
    key,
    value: readingValue(key, row.value),
    source: oneOf(row.source, ['手动', '导入'] as const, '跟踪数据来源'),
    recorded: time(row.recorded),
    count,
    baseline,
    low,
    high,
  }
}

// A follow-up preserves the initial readings even after the corresponding day
// has been edited or removed. Read only the declared fields from imported data.
function followUps(input: unknown): FollowUp[] {
  const now = new Date().toISOString()
  const ids = new Set<string>()
  const activeDays = new Set<string>()
  function id(x: unknown) {
    requireThat(
      typeof x === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x),
      '跟踪或复测编号无效',
    )
    const key = x.toLowerCase()
    requireThat(!ids.has(key), '跟踪或复测编号重复')
    ids.add(key)
    return key
  }
  return list(input, '跟踪记录', 200).map((raw, i) => {
    const row = obj(raw, '第 ' + (i + 1) + ' 组跟踪')
    const period = row.period
    requireThat(period === 14 || period === 28, '跟踪基线窗口应为 14 或 28 天')
    const date = day(row.day, '跟踪日期')
    const startedAt = time(row.startedAt)
    requireThat(startedAt <= now, '开始跟踪时间不能晚于现在')
    const initial = list(row.initial, '跟踪初值', 4).map((item) => snapshot(item, period))
    const measured = new Set(initial.map((item) => item.key))
    requireThat(initial.length > 0 && initial.length === measured.size, '跟踪初值不能为空或重复')
    const result: FollowUp = {
      id: id(row.id),
      day: date,
      period,
      startedAt,
      initial,
      unusual: boolean(row.unusual),
      retests: [],
    }
    if (row.closedAt !== undefined) {
      const closedAt = time(row.closedAt)
      requireThat(closedAt >= startedAt && closedAt <= now, '跟踪结束时间不正确')
      requireThat(row.dueAt === undefined, '已结束的跟踪不能保留提醒')
      result.closedAt = closedAt
      result.outcome = oneOf(
        row.outcome,
        ['已完成核对', '已寻求专业帮助', '暂停跟踪'] as const,
        '跟踪结果',
      )
    } else {
      requireThat(row.outcome === undefined, '未结束的跟踪不能填写结果')
      requireThat(!activeDays.has(date), date + ' 已有一组进行中的跟踪')
      activeDays.add(date)
      if (row.dueAt !== undefined) {
        result.dueAt = time(row.dueAt)
        requireThat(result.dueAt >= startedAt, '提醒时间不能早于开始跟踪时间')
      }
    }
    result.retests = list(row.retests, '每组复测', 100).map((item): Retest => {
      const test = obj(item, '复测记录')
      const measuredAt = time(test.measuredAt)
      const createdAt = time(test.createdAt)
      requireThat(
        measuredAt >= startedAt && measuredAt <= createdAt && createdAt <= (result.closedAt ?? now),
        '复测时间必须在跟踪期间内且不晚于录入时间，不能使用未来记录',
      )
      const rawValues = obj(test.values, '复测读数')
      const values: Retest['values'] = {}
      for (const name of Object.keys(rawValues)) {
        const key = oneOf(name, trackedSignals, '复测指标')
        requireThat(measured.has(key), '复测指标必须有对应的跟踪初值')
        values[key] = readingValue(key, rawValues[key])
      }
      requireThat(Object.keys(values).length > 0, '复测至少需要一项有效读数')
      return {
        id: id(test.id),
        measuredAt,
        createdAt,
        values,
        condition: oneOf(test.condition, ['相近条件', '条件不同', '不确定'] as const, '复测条件'),
        feeling: oneOf(test.feeling, ['好一些', '差不多', '更不舒服', '未填写'] as const, '复测感受'),
        note: text(test.note, '复测备注', 200, true),
      }
    })
    return result
  })
}

export function validateProfile(value: unknown): Profile {
  const p = obj(value, '个人档案')
  requireThat(p.mode === undefined || p.mode === 'personal', '不能将演示数据写入个人档案')
  const seen = new Set<string>()
  const days = list(p.days, '身体记录')
    .map((v, i) => {
      const row = obj(v, '第 ' + (i + 1) + ' 条身体记录')
      const date = day(row.date, '记录日期')
      requireThat(!seen.has(date), '同一天不能有多条身体记录 · ' + date)
      seen.add(date)
      const rhr = row.rhr == null ? null : range(row.rhr, '静息心率', 1, 400, true)
      const sleep = row.sleep == null ? null : range(row.sleep, '睡眠时长', 0, 24)
      const steps = row.steps == null ? null : range(row.steps, '步数', 0, 500000, true)
      const source = oneOf(row.source, ['手动', '导入'] as const, '数据来源')
      const entry: Entry = { date, rhr, sleep, steps, source, recorded: time(row.recorded) }
      if (row.hrv != null) entry.hrv = dailyDecimal('hrv', row.hrv)
      if (row.resp != null) entry.resp = dailyDecimal('resp', row.resp)
      const keys = ['rhr', 'sleep', 'steps', 'hrv', 'resp'] as const
      requireThat(
        keys.some((key) => entry[key] != null),
        date + ' 没有任何身体指标',
      )
      if (row.origins !== undefined) {
        const origins = obj(row.origins, '指标来源')
        for (const key of keys) {
          if (origins[key] === undefined) continue
          requireThat(entry[key] != null, '缺失指标不能有录入来源')
          const input = obj(origins[key], '单项来源')
          entry.origins ??= {}
          entry.origins[key] = {
            source: oneOf(input.source, ['手动', '导入'] as const, '单项来源'),
            recorded: time(input.recorded),
          }
        }
      }
      return entry
    })
    .sort((a, b) => a.date.localeCompare(b.date))
  const moods = list(p.moods, '感受')
    .map((v) => {
      const row = obj(v, '感受')
      requireThat(!row.demo, '不能将演示感受写入个人档案')
      return {
        ...context(row),
        day: day(row.day, '感受日期'),
        time: time(row.time),
        note: text(row.note, '感受备注', 250, true),
      }
    })
    .sort((a, b) => a.time.localeCompare(b.time))
  const feedback = list(p.feedback, '评价')
    .map((v) => {
      const row = obj(v, '活动反馈')
      const activityId = oneOf(
        row.activityId,
        ['walk', 'listen', 'sketch', 'photo', 'sound', 'journal'],
        '活动',
      )
      const rating = range(row.rating, '评价', -1, 1, true) as -1 | 0 | 1
      return {
        activityId,
        rating,
        time: time(row.time),
        ...(row.context === undefined ? {} : { context: context(obj(row.context, '活动状态')) }),
      }
    })
    .sort((a, b) => a.time.localeCompare(b.time))
  const events = list(p.events, '演练记录', 100)
    .map((v) => {
      const row = obj(v, '演练记录')
      return { time: time(row.time), title: text(row.title, '事件内容', 160) }
    })
    .sort((a, b) => b.time.localeCompare(a.time))
  const result = {
    name: text(p.name, '称呼', 8),
    health: healthInfo(p.health === undefined ? {} : p.health),
    days,
    moods,
    feedback,
    events,
    ...(p.followUps === undefined ? {} : { followUps: followUps(p.followUps) }),
    auto: boolean(p.auto),
    personalize: boolean(p.personalize),
  }
  requireThat(
    new TextEncoder().encode(JSON.stringify(result)).length < 4 * 1024 * 1024 - 1024,
    '档案超过 4 MB，请先精简记录',
  )
  return result
}
