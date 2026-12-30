import test from 'node:test'
import assert from 'node:assert/strict'
import { frameCount, receive, sampleStream } from '../src/wearable.ts'

const date = '2024-03-01'

test('同一日期共享 28 天既往指标，跨闰日不漂移，未接收时没有即时读数', () => {
  const { history, summary, frames } = sampleStream('calm', date)
  assert.equal(history.length, 28)
  assert.equal(history[0].date, '2024-02-02')
  assert.equal(history.at(-1).date, '2024-02-29')
  assert.deepEqual(sampleStream('shift', date).history, history)
  assert.deepEqual(sampleStream('calm', '2024-03-02').history.slice(0, -1), history.slice(1))
  assert.throws(() => sampleStream('calm', '2023-02-29'), RangeError)
  assert.equal(frames.length, frameCount)
  assert.equal(frames[0].at, '08:00:00')
  assert.equal(frames.at(-1).at, '08:00:59')
  assert.deepEqual(receive([], summary).day, { ...summary, rhr: null, resp: null, steps: null })
})

test('偏移样本在第八帧具备同时比较四项指标的条件，日汇总不来自秒级信号', () => {
  const { history, summary, frames } = sampleStream('shift', date)
  assert.equal(receive(frames.slice(0, 7), summary).ready, false)
  const { ready, day } = receive(frames.slice(0, 8), summary)
  assert.equal(ready, true)
  assert.equal(day.hrv, summary.hrv)
  assert.equal(day.sleep, summary.sleep)
  for (const key of ['sleep', 'hrv', 'rhr', 'resp']) {
    const values = history.map((d) => d[key]).sort((a, b) => a - b)
    assert.ok(values[20] > values[7])
    assert.ok(['sleep', 'hrv'].includes(key) ? day[key] < values[0] : day[key] > values.at(-1))
  }
})

test('步行时累计步数，活动帧不用于静息统计，最新活动帧立即隐藏旧值', () => {
  const { frames, summary } = sampleStream('walk', date)
  const at = (n) => receive(frames.slice(0, n), summary)
  assert.equal(at(10).ready, true)
  assert.equal(at(11).day.rhr, null)
  assert.equal(at(11).day.resp, null)
  assert.equal(at(40).moving, 30)
  assert.equal(at(40).windowCount, 0)
  assert.ok(at(40).day.steps > at(10).day.steps)
  assert.ok(frames[30].hr > frames[9].hr)
  assert.equal(at(47).ready, false)
  assert.equal(at(48).ready, true)
  assert.ok(at(48).day.rhr < frames[30].hr)
})

test('松动、断流和恢复互斥，信号恢复后需重新积累八个有效点', () => {
  const { frames, summary } = sampleStream('poor', date)
  for (let n = 1; n <= frames.length; n++) {
    const row = receive(frames.slice(0, n), summary)
    assert.equal(row.valid + row.lost + row.loose + row.moving, n)
    if (n >= 11 && n <= 47) {
      assert.equal(row.ready, false)
      assert.equal(row.day.rhr, null)
      assert.equal(row.day.resp, null)
    }
  }
  const restored = receive(frames.slice(0, 48), summary)
  assert.equal(restored.loose, 13)
  assert.equal(restored.lost, 17)
  assert.equal(restored.windowCount, 8)
  assert.equal(restored.ready, true)
})

test('接收端按秒去重并允许迟到的有效读数补缺，低质量和无效数据不污染中位数', () => {
  const { frames, summary } = sampleStream('calm', date)
  const sequence = frames.slice(0, 8).map((f, i) => ({ ...f, hr: i === 0 ? 160 : 70, resp: 14.78 }))
  const incomplete = [...sequence.slice(1), sequence[4], sequence[5]].reverse()
  const pending = receive(incomplete, summary)
  assert.equal(pending.lost, 1)
  assert.equal(pending.ready, false)
  const recovered = receive([...incomplete, sequence[0]], summary)
  assert.equal(recovered.valid, 8)
  assert.equal(recovered.day.rhr, 70)
  assert.equal(recovered.day.resp, 14.8)
  const broken = receive([...sequence, { ...frames[8], hr: NaN }], summary)
  assert.equal(broken.ready, false)
  assert.equal(broken.loose, 1)
})
