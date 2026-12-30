import assert from 'node:assert/strict'
import test from 'node:test'
import {
  developmentSeeds,
  initialSeeds,
  finalSeeds,
  replay,
  driftPair,
  summarize,
} from '../scripts/eval-v09.mjs'
import { seeds, finalSeeds as oldFinalSeeds } from '../scripts/stress-v08.mjs'
import { syntheticHistory } from '../src/journey/personalModel.ts'

const target = '担心再痛'
const other = '兴趣变化'
const predict = () => ({ first: true, hints: [target], reference: [other] })

test('开发、独立种子、v0.8 各组和固定偏好漂移案例互斥', () => {
  assert.equal(developmentSeeds.length, 16)
  assert.equal(initialSeeds.length, 32)
  assert.equal(finalSeeds.length, 64)
  const all = [
    ...developmentSeeds,
    ...initialSeeds,
    ...finalSeeds,
    ...seeds,
    ...oldFinalSeeds,
    20261230,
    0x901a,
  ]
  assert.equal(new Set(all).size, all.length)
})

test('逐场预测前拿不到当前答案、备注、评分、未来快照，下一场只接收已揭晓的历史', () => {
  const rows = syntheticHistory('2026-12-30', developmentSeeds[0]).slice(0, 3)
  const untouched = structuredClone(rows)
  let i = 0
  const output = replay(rows, (row, history, at) => {
    assert.equal(history.length, i)
    assert.equal(row.id, rows[i].id)
    assert.equal(row.updatedAt, at)
    assert.equal(at, rows[i].snapshot.at)
    assert.deepEqual(row.reasons, [])
    assert.equal(row.note, '')
    assert.equal(row.feeling, '未知')
    for (const key of [
      'actual',
      'pain',
      'answers',
      'primary',
      'denied',
      'snapshot',
      'joy',
      'trial',
      'again',
    ])
      assert.equal(key in row, false)
    if (i) {
      assert.deepEqual(history[i - 1].snapshot, predict())
      assert.deepEqual(history[i - 1].reasons, rows[i - 1].reasons)
      assert.deepEqual(history[i - 1].denied, rows[i - 1].denied)
    }
    i++
    return predict()
  })
  assert.deepEqual(rows, untouched)
  assert.equal(output.length, 3)
  assert.throws(() => replay([...rows].reverse(), predict), /反馈必须先于/)
  assert.throws(() => replay([rows[0], rows[0]], predict))
  assert.throws(() => replay([{ ...rows[0], reasons: [target], denied: [target] }], predict))
  assert.throws(() => replay(rows, () => ({ first: true, hints: [] })))
})

test('按人隔离，漂移前后保持相同可见输入，只在第 49 场切换活动所对应的回答', () => {
  const [a, b] = driftPair()
  let start = 0
  const queries = []
  for (const rows of [a, b]) {
    const plans = []
    replay(rows, (plan, history) => {
      if (!history.length) start++
      plans.push(plan)
      return predict()
    })
    queries.push(plans)
  }
  assert.equal(start, 2)
  assert.deepEqual(queries[0], queries[1])
  assert.equal(a.length, 96)
  assert.deepEqual(a[46].reasons, [target])
  assert.deepEqual(a[48].reasons, [other])
  for (const [i, row] of a.entries()) {
    assert.deepEqual(row.reasons, b[i].denied)
    assert.deepEqual(row.denied, b[i].reasons)
  }
})

test('误报率和漏报率只按各自明确的分母统计，无人作答时留空，单类用户仍计入错误', () => {
  const make = (yes, no, v08 = [], v09 = []) => ({ yes, no, v08, v09 })
  const result = summarize([
    [make([target], [other], [other], [target]), make([other], [target], [target], [other])],
    [make([], [target], [], [target])],
    [make([], [], [target], [target])],
  ])
  const w = result.labels[target]
  assert.equal(w.comparableUsers, 1)
  assert.equal(w.perUser.bothLower, 1)
  assert.equal(result.overall.perUser.bothLower, 1)
  assert.equal(w.answeredUsers, 2)
  assert.equal(w.unknown, 1)
  assert.equal(w.evaluated, 3)
  assert.equal(w.v08.fp, 1)
  assert.equal(w.v08.falsePositiveRate, 1 / 2)
  assert.equal(w.v08.falseNegativeRate, 1)
  assert.equal(w.v09.falseNegativeRate, 0)
  assert.equal(w.v09.f1, 2 / 3)
  assert.deepEqual(w.delta, { fp: 0, fn: -1 })
  assert.equal(result.labels.时间冲突.v08.f1, null)
  assert.equal(result.overall.evaluated, 5)
  assert.equal(result.overall.unknown, 19)
  assert.equal(result.overall.v09.f1, 4 / 5)
  assert.equal(result.macroF1.compared, 2)
  assert.equal(result.macroF1.v09, (1 + 2 / 3) / 2)
  assert.equal(summarize([]).macroF1.v09, null)
})

test('逐人区分两种错误同时改善、此消彼长及同时退步，不能只看合并总数', () => {
  const pair = (oldPositive, newPositive, oldNegative, newNegative) => [
    { yes: [target], no: [], v08: oldPositive, v09: newPositive },
    { yes: [], no: [target], v08: oldNegative, v09: newNegative },
  ]
  const on = [target]
  const off = []
  const result = summarize([
    pair(off, on, on, off),
    pair(off, on, off, off),
    pair(off, on, off, on),
    pair(on, on, on, on),
    pair(on, off, off, on),
  ])
  assert.deepEqual(result.labels[target].perUser, {
    bothLower: 1,
    oneLower: 1,
    tradeoff: 1,
    unchanged: 1,
    worse: 1,
  })
})
