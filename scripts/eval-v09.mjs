// Prequential replay of the two daily policies. No database or imported files.
import assert from 'node:assert/strict'
import { freeze } from '../src/journey/attribution.ts'
import { syntheticHistory } from '../src/journey/personalModel.ts'
import { reasons } from '../src/journey/types.ts'

const labels = reasons.filter((r) => r !== '其他')
const today = '2026-12-30'
// The previous study used multipliers 1..128. Reserve these before running a model.
const panel = (offset, count) =>
  Array.from({ length: count }, (_, i) => Math.imul(2048 + offset + i, 0x9e3779b1) >>> 0)
export const developmentSeeds = panel(0, 16)
export const initialSeeds = panel(16, 32)
export const finalSeeds = panel(48, 64)

// Only fields the journal has seen at the instant the outcome is recorded.
// In particular, strip even syntheticHistory's precomputed feature vector.
function beforeFeedback(row, at) {
  const { id, activity, day, start, minutes, intent, conflict, outcome, createdAt } = row
  return {
    id,
    activity,
    day,
    start,
    minutes,
    intent,
    conflict,
    outcome,
    createdAt,
    updatedAt: at,
    demo: true,
    reasons: [],
    feeling: '未知',
    note: '',
  }
}

export function replay(rows, predict = freeze) {
  const prior = []
  const ids = new Set()
  return rows.map((row) => {
    const at = row.snapshot.at
    const cutoff = Math.min(Date.parse(at), Date.parse(row.day + 'T' + row.start))
    assert.ok(row.demo && !ids.has(row.id) && Number.isFinite(cutoff))
    ids.add(row.id)
    assert.ok(
      Date.parse(row.createdAt) <= Date.parse(at) && Date.parse(at) <= Date.parse(row.updatedAt),
    )
    assert.ok(!prior.length || Date.parse(prior.at(-1).updatedAt) < cutoff, '反馈必须先于下一次预测')
    const snap = predict(beforeFeedback(row, at), prior, at)
    assert.ok(snap?.first && Array.isArray(snap.reference) && Array.isArray(snap.hints))
    const v08 = [...snap.reference]
    const v09 = [...snap.hints]
    // Reveal this answer only now, and keep the actual preceding predictions.
    const yes = row.reasons
    const no = row.denied ?? []
    assert.ok(!yes.some((r) => no.includes(r)))
    prior.push({ ...row, snapshot: snap })
    return { yes, no, v08, v09 }
  })
}

const ratio = (a, b) => (b ? a / b : null)
const empty = () => ({ tp: 0, fp: 0, fn: 0, tn: 0 })
function metrics({ tp, fp, fn, tn }) {
  return {
    tp,
    fp,
    fn,
    tn,
    falsePositiveRate: ratio(fp, fp + tn),
    falseNegativeRate: ratio(fn, fn + tp),
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    f1: ratio(2 * tp, 2 * tp + fp + fn),
  }
}

function compare(people, targets) {
  const v08 = empty()
  const v09 = empty()
  const perUser = { bothLower: 0, oneLower: 0, tradeoff: 0, unchanged: 0, worse: 0 }
  let comparableUsers = 0,
    answeredUsers = 0,
    unknown = 0
  for (const records of people) {
    const beforeFP = v09.fp - v08.fp
    const beforeFN = v09.fn - v08.fn
    let positives = 0,
      negatives = 0
    for (const row of records) {
      for (const r of targets) {
        const yes = row.yes.includes(r)
        if (!yes && !row.no.includes(r)) {
          unknown++
          continue
        }
        if (yes) positives++
        else negatives++
        // No suggestion is scored as a miss for every confirmed positive.
        v08[row.v08.includes(r) ? (yes ? 'tp' : 'fp') : yes ? 'fn' : 'tn']++
        v09[row.v09.includes(r) ? (yes ? 'tp' : 'fp') : yes ? 'fn' : 'tn']++
      }
    }
    if (positives + negatives) answeredUsers++
    if (positives && negatives) {
      comparableUsers++
      // Identical denominators within each user allow direct comparison of counts.
      const fp = v09.fp - v08.fp - beforeFP
      const fn = v09.fn - v08.fn - beforeFN
      if (fp < 0 && fn < 0) perUser.bothLower++
      else if (fp === 0 && fn === 0) perUser.unchanged++
      else if (fp <= 0 && fn <= 0) perUser.oneLower++
      else if (fp >= 0 && fn >= 0) perUser.worse++
      else perUser.tradeoff++
    }
  }
  assert.equal(v08.tp + v08.fn, v09.tp + v09.fn)
  assert.equal(v08.fp + v08.tn, v09.fp + v09.tn)
  return {
    answeredUsers,
    comparableUsers,
    perUser,
    unknown,
    evaluated: v08.tp + v08.fp + v08.fn + v08.tn,
    v08: metrics(v08),
    v09: metrics(v09),
    delta: { fp: v09.fp - v08.fp, fn: v09.fn - v08.fn },
  }
}

