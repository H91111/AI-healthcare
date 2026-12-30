import { reasons, type Episode, type Reason } from './types.ts'

export const targets = reasons.filter((r) => r !== '其他')
export const ADAPTIVE = 'adaptive-v3'
export type Observation = {
  positive: boolean
  context: string
  activity: string
  when: string
}
export function explicit(e: Episode, r: Reason) {
  const yes = e.reasons.includes(r),
    no = !!e.denied?.includes(r)
  return yes === no ? undefined : yes
}

// Same definition at fit and prediction time. Features were frozen BEFORE answers.
function context(x: number[], r: Reason) {
  if (r === '时间冲突') return x[3] ? '日程重叠' : '日程未重叠'
  if (r === '兴趣变化') return x[4] ? '原本想参加' : x[5] ? '原本不想参加' : '事前意愿不确定'
  return x[0] ? '缩短' : x[1] ? '换方式' : '没去'
}
export function eligible(e: Episode) {
  const s = e.snapshot
  return (
    !e.skipLearning &&
    ['缩短', '换方式', '没去'].includes(e.outcome) &&
    s?.version === 'personal-v1' &&
    s.first === true &&
    Date.parse(e.createdAt) <= Date.parse(s.at) &&
    Date.parse(s.at) <= Date.parse(e.updatedAt) &&
    s.features?.length === 20 &&
    s.features.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)
  )
}

// Replay from the current journal rather than persisting a second, stale user model.
// Newer explicit feedback has more weight. No labels are imputed from omissions.
export function observations(rows: Episode[], reason: Reason): Observation[] {
  const samples: Observation[] = []
  for (const e of rows) {
    if (!eligible(e)) continue
    const positive = explicit(e, reason)
    if (positive === undefined) continue
    samples.push({
      positive,
      activity: e.activity.trim(),
      context: context(e.snapshot!.features!, reason),
      when: e.updatedAt,
    })
  }
  return samples.sort((a, b) => Date.parse(b.when) - Date.parse(a.when))
}

export type Adaptation = {
  reason: Reason
  initial: boolean
  suggest: boolean
  scope: string
  yes: number
  no: number
  score: number
  rule: '沿用' | '同类反馈' | '近期变化'
}

function rate(samples: Observation[], prior: number, weight: number) {
  let n = weight,
    pos = weight * prior,
    yes = 0
  for (const [i, r] of samples.entries()) {
    const w = 2 ** (-i / 12)
    n += w
    if (r.positive) {
      pos += w
      yes++
    }
  }
  return { score: pos / n, yes, no: samples.length - yes }
}

