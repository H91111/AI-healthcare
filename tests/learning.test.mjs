import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createProfile, validateProfile } from '../server/schema.ts'
import { openStore } from '../server/storage.mjs'
import { freeze } from '../src/journey/attribution.ts'
import { ADAPTIVE, feedbackReport, observations, updateHints } from '../src/journey/adaptive.ts'
import { collectTrial, readTrial } from '../src/journey/trialData.ts'

const worry = '担心再痛'
const schedule = '时间冲突'
const stamp = (i, h) => new Date(2024, 2, 1 + i, h).toISOString()
const plan = (i, activity = '篮球') => ({
  id: randomUUID(),
  activity,
  day: new Date(Date.UTC(2024, 2, 1 + i)).toISOString().slice(0, 10),
  start: '15:00',
  minutes: 45,
  intent: '想参加',
  conflict: true,
  outcome: '没去',
  feeling: '未知',
  actual: 0,
  reasons: [],
  note: '',
  createdAt: stamp(i, 9),
  updatedAt: stamp(i, 19),
})

// Freeze a real prediction before adding this event's answers. No mock model
// outputs or hand-written feature vectors enter the test histories.
function record(rows, reason, answer, activity) {
  const i = rows.length
  const row = plan(i, activity)
  row.snapshot = freeze(row, rows, stamp(i, 16))
  if (answer === true) row.reasons = [reason]
  if (answer === false) row.denied = [reason]
  rows.push(row)
  return row
}

test('相同日程在不同本机账户中独立学习，反复排除可以静默提示，未知不算排除', () => {
  const store = openStore(':memory:')
  try {
    for (const id of ['a', 'b']) {
      const episodes = []
      for (let i = 0; i < 6; i++) record(episodes, schedule, id === 'a')
      const profile = validateProfile({ ...createProfile(), journey: { interests: [], episodes } })
      store.addAccount(id, id, new Uint8Array(16), new Uint8Array(64), createProfile())
      assert.equal(
        store.transaction(() => store.replace(id, 0, profile)),
        true,
      )
    }
    const input = plan(8)
    const predict = (id) => freeze(input, store.read(id).profile.journey.episodes, stamp(8, 16))
    const a = predict('a'),
      b = predict('b')
    assert.deepEqual(a.reference, [schedule])
    assert.deepEqual(b.reference, a.reference)
    assert.deepEqual(a.hints, [schedule])
    assert.deepEqual(b.hints, [])
    assert.deepEqual(predict('a'), a)
    const unknown = []
    for (let i = 0; i < 6; i++) record(unknown, schedule, undefined)
    assert.deepEqual(observations(unknown, schedule), [])
    assert.deepEqual(freeze(input, unknown, stamp(8, 16)).hints, [schedule])
  } finally {
    store.close()
  }
})

test('同一账户在篮球与摄影的相反顾虑反馈分别生效，历史顺序不改变结果', () => {
  const rows = []
  for (let i = 0; i < 8; i++) {
    record(rows, worry, true, '篮球')
    record(rows, worry, false, '摄影')
  }
  const ball = plan(20, '篮球'),
    photo = { ...ball, activity: '摄影' }
  const predicted = freeze(ball, rows, stamp(20, 16))
  assert.equal(predicted.reference.includes(worry), false)
  assert.equal(predicted.hints.includes(worry), true)
  assert.equal(freeze(photo, rows, stamp(20, 16)).hints.includes(worry), false)
  assert.deepEqual(freeze(ball, rows.slice().reverse(), stamp(20, 16)), predicted)
})

test('本人近期明确反馈反转时修正提示，不学习同一时刻重复的偏好切换', () => {
  const rows = []
  for (let i = 0; i < 12; i++) record(rows, worry, i >= 8)
  const next = plan(13)
  const snapshot = freeze(next, rows, stamp(13, 16))
  const decision = (items) =>
    updateHints(items, next.activity, snapshot.features, snapshot.reference).details.find(
      (d) => d.reason === worry,
    )
  assert.equal(decision(rows).rule, '近期变化')
  assert.ok(snapshot.hints.includes(worry))
  assert.ok(!snapshot.reference.includes(worry))
  assert.notEqual(decision(rows.map((r) => ({ ...r, updatedAt: stamp(12, 20) }))).rule, '近期变化')
  for (let i = 0; i < 5; i++) record(rows, worry, false)
  assert.ok(!freeze(plan(18), rows, stamp(18, 16)).hints.includes(worry))
})

