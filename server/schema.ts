// Shared by restored files and HTTP writes. Only dependency-free constants
// may be imported at runtime in the portable SQLite service.
import type { Profile, HealthInfo, Entry } from '../src/model.ts'
import type { FollowUp, InitialReading, Retest } from '../src/followup.ts'
import {
  outcomes,
  reasons,
  wishes,
  type CarePlan,
  type Episode,
  type Journey,
} from '../src/journey/types.ts'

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
function calendarDate(x: unknown, min = '2000-01-01'): x is string {
  return (
    typeof x === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(x) &&
    x >= min &&
    Number.isFinite(Date.parse(x)) &&
    new Date(x).toISOString().slice(0, 10) === x
  )
}
function day(x: unknown, label: string, min = '2000-01-01') {
  const d = new Date()
  const today = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  requireThat(calendarDate(x, min) && x <= today, label + '应为有效日期，不能晚于今天')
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

function hhmm(value: unknown) {
  requireThat(typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value), '时刻应为 HH:mm')
  return value
}

function distinct<T>(values: T[], label: string) {
  requireThat(new Set(values).size === values.length, label + '不能重复')
  return values
}

function reasonList(value: unknown) {
  const values = list(value, '影响因素', reasons.length).map((r) => oneOf(r, reasons, '影响因素'))
  return distinct(values, '影响因素')
}

const journeyId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
function readStudy(input: unknown, now: string): NonNullable<Journey['study']> {
  const row = obj(input, '试用设置')
  requireThat(!row.demo, '不能导入演示试用')
  requireThat(typeof row.id === 'string' && journeyId.test(row.id), '试用编号无效')
  const startedAt = time(row.startedAt)
  requireThat(startedAt <= now, '试用开始时间不能晚于现在')
  return { id: row.id.toLowerCase(), startedAt, paused: boolean(row.paused) }
}

function readTrial(
  input: unknown,
  entry: Episode,
  study: Journey['study'],
): NonNullable<Episode['trial']> {
  const row = obj(input, '试用反馈')
  requireThat(!row.demo, '不能导入演示反馈')
  requireThat(study && row.studyId === study.id, '试用反馈与当前试用编号不符')
  const at = time(row.at)
  requireThat(
    study.startedAt <= entry.createdAt && entry.createdAt <= at && at <= entry.updatedAt,
    '试用仅限同意后新建的记录，作答时间不得晚于保存时间',
  )
  const yes = reasonList(row.yes)
  const no = reasonList(row.no)
  requireThat(!yes.includes('其他') && !no.includes('其他'), '试用反馈仅支持六项指定因素')
  requireThat(!yes.some((r) => no.includes(r)), '试用反馈不能重复确认和排除同一因素')
  const result = { studyId: study.id, yes, no, at }
  // A correction may remove the snapshot entirely (e.g. changed to "照常").
  // Retain an explicit exclusion so editing again cannot create another first label.
  if (row.invalid === true) return { ...result, invalid: true }
  requireThat(row.invalid === undefined, '试用作废标记无效')
  const snap = entry.snapshot
  requireThat(
    snap?.version === 'personal-v1' && snap.first === true && snap.at <= at,
    '试用需要作答前冻结的首次分析快照',
  )
  const x = snap.features
  requireThat(
    x?.length === 20 && x.every((v) => Math.abs(v) <= 1) && !snap.hints.includes('其他'),
    '试用快照特征或候选因素无效',
  )
  const plan = [
    +(entry.outcome === '缩短'),
    +(entry.outcome === '换方式'),
    +(entry.outcome === '没去'),
    +entry.conflict,
    +(entry.intent === '想参加'),
    +(entry.intent === '不想参加'),
    Math.min(entry.minutes, 120) / 120,
  ]
  requireThat(
    plan.every((v, i) => v === x[i]),
    '试用计划与冻结快照不符，请将更正记录标记为作废',
  )
  requireThat(
    reasons.every(
      (r) =>
        r === '其他' ||
        (yes.includes(r) === entry.reasons.includes(r) &&
          no.includes(r) === !!entry.denied?.includes(r)),
    ),
    '试用答案与最终标签不符，请将更正记录标记为作废',
  )
  return result
}

