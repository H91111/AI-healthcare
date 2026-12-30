import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze, recommend } from '../src/engine.ts'

test('按日历日比较，剔除过期值、重复记录和当前值，忽略异常日期', () => {
  const { metrics } = analyze([
    { date: '2026-02-28', rhr: 86 },
    { date: '2026-02-13', rhr: 46 },
    { date: '2026-02-14', rhr: 70 },
    { date: '2026-02-20', rhr: 68 },
    { date: '2026-02-20', rhr: 72 },
    { date: '2026-02-25', rhr: 110 },
    { date: '2026-02-30', rhr: 45 },
  ])
  assert.deepEqual(metrics.rhr, { value: 86, baseline: 72, delta: 14, count: 3 })
})

test('缺失与实测的零步分开处理，各项指标独立计算基线', () => {
  const { metrics } = analyze([
    { date: '2026-01-30', sleep: 7.1, steps: 0, rhr: 60 },
    { date: '2026-01-31', sleep: 6.9, steps: 2000, rhr: 0 },
    { date: '2026-02-01', sleep: 7.5, steps: 3000, rhr: NaN },
    { date: '2026-02-02', sleep: 7.3, steps: null, rhr: 70 },
    { date: '2026-02-03', sleep: 6.6, rhr: 62 },
  ])
  assert.deepEqual(metrics.steps, { value: null, baseline: 2000, delta: null, count: 3 })
  assert.deepEqual(metrics.sleep, { value: 6.6, baseline: 7.2, delta: -0.6, count: 4 })
  assert.deepEqual(metrics.rhr, { value: 62, baseline: null, delta: null, count: 2 })
})

test('初次使用不编造测量结果，时间不够时没有超时推荐', () => {
  assert.deepEqual(analyze([]).metrics.sleep, { value: null, baseline: null, delta: null, count: 0 })
  assert.equal(recommend(undefined, [], 2).length, 0)
  const short = recommend({ energy: 1, mood: 3 }, [], 5)
  assert.ok(short.length >= 2 && short.every((item) => item.minutes <= 5))
  assert.equal(short[0].id, 'sound')
})

test('喜欢和拒绝会改变后续顺序，未评价不视为拒绝', () => {
  const checkIn = { energy: 3, mood: 4 }
  const baseline = recommend(checkIn)
  const first = baseline[0].id
  const second = baseline[1].id
  const positive = recommend(checkIn, [{ activityId: second, rating: 1 }])
  const negative = recommend(checkIn, [{ activityId: first, rating: -1 }])
  assert.equal(positive[0].id, second)
  assert.match(positive[0].reason, /喜欢/)
  assert.notEqual(negative[0].id, first)
  assert.deepEqual(recommend(checkIn, [{ activityId: first, rating: 0 }]), baseline)
})

test('仅在有效天数足够、历史有波动时标出变化', () => {
  const days = [68, 70, 69, 71, 69, 73, 67, 92].map((rhr, i) => ({
    date: '2026-01-0' + (i + 1),
    rhr,
    sleep: 7,
    steps: 3000,
  }))
  assert.deepEqual(analyze(days).changes, ['静息心率'])
  assert.deepEqual(analyze(days.slice(1)).changes, [])
  assert.deepEqual(analyze(days.map((d) => ({ ...d, rhr: 70 }))).changes, [])
})
