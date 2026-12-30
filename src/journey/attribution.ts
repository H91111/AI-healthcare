import { reasons, type Episode, type Reason } from './types.ts'
import { readNote } from './language.ts'
import { personalModel, CANDIDATE_CUTOFF, history as priorRows } from './personalModel.ts'
import { updateHints, explainChange, ADAPTIVE } from './adaptive.ts'
import { predict, summarize } from './logic.ts'
import { worryExplanation } from './worry.ts'

type Snapshot = NonNullable<Episode['snapshot']>
export const isChange = (e: Episode) =>
  e.outcome === '缩短' || e.outcome === '没去' || e.outcome === '换方式'
const moment = (e: Episode) => Date.parse(e.day + 'T' + e.start)
export const samePlan = (a: Episode, b: Episode) =>
  a.activity === b.activity &&
  a.day === b.day &&
  a.start === b.start &&
  a.minutes === b.minutes &&
  a.intent === b.intent &&
  a.conflict === b.conflict &&
  a.outcome === b.outcome

// This runs when the change is first recorded, before the free text and confirmations.
// Preserve an earlier snapshot on corrections to feedback. A rewritten plan is a replay.
export function freeze(
  e: Episode,
  history: Episode[],
  at: string,
  pending?: Episode,
): Snapshot | undefined {
  if (!isChange(e)) return
  const previous = history.find((x) => x.id === e.id)
  if (previous?.snapshot && samePlan(previous, e)) return previous.snapshot
  if (pending?.snapshot && samePlan(pending, e)) return pending.snapshot
  const first =
    !pending?.snapshot && (!previous || (!isChange(previous) && previous.outcome !== '照常'))
  const input = { ...e, snapshot: undefined }
  const model = personalModel(input, history, at)
  const learned = reasons.filter((reason) =>
    reason === '担心再痛' ? model.worry?.ready : !!model.labels[reason],
  )
  const before = Math.min(moment(e), Date.parse(at))
  const cutoff = before - 28 * 86400000
  const past = history.filter(
    (x) =>
      !x.skipLearning &&
      x.id !== e.id &&
      !!x.demo === !!e.demo &&
      moment(x) >= cutoff &&
      moment(x) < before &&
      Date.parse(x.createdAt) < before &&
      Date.parse(x.updatedAt) < before &&
      (!x.pain || Date.parse(x.day + 'T' + x.pain.at) < before),
  )
  const context = predict(input, past)
  const evidence: string[] = []
  if (e.conflict) evidence.push('计划与其他日程重叠，仍需确认是否真的挤占时间。')
  if (model.features[12] === 1)
    evidence.push('过去 28 天同类活动有过不适，单凭这一点无法推断这次有顾虑。')
  if (model.worry && (model.worry.ready || model.features[12] === 1 || model.features[13] === 1))
    evidence.push(worryExplanation(model.worry))
  if (e.intent === '不想参加') evidence.push('原本不想参加这一次，仍需区分临时意愿和长期兴趣。')
  const same = past.filter((t) => t.activity === e.activity)
  const other = past.filter((t) => t.activity !== e.activity)
  const a = summarize(same),
    b = summarize(other)
  if (a.known >= 3 && b.known >= 3)
    evidence.push(
      '此前 28 天，同类活动改变 ' +
        a.changed +
        '/' +
        a.known +
        ' 次，其他活动改变 ' +
        b.changed +
        '/' +
        b.known +
        ' 次。',
    )
  if (Date.parse(e.createdAt) > moment(e)) evidence.push('这次计划为事后补录，原意愿和日程来自回忆。')
  if (!first) evidence.push('本次为编辑后复盘，不计入首次预测。')
  // No probabilities shown as clinical certainty. Rules remain available for rare labels.
  const reference = reasons.filter((r) =>
    r === '担心再痛'
      ? model.worry?.suggest
      : context.hints.includes(r) || (model.labels[r]?.score ?? 0) >= CANDIDATE_CUTOFF,
  )
  const { hints, details } = updateHints(
    priorRows(input, history, at),
    input.activity,
    model.features,
    reference,
  )
  const changes = details.filter((d) => d.initial !== d.suggest)
  for (const d of changes) {
    if (!learned.includes(d.reason)) learned.push(d.reason)
  }
  if (changes.some((d) => d.reason === '担心再痛') && model.worry) {
    const old = evidence.indexOf(worryExplanation(model.worry))
    if (old >= 0) evidence.splice(old, 1)
  }
  if (changes.some((d) => d.reason === '时间冲突' && !d.suggest && e.conflict)) evidence.shift()
  evidence.unshift(...changes.map(explainChange))
  const ranked = learned.filter((r) => r !== '担心再痛' && model.labels[r])
  if (ranked.length) {
    const reason = ranked.sort((a, b) => model.labels[b]!.score - model.labels[a]!.score)[0]
    const { positive, negative } = model.labels[reason]!
    evidence.push(
      '“' + reason + '”模型参考了 ' + positive + ' 次明确有影响、' + negative + ' 次明确无影响的反馈。',
    )
  }
  return {
    at,
    version: 'personal-v1',
    policy: ADAPTIVE,
    reference,
    features: model.features,
    learned,
    first,
    hints,
    evidence: evidence.slice(0, 6),
  }
}