// Confirmation, explicit rejection and an unanswered question are different
// observations. Preserve missing keys instead of turning them into negatives.
function readAttribution(row: Record<string, unknown>, entry: Episode) {
  const changed = ['缩短', '换方式', '没去'].includes(entry.outcome)
  if (
    row.denied !== undefined ||
    row.primary !== undefined ||
    row.unsure !== undefined ||
    row.answers !== undefined
  ) {
    requireThat(changed, '只有缩短、换方式或没去的活动可以填写计划变化原因')
    if (row.denied !== undefined) {
      entry.denied = reasonList(row.denied)
      requireThat(!entry.denied.some((r) => entry.reasons.includes(r)), '同一原因不能既确认又排除')
    }
    if (row.primary !== undefined) {
      entry.primary = oneOf(row.primary, reasons, '主要原因')
      requireThat(entry.reasons.includes(entry.primary), '主要原因须为本人已确认的原因')
    }
    if (row.unsure !== undefined) {
      requireThat(typeof row.unsure === 'boolean', '原因不确定标记无效')
      requireThat(!row.unsure || !entry.reasons.length, '不确定原因时不能同时确认影响因素')
      entry.unsure = row.unsure
    }
    if (row.answers !== undefined) {
      const answers = obj(row.answers, '追问反馈')
      entry.answers = {}
      if (answers.onset !== undefined) {
        const onset = oneOf(
          answers.onset,
          ['之前或当时', '之后才有', '记不清'] as const,
          '不适出现时间',
        )
        requireThat(
          onset !== '之后才有' || !entry.reasons.includes('当时不适'),
          '事后才出现的不适不能作为当时原因',
        )
        entry.answers.onset = onset
      }
      if (answers.worry !== undefined) {
        const worry = oneOf(answers.worry, ['有', '没有', '说不准'] as const, '再次疼痛顾虑')
        requireThat(
          worry !== '没有' || !entry.reasons.includes('担心再痛'),
          '没有相关顾虑时不能同时选择担心再痛',
        )
        entry.answers.worry = worry
      }
      if (answers.impact !== undefined) {
        requireThat(answers.worry === undefined, '旧版顾虑与新版影响追问不能同时填写')
        const impact = oneOf(
          answers.impact,
          ['影响了选择', '有顾虑但没影响', '当时没有顾虑', '记不清'] as const,
          '再次疼痛顾虑对选择的影响',
        )
        if (impact === '有顾虑但没影响' || impact === '当时没有顾虑')
          requireThat(!entry.reasons.includes('担心再痛'), '顾虑未影响选择时不能同时确认担心再痛')
        // A clarification alone never fills in either of the training labels.
        entry.answers.impact = impact
      }
      if (answers.free !== undefined)
        entry.answers.free = oneOf(answers.free, ['能', '不能', '说不准'] as const, '时间条件')
      if (answers.desire !== undefined)
        entry.answers.desire = oneOf(
          answers.desire,
          ['仍然想', '想换一项', '说不准'] as const,
          '参与意愿',
        )
    }
  }
  if (row.snapshot === undefined) return
  const snap = obj(row.snapshot, '分析快照')
  requireThat(!snap.demo, '不能导入演示快照')
  const at = time(snap.at)
  requireThat(at <= entry.updatedAt, '分析快照晚于记录更新时间')
  const version = oneOf(snap.version, ['rules-v1', 'personal-v1'] as const, '分析版本')
  entry.snapshot = { at, hints: reasonList(snap.hints), version }
  if (version === 'rules-v1') {
    requireThat(
      snap.policy === undefined &&
        snap.reference === undefined &&
        snap.features === undefined &&
        snap.learned === undefined &&
        snap.first === undefined &&
        snap.evidence === undefined,
      '旧版快照不能包含新版特征',
    )
    return
  }
  requireThat(changed, '个人模型快照仅用于计划发生变化的活动')
  requireThat(at >= entry.createdAt, '个人模型快照早于活动录入时间')
  const features = list(snap.features, '分析特征', 32)
  requireThat(features.length, '分析特征不能为空')
  entry.snapshot.features = features.map((v) => range(v, '分析特征值', -10, 10))
  if (snap.policy !== undefined) {
    entry.snapshot.policy = oneOf(snap.policy, ['precision-v2', 'adaptive-v3'] as const, '候选策略')
    requireThat(
      entry.snapshot.features.length === 20 && entry.snapshot.features.every((v) => Math.abs(v) <= 1),
      '新版候选策略需 20 项有效分析特征',
    )
  }
  if (entry.snapshot.policy === 'adaptive-v3') {
    requireThat(snap.reference !== undefined, '持续学习快照缺少同场对照')
    const reference = reasonList(snap.reference)
    requireThat(
      !reference.includes('其他') && !entry.snapshot.hints.includes('其他'),
      '持续学习仅支持六项指定因素',
    )
    entry.snapshot.reference = reference
  } else requireThat(snap.reference === undefined, '旧版候选策略不能包含同场对照')
  if (snap.learned !== undefined) entry.snapshot.learned = reasonList(snap.learned)
  if (snap.first !== undefined) {
    requireThat(typeof snap.first === 'boolean', '初次分析标记无效')
    entry.snapshot.first = snap.first
  }
  if (snap.evidence !== undefined)
    entry.snapshot.evidence = list(snap.evidence, '分析依据', 6).map((v) => text(v, '分析依据', 100))
}