export function summarize(people) {
  const byLabel = Object.fromEntries(labels.map((r) => [r, compare(people, [r])]))
  const comparable = Object.values(byLabel).filter(({ v08: m }) => m.tp + m.fn && m.fp + m.tn)
  const macro = (key) =>
    ratio(
      comparable.reduce((n, l) => n + l[key].f1, 0),
      comparable.length,
    )
  return {
    users: people.length,
    episodes: people.reduce((n, rows) => n + rows.length, 0),
    overall: compare(people, labels),
    macroF1: { compared: comparable.length, v08: macro('v08'), v09: macro('v09') },
    labels: byLabel,
  }
}

// A separate, deliberately simple switch test, not a population estimate.
// Both writers see the same schedule. Only the two explicit answers differ.
export function driftPair() {
  const schedule = syntheticHistory(today, 0x901a)
  return [0, 1].map((person) =>
    schedule.map((row, i) => {
      const basketball = i % 2 === 0
      const swap = i >= 48
      const concern = (basketball !== swap) === (person === 0)
      return {
        ...beforeFeedback(row, row.snapshot.at),
        activity: basketball ? '篮球' : '摄影',
        minutes: 45,
        intent: '想参加',
        conflict: false,
        outcome: ['换方式', '没去', '缩短'][i % 3],
        updatedAt: row.updatedAt,
        snapshot: { at: row.snapshot.at },
        reasons: [concern ? '担心再痛' : '兴趣变化'],
        denied: [concern ? '兴趣变化' : '担心再痛'],
      }
    }),
  )
}

export function evaluate(development, initial = false) {
  const seedValues = development ? developmentSeeds : initial ? initialSeeds : finalSeeds
  const standard = seedValues.map((seed) => replay(syntheticHistory(today, seed)))
  const drift = driftPair().map((rows) => replay(rows))
  const period = (people, from, to) => summarize(people.map((rows) => rows.slice(from, to)))
  return {
    scope: '仅模拟每日候选。两版先预测，再看本人的明确反馈。结果不代表真实用户准确率。',
    phase: development ? '开发回归' : initial ? '首轮种子回归' : '独立种子复核',
    seedValues,
    comparison: 'v08 与 v09 为同一场次的两版日常候选。delta 为新版减旧版。留空不计分。',
    aggregation:
      'overall 合并六项明确回答。comparableUsers 为有正负对照的人数，单类回答也计入误报或漏报。宏 F1 只平均汇总后正负例都存在的原因。',
    standard: {
      cold: period(standard, 0, 24),
      later: period(standard, 24, 96),
      all: summarize(standard),
    },
    drift: {
      scope:
        '固定构造的两人换偏好案例，两人同样的活动安排下分别报告相反的顾虑和兴趣标签。第 49 次开始互换。各阶段沿用先前历史。',
      before: period(drift, 0, 48),
      first12: period(drift, 48, 60),
      later: period(drift, 60, 96),
    },
  }
}

if (import.meta.main) {
  assert.ok(
    process.argv.length <= 3 &&
      process.argv.slice(2).every((arg) => ['--development', '--initial-panel'].includes(arg)),
    '仅支持 --development 或 --initial-panel',
  )
  console.log(
    JSON.stringify(
      evaluate(process.argv.includes('--development'), process.argv.includes('--initial-panel')),
      null,
      2,
    ),
  )
}
