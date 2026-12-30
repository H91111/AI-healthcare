import assert from 'node:assert/strict'
import test from 'node:test'
import { assess } from '../src/insight.ts'
import { sampleStream, receive } from '../src/wearable.ts'
import { compareRetest, retestFrames, retestLength } from '../src/watchRetest.ts'

const date = '2026-12-29'
const { history, summary, frames } = sampleStream('shift', date)
const first = receive(frames.slice(0, 8), summary).day
const usual = retestFrames('usual', first.steps)

test('复测独立接收 12 个新时间点，首测未就绪或新片段未收完均不输出比较', () => {
  assert.equal(usual.length, retestLength)
  assert.equal(usual[0].at, '08:01:00')
  assert.equal(usual.at(-1).at, '08:01:11')
  assert.deepEqual(usual, retestFrames('usual', first.steps))
  const unavailable = receive(frames.slice(0, 7), summary).day
  assert.equal(compareRetest(history, unavailable, 14, usual).comparison, null)
  for (let i = 0; i < retestLength; i++) {
    const { count, comparison } = compareRetest(history, first, 14, usual.slice(0, i))
    assert.equal(count, i)
    assert.equal(comparison, null)
  }
})

test('两种窗口复测均保留首测及前夜汇总，按同一历史提示线区分回落和持续偏离', () => {
  const snapshot = structuredClone({ history, first })
  for (const period of [14, 28]) {
    const before = assess([...history, first], date, period)
    const { comparison: after } = compareRetest(history, first, period, usual)
    const { comparison: high } = compareRetest(
      history,
      first,
      period,
      retestFrames('elevated', first.steps),
    )
    for (const k of ['rhr', 'resp']) {
      assert.equal(before.rows[k].direction, 'high')
      assert.equal(after.rows[k].direction, null)
      assert.equal(high.rows[k].direction, 'high')
      assert.deepEqual(before.rows[k].band, after.rows[k].band)
      assert.deepEqual(before.rows[k].band, high.rows[k].band)
    }
    for (const k of ['sleep', 'hrv', 'steps']) {
      assert.deepEqual(after.rows[k], before.rows[k])
      assert.deepEqual(high.rows[k], before.rows[k])
    }
    assert.equal(after.rows.rhr.metric.value, 68)
    assert.equal(after.rows.resp.metric.value, 15)
  }
  assert.deepEqual({ history, first }, snapshot)
})

test('信号不稳或最新帧不可用时不沿用首测，复用 8 个有效点的判定门槛', () => {
  const broken = retestFrames('unstable', first.steps)
  const check = (frames) => compareRetest(history, first, 14, frames)
  assert.deepEqual(check(broken), { count: 6, comparison: null })
  assert.deepEqual(check([...usual.slice(0, -1), broken.at(-1)]), { count: 11, comparison: null })
  const seven = usual.slice(5)
  assert.equal(check([...seven, seven[0]]).comparison, null)
  assert.equal(check([...seven, usual[0]]).comparison.rows.rhr.metric.value, 68)
})
