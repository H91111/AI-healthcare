import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evaluateTrial, syntheticTrial } from '../src/journey/trialModel.ts'

const target = '当时不适'
const history = (n, participant = 'A') =>
  Array.from({ length: n }, (_, order) => ({
    order,
    participant,
    features: Array(20).fill(0),
    hints: order % 2 ? [] : [target],
    yes: order % 2 ? [] : [target],
    no: order % 2 ? [target] : [],
  }))
const first = (rows) => evaluateTrial(rows).labels.find((l) => l.reason === target)

test('空白试用不产生虚假准确率，样本不足时不训练', () => {
  const report = evaluateTrial([])
  assert.equal(report.mode, 'empty')
  assert.equal(report.compared, 0)
  assert.deepEqual(report.macroF1, { rules: null, fixed: null, tuned: null })
  assert.equal(report.labels.length, 6)
  assert.ok(report.labels.every((l) => !l.threshold && !l.rules && !l.fixed && !l.tuned))
  assert.equal(first(history(19)).tuned, null)
  const imbalanced = history(20)
  for (const row of imbalanced.slice(0, 9)) {
    row.yes = [target]
    row.no = []
  }
  assert.equal(first(imbalanced).threshold, null)
})

test('只训练明确回答的标签，允许重叠，未回答没有负例或预测分', () => {
  const rows = history(20)
  rows[0].yes.push('时间冲突')
  rows[1].no.push('时间冲突')
  rows[16].yes = []
  const report = evaluateTrial(rows)
  const time = report.labels.find((l) => l.reason === '时间冲突')
  const symptom = first(rows)
  assert.deepEqual([time.positive, time.negative, time.rules], [1, 1, null])
  assert.deepEqual(
    [symptom.positive, symptom.negative, symptom.tuned.tp, symptom.tuned.fp],
    [9, 10, 1, 2],
  )
  assert.equal(report.compared, 1)
  assert.equal(
    report.labels.some((l) => l.reason === '其他'),
    false,
  )
})

test('单人严格按序拆分，对相同测试项计算混淆矩阵与宏 F1，平局阈值靠近 0.65', () => {
  const rows = history(20)
  const original = structuredClone(rows)
  const report = evaluateTrial(rows)
  assert.deepEqual(rows, original)
  assert.deepEqual(evaluateTrial([...rows].reverse()), report)
  assert.equal(report.mode, 'time')
  assert.deepEqual(report.split, { train: 12, validation: 4, test: 4 })
  const label = first(rows)
  assert.deepEqual(
    [
      label.trainYes,
      label.trainNo,
      label.validationYes,
      label.validationNo,
      label.testYes,
      label.testNo,
    ],
    [6, 6, 2, 2, 2, 2],
  )
  assert.equal(label.threshold, 0.5)
  assert.equal(label.canTune, true)
  assert.equal(label.fixed.precision, null)
  assert.deepEqual(label.tuned, { tp: 2, fp: 2, tn: 0, fn: 0, precision: 0.5, recall: 1, f1: 2 / 3 })
  assert.deepEqual(report.macroF1, { rules: 1, fixed: 0, tuned: 2 / 3 })
})

test('验证样本不足回退固定阈值，测试缺乏正负对照不进入宏 F1', () => {
  const rows = history(20)
  rows[12].yes = []
  assert.equal(first(rows).canTune, false)
  assert.equal(first(rows).threshold, 0.65)
  assert.deepEqual(first(rows).fixed, first(rows).tuned)
  for (const row of rows.slice(16)) row.no = []
  assert.equal(first(rows).comparable, false)
  assert.equal(evaluateTrial(rows).macroF1.rules, null)
  assert.equal(evaluateTrial(rows).macroF1.tuned, null)
})

test('两人整人留测，三人以上三组参与者互斥，输入顺序不影响结果', () => {
  const a = history(24, 'A')
  const b = history(16, 'B')
  const c = history(8, 'C')
  const duo = evaluateTrial([...b, ...a])
  assert.equal(duo.mode, 'participants')
  assert.deepEqual(duo.split, { train: 18, validation: 6, test: 16 })
  const trio = evaluateTrial([...b, ...c, ...a])
  assert.equal(trio.participants, 3)
  assert.deepEqual(trio.split, { train: 24, validation: 16, test: 8 })
  assert.deepEqual(trio.users, { train: 1, validation: 1, test: 1 })
  assert.deepEqual(evaluateTrial([...a, ...b, ...c]), trio)
  const extra = history(8, 'D')
  assert.deepEqual(evaluateTrial([...a, ...b, ...c, ...extra]).users, {
    train: 2,
    validation: 1,
    test: 1,
  })
})

test('替换测试答案和原有提示都不改变训练和验证产生的阈值', () => {
  for (const rows of [
    history(20),
    [...history(20), ...history(8, 'B')],
    [...history(20), ...history(8, 'B'), ...history(8, 'C')],
  ]) {
    const report = evaluateTrial(rows)
    const label = first(rows)
    const changed = structuredClone(rows)
    for (const row of changed.slice(-report.split.test)) {
      row.yes = []
      row.no = [target]
    }
    for (const row of changed) row.hints = [target]
    assert.equal(label.threshold, first(changed).threshold)
    assert.equal(first(changed).testYes, 0)
    assert.equal(first(changed).tuned.fp, report.split.test)
  }
})

test('序号冲突、矛盾回答、向量异常、演示混入均拒绝', () => {
  const [row] = history(1)
  assert.throws(() => evaluateTrial([row, row]), /重复/)
  assert.throws(() => evaluateTrial([{ ...row, order: -1 }]), /顺序/)
  assert.throws(() => evaluateTrial([{ ...row, no: [target] }]), /回答/)
  for (const features of [[0], Array(20).fill(1.1), Array(20).fill(NaN)])
    assert.throws(() => evaluateTrial([{ ...row, features }]), /向量/)
  assert.throws(() => evaluateTrial([...syntheticTrial(), row]), /模拟/)
})

test('独立的模拟试验可复现且包含漏报，统计不使用测试集重新拟合', () => {
  const rows = syntheticTrial()
  assert.deepEqual(rows, syntheticTrial())
  const report = evaluateTrial(rows)
  assert.equal(report.compared, 6)
  assert.deepEqual(report.split, { train: 57, validation: 19, test: 20 })
  assert.ok(report.labels.some((l) => l.tuned.fn > 0))
  assert.deepEqual(report, evaluateTrial([...rows].reverse()))
  const changed = structuredClone(rows)
  for (const r of changed.slice(76)) {
    const yes = r.yes
    r.yes = r.no
    r.no = yes
  }
  const replay = evaluateTrial(changed)
  assert.deepEqual(
    replay.labels.map((l) => l.threshold),
    report.labels.map((l) => l.threshold),
  )
  for (let i = 0; i < report.labels.length; i++) {
    const original = report.labels[i].tuned
    const inverted = replay.labels[i].tuned
    assert.deepEqual(
      [original.tp, original.tn, original.fp, original.fn],
      [inverted.fp, inverted.fn, inverted.tp, inverted.tn],
    )
  }
})