export const questions = {
  onset: {
    text: '决定改变原计划时，不适已经出现了吗？',
    options: ['之前或当时', '之后才有', '记不清'],
  },
  free: { text: '假如身体状态允许，当时的日程能腾出时间吗？', options: ['能', '不能', '说不准'] },
  desire: {
    text: '如果时间和身体都允许，你还想参加这项活动吗？',
    options: ['仍然想', '想换一项', '说不准'],
  },
  worry: { text: '做决定时，有没有担心再次不舒服？', options: ['有', '没有', '说不准'] },
  impact: {
    text: '决定改变计划时，担心再次不适对你的选择有什么影响？',
    options: ['影响了选择', '有顾虑但没影响', '当时没有顾虑', '记不清'],
  },
} as const
export type Question = keyof typeof questions
export function blocked(e: Episode, r: Reason) {
  if (r === '当时不适' && (e.feeling === '无不适' || e.answers?.onset === '之后才有')) return true
  return (
    r === '担心再痛' &&
    (e.answers?.worry === '没有' ||
      e.answers?.impact === '当时没有顾虑' ||
      e.answers?.impact === '有顾虑但没影响')
  )
}
export function answerChange(e: Episode, key: Question, answer: string): Partial<Episode> {
  const answers = { ...e.answers, [key]: answer }
  if (e.answers?.[key] === answer) delete answers[key]
  if (key === 'impact') delete answers.worry
  if (key === 'worry') delete answers.impact
  const selected = e.reasons.filter((r) => !blocked({ ...e, answers }, r))
  return { answers, reasons: selected, primary: selected.includes(e.primary!) ? e.primary : undefined }
}
export type Factor = {
  reason: Reason
  forIt: string[]
  against: string[]
  ambiguous: boolean
  state: '已确认' | '已排除' | '待核实' | '有分歧' | '暂不支持'
}
export function review(e: Episode) {
  const text = readNote(e.note)
  const answers = e.answers ?? {}
  const known = e.snapshot?.hints ?? []
  const factors: Factor[] = []
  for (const reason of reasons) {
    const support: string[] = [],
      against: string[] = []
    const noImpact = reason === '担心再痛' && (blocked(e, reason) || e.denied?.includes(reason))
    if (!noImpact && text.support[reason]) support.push('原话「' + text.support[reason] + '」')
    if (text.against[reason]) against.push('原话「' + text.against[reason] + '」')
    if (
      known.includes(reason) &&
      (reason !== '担心再痛' ||
        ((e.snapshot?.policy === 'precision-v2' || e.snapshot?.policy === ADAPTIVE) &&
          !blocked(e, reason) &&
          !text.against[reason] &&
          !e.denied?.includes(reason)))
    )
      support.push(
        e.snapshot?.learned?.includes(reason)
          ? '计划或个人历史提示，尚需本人核实'
          : '确认前有相关计划或历史线索',
      )
    if (reason === '当时不适') {
      if (e.feeling === '无不适') against.push('本人表示当时无不适')
      if (answers.onset === '之后才有') against.push('做出决定之后才出现不适')
      else if (answers.onset === '之前或当时') support.push('本人回忆做决定时已经不舒服')
      else if (e.feeling === '不适') support.push('有不适记录，出现顺序还需核对')
    }
    if (reason === '担心再痛') {
      // A legacy answer records worry, not its influence on this choice.
      if (answers.worry === '有' && !e.reasons.includes(reason)) text.ambiguous.push(reason)
      if (answers.impact === '影响了选择') support.push('本人回忆顾虑影响了选择，是否计入仍由本人确认')
      if (answers.impact === '有顾虑但没影响') against.push('当时有顾虑，但没有影响决定')
      if (answers.impact === '当时没有顾虑') against.push('本人回忆做决定时没有顾虑')
      if (answers.impact === '记不清') text.ambiguous.push(reason)
      if (answers.worry === '没有') against.push('本人表示当时没有顾虑')
    }
    if (reason === '时间冲突') {
      if (e.conflict && (e.snapshot?.policy !== ADAPTIVE || known.includes(reason)))
        support.push('日程有重叠')
      if (answers.free === '不能') support.push('即使身体允许也没有时间')
      if (answers.free === '能') against.push('本人表示当时能腾出时间')
    }
    if (reason === '兴趣变化') {
      if (answers.desire === '仍然想') against.push('条件合适仍想参加')
      if (answers.desire === '想换一项') support.push('本人表示想换项目')
      if (e.intent === '想参加' && e.again === '还想参加') against.push('前后都表达了参与意愿')
    }
    const ambiguous =
      !noImpact && (text.ambiguous.includes(reason) || !!(support.length && against.length))
    const state = e.reasons.includes(reason)
      ? '已确认'
      : e.denied?.includes(reason)
        ? '已排除'
        : ambiguous
          ? '有分歧'
          : against.length
            ? '暂不支持'
            : '待核实'
    if (support.length || against.length || ambiguous || state !== '待核实')
      factors.push({ reason, forIt: support, against, ambiguous, state })
  }
  // Keep previously answered questions editable. Only unresolved distinctions that
  // could change the next step are considered, with temporal order taking priority.
  const ask: Question[] = Object.keys(answers).filter(
    (k) => k !== 'worry' && answers[k as Question] !== undefined,
  ) as Question[]
  const seen = (r: Reason) =>
    factors.some((f) => f.reason === r && f.state !== '已排除' && f.state !== '暂不支持')
  function add(q: Question) {
    if (!ask.includes(q) && ask.length < 2) ask.push(q)
  }
  if (seen('当时不适') && e.feeling !== '无不适') add('onset')
  if (seen('担心再痛') || answers.worry !== undefined) add('impact')
  if (seen('时间冲突')) add('free')
  if (seen('兴趣变化') || e.outcome === '换方式' || (!ask.length && e.outcome === '没去')) add('desire')
  return { factors, ask: e.unsure ? [] : ask.slice(0, 2) }
}
export function confirmations(row: Episode) {
  return row.reasons.length
    ? row.reasons.join('、') + (row.primary ? '（主因为' + row.primary + '）' : '')
    : row.unsure
      ? '本人暂时说不清'
      : '原因待确认'
}
export function comparison(rows: Episode[]) {
  const changed = rows.filter(isChange)
  const confirmed = changed.filter((e) => e.reasons.length)
  const counts = summarize(changed).counts
  const top = reasons.filter((r) => counts[r] > 0).sort((a, b) => counts[b] - counts[a])
  const uncertain = changed.filter((r) => r.unsure).length
  return {
    changed,
    confirmed,
    counts,
    top,
    uncertain,
    mixed: confirmed.filter((r) => r.reasons.length > 1).length,
    unanswered: changed.length - confirmed.length - uncertain,
  }
}
export function reportAgreement(rows: Episode[]) {
  // Missing labels are excluded from the denominator, even if a prediction was present.
  const snapshots = rows.filter(
    (e) => isChange(e) && e.snapshot?.version === 'personal-v1' && e.snapshot.first,
  )
  let hit = 0,
    miss = 0,
    falseAlarm = 0,
    negative = 0,
    unknown = 0
  for (const row of snapshots) {
    for (const r of reasons) {
      const hinted = row.snapshot!.hints.includes(r)
      if (row.reasons.includes(r)) {
        if (hinted) hit++
        else miss++
      } else if (row.denied?.includes(r)) {
        if (hinted) falseAlarm++
        else negative++
      } else if (hinted) unknown++
    }
  }
  return { n: snapshots.length, hit, miss, falseAlarm, negative, unknown }
}

