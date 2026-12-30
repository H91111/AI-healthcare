import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitWorry, personalWorry } from '../src/journey/worry.ts'
import { syntheticHistory } from '../src/journey/personalModel.ts'
import { evaluateTrial, syntheticTrial } from '../src/journey/trialModel.ts'
import { freeze, review, blocked, answerChange } from '../src/journey/attribution.ts'
import { sampleJourney } from '../src/journey/logic.ts'
const target = '担心再痛'
const rows = sampleJourney('2026-12-30').episodes
const item = {
  ...rows[5],
  note: '',
  reasons: [],
  denied: [],
  feeling: '未知',
  pain: undefined,
  snapshot: undefined,
}
const at = rows[5].snapshot.at
const grouped = (k, n, yes) =>
  Array.from({ length: n }, (_, i) => {
    const x = Array(20).fill(0)
    x[k] = 1
    return { x, y: +(i < yes) }
  })
test('同类活动真实疼痛记录、上一场明确顾虑或改换活动方式都不能直接触发顾虑提示', () => {
  const past = rows.slice(0, 5)
  assert.ok(past.some((e) => e.pain))
  assert.ok(past.some((e) => e.reasons.includes(target)))
  for (const outcome of ['缩短', '换方式', '没去']) {
    const e = { ...item, outcome }
    const snapshot = freeze(e, past, at)
    assert.equal(snapshot.features[12], 1)
    assert.equal(snapshot.features[13], 1)
    assert.deepEqual(snapshot.hints, ['时间冲突'])
    assert.ok(!review({ ...e, snapshot }).ask.includes('impact'))
    assert.deepEqual(
      snapshot,
      freeze(
        { ...e, note: '我怕再痛', answers: { impact: '影响了选择' }, reasons: [target] },
        past,
        at,
      ),
    )
  }
})
test('验证通过的分组可以提示，换掉验证标签后撤销；三个结果对称，不写死某种变化', () => {
  for (const k of [0, 1, 2]) {
    const other = (k + 1) % 3
    const train = [...grouped(k, 8, 6), ...grouped(other, 8, 0)]
    const val = [...grouped(k, 5, 4), ...grouped(other, 5, 1)]
    const model = fitWorry(train, val)
    assert.equal(model.decide(train[0].x).suggest, true)
    assert.equal(model.decide(train.at(-1).x).suggest, false)
    const denied = val.map((r) => ({ ...r, y: 1 - r.y }))
    assert.equal(fitWorry(train, denied).decide(train[0].x).suggest, false)
    assert.equal(fitWorry(train, []).decide(train[0].x).suggest, false)
    assert.equal(fitWorry(train.slice(2, 8), val).decide(train[0].x).suggest, false)
  }
})
test('日常手记真实执行分组判断，训练段晚改答案不能泄露到验证段', () => {
  const sample = syntheticHistory('2026-12-30')
  const examples = [...grouped(0, 9, 7), ...grouped(2, 9, 0), ...grouped(0, 3, 3), ...grouped(2, 3, 0)]
  const history = examples.map(({ x, y }, i) => ({
    ...sample[i],
    outcome: x[0] ? '缩短' : '没去',
    reasons: y ? [target] : [],
    denied: y ? [] : [target],
    snapshot: { ...sample[i].snapshot, features: x },
  }))
  const next = { ...sample.at(-1), outcome: '缩短', snapshot: undefined }
  const snap = freeze(next, history, sample.at(-1).snapshot.at)
  assert.ok(snap.hints.includes(target))
  assert.ok(snap.evidence.some((line) => line.includes('验证记录')))
  assert.deepEqual(snap, freeze(next, [...history].reverse(), sample.at(-1).snapshot.at))
  const late = history.map((e) => ({ ...e, updatedAt: sample[25].updatedAt }))
  assert.equal(personalWorry(late, snap.features).suggest, false)
  assert.ok(!freeze(next, late, sample.at(-1).snapshot.at).hints.includes(target))
})
test('旧版线索保留为历史，不进入新追问；本人确认和排除使事后线索分开', () => {
  const e = { ...item, snapshot: { version: 'personal-v1', first: true, at, hints: [target] } }
  assert.deepEqual(freeze(e, [e], at), e.snapshot)
  assert.equal(review(e).ask.includes('impact'), false)
  const legacy = { ...e, answers: { worry: '有' } }
  assert.ok(review(legacy).ask.includes('impact'))
  const pos = answerChange(legacy, 'impact', '影响了选择')
  assert.equal(pos.answers.worry, undefined)
  assert.deepEqual(pos.reasons, [])
  for (const choice of ['有顾虑但没影响', '当时没有顾虑']) {
    const patch = answerChange(
      { ...legacy, reasons: ['时间冲突', target], primary: target },
      'impact',
      choice,
    )
    assert.deepEqual(patch.reasons, ['时间冲突'])
    assert.equal(patch.primary, undefined)
    assert.equal(blocked({ ...e, ...patch }, target), true)
    assert.equal(patch.denied, undefined)
  }
})
test('冻结对照的提示和测试标签不会改变分组或选择的策略，漏报计入分母', () => {
  const data = syntheticTrial()
  const report = evaluateTrial(data)
  const worry = report.labels.find((r) => r.reason === target)
  assert.deepEqual([worry.tuned.fp, worry.tuned.fn], [10, 2])
  assert.deepEqual([worry.optimized.fp, worry.optimized.fn], [4, 2])
  assert.equal(worry.optimized.fn + worry.optimized.tp, worry.testYes)
  assert.equal(worry.optimized.fp + worry.optimized.tn, worry.testNo)
  const swapped = data.map((row, i) => ({
    ...row,
    hints: [target],
    ...(i >= 76 ? { yes: row.no, no: row.yes } : {}),
  }))
  const other = evaluateTrial(swapped)
  assert.deepEqual(
    report.labels.map((l) => [l.policy, l.bands]),
    other.labels.map((l) => [l.policy, l.bands]),
  )
  assert.deepEqual(evaluateTrial([]).optimizedMacro, null)
  const trial = syntheticTrial().map((r, i) => (i >= 57 && i < 76 ? { ...r, yes: [], no: [] } : r))
  const sparse = evaluateTrial(trial).labels.find((l) => l.reason === target)
  assert.equal(sparse.optimized.fp, 0)
  assert.equal(sparse.optimized.fn, sparse.testYes)
})