test('排除、恢复、删除、更正均从当前手记重算，保留当时的预测及同场对照', () => {
  const rows = []
  for (let i = 0; i < 4; i++) record(rows, schedule, false)
  const old = structuredClone(rows)
  const next = plan(6)
  const hints = (history) => freeze(next, history, stamp(6, 16)).hints
  assert.deepEqual(hints(rows), [])
  const excluded = rows.map((r, i) => (i === 0 ? { ...r, skipLearning: true } : r))
  assert.deepEqual(hints(excluded), [schedule])
  assert.deepEqual(hints(rows.slice(1)), [schedule])
  delete excluded[0].skipLearning
  assert.deepEqual(hints(excluded), [])
  const revised = { ...rows[0], denied: [], reasons: [schedule], updatedAt: stamp(5, 18) }
  assert.deepEqual(hints([revised, ...rows.slice(1)]), [schedule])
  assert.deepEqual(freeze(revised, rows, stamp(5, 18)), old[0].snapshot)
  assert.deepEqual(rows, old)
})

test('不读取当前文字、确认或追问，也不读取晚到的更正、演示、重复及非首次记录', () => {
  const rows = []
  for (let i = 0; i < 4; i++) record(rows, schedule, false)
  const input = plan(6),
    at = stamp(6, 16)
  const baseline = freeze(input, rows, at)
  const answered = {
    ...input,
    reasons: [worry],
    denied: [schedule],
    note: '这次只是担心再疼',
    answers: { impact: '影响了选择' },
  }
  assert.deepEqual(freeze(answered, rows, at), baseline)
  const last = rows.at(-1)
  for (const change of [
    { updatedAt: at },
    { demo: true },
    { id: rows[0].id },
    { id: input.id },
    { snapshot: { ...last.snapshot, first: false } },
    { reasons: [schedule], denied: [schedule] },
  ]) {
    const filtered = freeze(input, [...rows.slice(0, -1), { ...last, ...change }], at)
    assert.deepEqual(filtered.hints, [schedule])
  }
})

test('同场统计只计有效双快照与明确标签，移除误报后的漏报仍计入新策略', () => {
  const rows = []
  for (let i = 0; i < 5; i++) record(rows, schedule, false)
  record(rows, schedule, true)
  const report = feedbackReport(rows, schedule)
  assert.deepEqual(report, {
    n: 6,
    previous: { tp: 1, fp: 5, tn: 0, fn: 0 },
    current: { tp: 0, fp: 4, tn: 1, fn: 1 },
  })
  const e = rows[0]
  assert.equal(e.snapshot.policy, ADAPTIVE)
  record(rows, worry, true)
  const more = [
    { ...e, skipLearning: true },
    { ...e, snapshot: { ...e.snapshot, first: false } },
    { ...e, snapshot: { ...e.snapshot, policy: 'precision-v2', reference: undefined } },
  ]
  assert.deepEqual(feedbackReport([...rows, ...more], schedule), report)
})

test('试用导出尊重学习排除，保留当前候选，不外发原文、对照或手记 ID', () => {
  const rows = []
  const study = { id: randomUUID(), startedAt: stamp(0, 7), paused: false }
  for (let i = 0; i < 6; i++) {
    const e = record(rows, schedule, false)
    e.note = '私密记录'
    e.trial = { studyId: study.id, yes: [], no: [schedule], at: stamp(i, 17) }
  }
  for (const [i, e] of rows.entries()) if (i !== 4) e.skipLearning = true
  assert.deepEqual(rows[4].snapshot.hints, [])
  assert.deepEqual(rows[4].snapshot.reference, [schedule])
  const journal = { ...createProfile(), journey: { study, interests: [], episodes: rows } }
  const { file, excluded } = collectTrial(validateProfile(journal).journey)
  assert.equal(excluded, 5)
  assert.equal(file.samples.length, 1)
  const text = JSON.stringify(file)
  assert.deepEqual(readTrial(text), file)
  assert.doesNotMatch(text, /私密记录|篮球|reference|skipLearning|updatedAt/)
  assert.ok(!text.includes(rows[4].id))
  assert.deepEqual(file.samples[0].hints, rows[4].snapshot.hints)
  assert.equal(file.samples[0].order, 0)
})
