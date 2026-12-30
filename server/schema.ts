// One validation boundary for restored files and HTTP writes. Only type imports
// so the packaged SQLite service can run with the Node runtime alone.
import type { Profile, HealthInfo, Entry } from '../src/model.ts'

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
    auto: boolean(p.auto),
    personalize: boolean(p.personalize),
  }
  requireThat(
    new TextEncoder().encode(JSON.stringify(result)).length < 4 * 1024 * 1024 - 1024,
    '档案超过 4 MB，请先精简记录',
  )
  return result
}