// Planned times are local wall-clock values. Capture one cutoff per request
// and compare the separate UTC recording timestamps in UTC.
function readJourney(input: unknown): Journey {
  const data = obj(input, '兴趣与活动档案')
  requireThat(!data.demo, '不能导入演示档案')
  const clock = new Date()
  const now = clock.toISOString()
  const study = data.study === undefined ? undefined : readStudy(data.study, now)
  const local = new Date(+clock - clock.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  const interests = list(data.interests, '兴趣档案', 20).map((item) => {
    const row = obj(item, '兴趣')
    requireThat(!row.demo, '不能导入演示兴趣')
    return {
      name: text(row.name, '兴趣名称', 18),
      goal: text(row.goal, '兴趣目标', 100, true),
      wish: oneOf(row.wish, wishes, '参与意愿'),
    }
  })
  distinct(
    interests.map((item) => item.name),
    '兴趣名称',
  )

  const episodes = list(data.episodes, '活动记录', 1000).map((item): Episode => {
    const row = obj(item, '活动记录')
    requireThat(!row.demo, '不能导入演示活动')
    requireThat(typeof row.id === 'string' && journeyId.test(row.id), '活动编号无效')
    requireThat(calendarDate(row.day), '活动日期无效')
    const entry: Episode = {
      id: row.id.toLowerCase(),
      activity: text(row.activity, '活动名称', 18),
      day: row.day,
      start: hhmm(row.start),
      minutes: range(row.minutes, '计划时长', 1, 1440, true),
      intent: oneOf(row.intent, ['想参加', '不确定', '不想参加'], '活动意愿'),
      conflict: boolean(row.conflict),
      outcome: oneOf(row.outcome, outcomes, '活动结果'),
      feeling: oneOf(row.feeling, ['未知', '不适', '无不适'], '身体感受'),
      note: text(row.note, '活动备注', 250, true),
      reasons: reasonList(row.reasons),
      createdAt: time(row.createdAt),
      updatedAt: time(row.updatedAt),
    }
    requireThat(entry.createdAt <= entry.updatedAt && entry.updatedAt <= now, '活动录入或更新时间无效')
    const participated = ['照常', '缩短', '换方式'].includes(entry.outcome)
    const hasResult = participated || entry.outcome === '没去'
    if (participated || entry.outcome === '未反馈') {
      requireThat(entry.day + 'T' + entry.start <= local, '不能提前记录未来活动的参与结果')
    }
    if (!hasResult) {
      requireThat(
        !entry.reasons.length &&
          entry.feeling === '未知' &&
          row.actual === undefined &&
          row.joy === undefined &&
          row.again === undefined,
        '待参加、未举行或未反馈的活动不能填写参与反馈',
      )
    }
    if (row.actual !== undefined) {
      entry.actual = range(row.actual, '实际时长', 0, 1440, true)
      requireThat(entry.outcome !== '没去' || entry.actual === 0, '未参加的活动不能有实际时长')
      requireThat(
        entry.outcome !== '缩短' || entry.actual < entry.minutes,
        '缩短后的时长应小于计划时长',
      )
    }
    requireThat(
      entry.feeling !== '无不适' || !entry.reasons.includes('当时不适'),
      '无不适与当时不适不能同时选择',
    )
    if (row.pain !== undefined) {
      const pain = obj(row.pain, '不适记录')
      requireThat(entry.feeling === '不适', '不适记录与身体感受不一致')
      requireThat(!pain.demo && pain.source === '手动', '个人档案仅支持手动记录，不能导入模拟手表数据')
      entry.pain = {
        site: text(pain.site, '不适部位', 24),
        at: hhmm(pain.at),
        detail: text(pain.detail, '不适详情', 250, true),
        source: pain.source,
      }
      requireThat(entry.day + 'T' + entry.pain.at <= local, '不适时间不能晚于现在')
      if (pain.intensity !== undefined)
        entry.pain.intensity = range(pain.intensity, '强度', 0, 10, true)
    }
    if (row.joy !== undefined) entry.joy = range(row.joy, '乐趣评分', 1, 5, true)
    if (row.again !== undefined) entry.again = oneOf(row.again, wishes, '后续意愿')
    if (row.skipLearning !== undefined) {
      requireThat(row.skipLearning === true, '不参与学习标记无效')
      entry.skipLearning = true
    }
    readAttribution(row, entry)
    if (row.trial !== undefined) entry.trial = readTrial(row.trial, entry, study)
    return entry
  })
  distinct(
    episodes.map((item) => item.id),
    '活动编号',
  )
  const result: Journey = { interests, episodes }
  if (study) result.study = study
  if (data.care !== undefined) result.care = readCare(data.care, now, local)
  return result
}

function readCare(input: unknown, now: string, local: string): CarePlan {
  const row = obj(input, '康复计划')
  requireThat(!row.demo, '不能导入演示计划')
  requireThat(calendarDate(row.date), '康复日期无效')
  const plan: CarePlan = {
    date: row.date,
    task: text(row.task, '康复任务', 250),
    limits: text(row.limits, '活动限制', 250),
    stop: text(row.stop, '停止条件', 250),
    feedback: text(row.feedback, '执行反馈', 250, true),
    slots: distinct(list(row.slots, '允许时段', 2).map(hhmm), '允许时段'),
    busy: distinct(list(row.busy, '冲突时段', 2).map(hhmm), '冲突时段'),
    status: oneOf(row.status, ['待安排', '已安排', '已完成', '已暂停'], '计划状态'),
    updatedAt: time(row.updatedAt),
  }
  requireThat(plan.updatedAt <= now, '计划更新时间不能晚于现在')
  requireThat(plan.slots.length, '至少填写一个允许时段')
  requireThat(
    plan.busy.every((slot) => plan.slots.includes(slot)),
    '冲突标记只能用于允许时段',
  )
  if (row.selected !== undefined) {
    const selected = hhmm(row.selected)
    requireThat(plan.status !== '待安排', '待安排的计划不应有选定时段')
    requireThat(plan.slots.includes(selected) && !plan.busy.includes(selected), '所选时段不可用')
    requireThat(plan.status !== '已完成' || plan.date + 'T' + selected <= local, '不能提前完成康复任务')
    plan.selected = selected
  } else requireThat(plan.status === '待安排' || plan.status === '已暂停', '缺少选定时段')
  return plan
}

export function validateProfile(value: unknown): Profile {
  const p = obj(value, '个人档案')
  requireThat(!p.demo && (p.mode === undefined || p.mode === 'personal'), '不能将演示数据写入个人档案')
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
    ...(p.journey === undefined ? {} : { journey: readJourney(p.journey) }),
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