export function comparePeriod(rows: Episode[], today: string, days: number) {
  const dayNumber = (day: string) => Date.parse(day + 'T00:00:00Z') / 86400000
  const end = dayNumber(today)
  const window = (delta: number) =>
    rows.filter((r) => {
      const ago = end - dayNumber(r.day)
      return ago >= days * delta && ago < days * (delta + 1) && r.outcome !== '待参加'
    })
  const period = window(0),
    previous = window(1)
  const current = summarize(period),
    prior = summarize(previous)
  const evidence = comparison(period)
  const unknown = current.results['未反馈'] + prior.results['未反馈']
  const enough = current.known >= 3 && prior.known >= 3
  // Bounds include every unreported held occasion as possibly completed.
  // A lower observed count alone can't distinguish loss of opportunity.
  const rateDrop =
    enough &&
    (current.results['照常'] + current.results['未反馈']) / current.held <
      prior.results['照常'] / prior.held
  const fewer = enough && current.held < prior.held
  const verdict = !enough
    ? '记录还不足以判断参与趋势'
    : rateDrop
      ? fewer
        ? '记录的机会和照常参与比例都下降了'
        : '照常参与比例下降了'
      : fewer
        ? '记录到的活动机会更少了'
        : '暂时不能确认参与比例下降'
  const detail = !enough
    ? '两个时段各需至少 3 次明确反馈。没记下来的活动不能算缺席。'
    : rateDrop
      ? unknown
        ? '即使把本期待反馈全算作照常、上期待反馈全算作改变，比例仍低于上期。'
        : '按各时段照常参与次数除以已举行次数比较。原因还要按场次核实。'
      : unknown
        ? '两段共 ' + unknown + ' 次待反馈，暂不下下降结论。'
        : '只有已举行的活动才纳入比较。数量变化不能直接说明偏好改变。'
  return { period, current, prior, evidence, verdict, detail, rateDrop, enough }
}
