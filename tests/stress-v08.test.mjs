import assert from 'node:assert/strict'
import { test } from 'node:test'
import { seeds, finalSeeds, summarize } from '../scripts/stress-v08.mjs'

const report = (testYes, testNo, tuned, optimized) => ({
  split: { test: 5 },
  labels: [{ reason: '担心再痛', testYes, testNo, tuned, optimized }],
  macroF1: { tuned: null },
  optimizedMacro: null,
})

test('两种压力测试各使用独立的 32 组种子，避开旧演示', () => {
  assert.equal(seeds.length, 64)
  assert.equal(new Set(seeds).size, 64)
  assert.ok(!seeds.includes(20261230))
  assert.equal(new Set([...seeds, ...finalSeeds, 20261230]).size, 129)
})

test('合并时保留纯负例轮次中的误报，未回答和缺乏配对策略的样本分别报告', () => {
  const result = summarize([
    report(2, 1, { tp: 2, fn: 0, fp: 1, tn: 0 }, { tp: 1, fn: 1, fp: 0, tn: 1 }),
    report(0, 4, { tp: 0, fn: 0, fp: 2, tn: 2 }, { tp: 0, fn: 0, fp: 1, tn: 3 }),
    report(2, 3, null, null),
  ])
  const { worry } = result
  assert.equal(result.testRows, 15)
  assert.equal(worry.unanswered, 3)
  assert.equal(worry.noPairedModel, 5)
  assert.equal(worry.evaluated, 7)
  assert.equal(worry.shareOfAnswered, 7 / 12)
  assert.deepEqual(worry.delta, { fp: -2, fn: 1 })
  assert.equal(worry.v07.precision, 2 / 5)
  assert.equal(worry.v08.recall, 1 / 2)
  assert.deepEqual(result.pooledMacroF1, { compared: 1, v07: 4 / 7, v08: 1 / 2 })
})

test('样本不足时保留空值；发现计分错位则拒绝合并', () => {
  const result = summarize([report(0, 0, null, null)])
  assert.equal(result.worry.v08.precision, null)
  assert.deepEqual(result.pooledMacroF1, { compared: 0, v07: null, v08: null })
  const counts = { tp: 2, fn: 0, fp: 1, tn: 0 }
  assert.throws(() => summarize([report(2, 1, counts, { ...counts, tp: 1 })]))
})