export function adjust(
  reason: Reason,
  history: Observation[],
  activity: string,
  x: number[],
  initial: boolean,
): Adaptation {
  const key = context(x, reason)
  const same = history.filter((r) => r.context === key)
  const activityRows = history.filter((r) => r.activity === activity.trim())
  const joint = activityRows.filter((r) => r.context === key)
  const base = rate(history, 0.5, 2).score
  const cohort = rate(same, base, 4)
  // A well-supported activity-specific pattern can supersede the pooled estimate.
  const local = joint.length >= 6 && joint.length < same.length
  const evidence = local ? joint : same
  const result = local ? rate(joint, cohort.score, 4) : cohort
  const detail: Adaptation = {
    reason,
    initial,
    suggest: initial,
    scope: (local ? '同一活动 · ' : '') + key,
    ...result,
    rule: '沿用',
  }
  const explicitYes = history.filter((r) => r.positive).length
  const enough = history.length >= 12 && explicitYes >= 4 && history.length - explicitYes >= 4
  // A series of aligned answers is useful when interests shift. Require
  // contrasting answers elsewhere, not just an absence of positive labels.
  const recent = activityRows.slice(0, 5)
  // Don't silence a direct schedule or intent cue using answers from days
  // without that cue. For the other factors allow mixed outcomes, but the
  // current one must have occurred in this run.
  const cue = (reason === '时间冲突' && x[3]) || (reason === '兴趣变化' && x[5])
  const matches = (run: Observation[]) =>
    run.filter((r) => r.context === key).length >= (cue && !run[0].positive ? 3 : 1)
  for (const count of [3, 4]) {
    const flip = activityRows.slice(0, count)
    const older = activityRows.slice(count, count + 8)
    const switched =
      older.length === 8 &&
      flip.every((r) => r.positive === flip[0].positive) &&
      older.every((r) => r.positive !== flip[0].positive)
    if (
      enough &&
      switched &&
      new Set(activityRows.slice(0, count + 8).map((r) => r.when)).size === count + 8 &&
      matches(flip)
    ) {
      return {
        ...detail,
        ...rate(flip, base, 2),
        scope: '同一活动近 ' + count + ' 次',
        suggest: flip[0].positive,
        rule: '近期变化',
      }
    }
  }
  if (
    enough &&
    recent.length === 5 &&
    recent.every((r) => r.positive === recent[0].positive) &&
    new Set(recent.map((r) => r.when)).size === 5 &&
    activityRows.length >= 6
  ) {
    const opposite = history.filter((r) => r.positive !== recent[0].positive)
    const contrast = opposite.length / history.length
    // A negative streak with almost no relevant past signals is uninformative.
    const pastActivity = activityRows.slice(5)
    const formerlyOpposite =
      pastActivity.length >= 5 &&
      pastActivity.filter((r) => r.positive !== recent[0].positive).length / pastActivity.length >= 0.65
    if ((contrast >= 0.3 || formerlyOpposite) && matches(recent)) {
      return {
        ...detail,
        ...rate(recent, base, 2),
        scope: '同一活动近 5 次',
        suggest: recent[0].positive,
        rule: '近期变化',
      }
    }
  }
  if (new Set(evidence.map((e) => e.when)).size < 4) return detail
  const { yes, no, score } = result
  // Hysteresis: retain the existing decision between the two bounds. Repeated
  // explicit rejections can mute a bad cue even during a one-sided cold start.
  if (initial && ((no >= 4 && yes === 0) || (enough && no >= 4 && score < 0.3)))
    return { ...detail, suggest: false, rule: '同类反馈' }
  if (!enough) return detail
  if (reason === '担心再痛') {
    // Never use a prior symptom alone. The response must be more frequent
    // in this context than the user's usual response to the same question.
    const supported = yes >= 4 && score >= 0.6 && score > base + 0.08
    if (supported || (initial && no >= 4 && score < 0.49))
      return { ...detail, suggest: supported, rule: '同类反馈' }
  } else if (!initial && yes >= 5 && score >= 0.7 && score > base + 0.1) {
    return { ...detail, suggest: true, rule: '同类反馈' }
  }
  return detail
}

export function updateHints(rows: Episode[], activity: string, x: number[], reference: Reason[]) {
  const details = targets.map((r) =>
    adjust(r, observations(rows, r), activity, x, reference.includes(r)),
  )
  const hints = details.filter((d) => d.suggest).map((d) => d.reason)
  return { hints, details }
}
export function explainChange(d: Adaptation) {
  return (
    d.scope +
    '中，' +
    d.yes +
    ' 次确认、' +
    d.no +
    ' 次排除“' +
    d.reason +
    '”。本次' +
    (d.suggest ? '增加这项待核实提示。' : '不再提示这一项，仍可主动选择。')
  )
}

export function feedbackReport(rows: Episode[], reason: Reason) {
  const compared = rows.filter(
    (e) =>
      eligible(e) &&
      e.snapshot?.policy === ADAPTIVE &&
      e.snapshot.reference &&
      explicit(e, reason) !== undefined,
  )
  function count(which: 'reference' | 'hints') {
    let tp = 0,
      fp = 0,
      tn = 0,
      fn = 0
    for (const e of compared) {
      const suggested = e.snapshot![which]!.includes(reason)
      if (explicit(e, reason)) {
        if (suggested) tp++
        else fn++
      } else {
        if (suggested) fp++
        else tn++
      }
    }
    return { tp, fp, tn, fn }
  }
  return { n: compared.length, previous: count('reference'), current: count('hints') }
}
