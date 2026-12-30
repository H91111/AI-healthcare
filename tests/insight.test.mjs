import test from 'node:test'
import assert from 'node:assert/strict'
import { assess, explain } from '../src/insight.ts'
import { receive, sampleStream } from '../src/wearable.ts'

// The target is immediately after a leap day. Positive offsets denote earlier days.
const ago = (n) => new Date(Date.UTC(2024, 2, 1 - n)).toISOString().slice(0, 10)
const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-9, value + ' ≠ ' + expected)

test('按日历截取 14 或 28 天，保留缺口，重复日期取最新记录，不引用目标日和未来数据', () => {
  const days = [
    { date: ago(0), rhr: 71 },
    { date: ago(-1), rhr: 200 },
    { date: ago(1), rhr: 199 },
    { date: ago(14), rhr: 60 },
    { date: ago(15), rhr: 56 },
    { date: ago(28), rhr: 54 },
    { date: ago(29), rhr: 50 },
    { date: '2024-02-30', rhr: 300 },
    { date: ago(1), rhr: 70 },
    { date: ago(6), rhr: 64 },
  ]
  const short = assess(days, ago(0), 14).rows.rhr
  const long = assess(days, ago(0), 28).rows.rhr
  assert.deepEqual(short.metric, { count: 3, value: 71, baseline: 64, delta: 7 })
  assert.deepEqual(long.metric, { count: 5, value: 71, baseline: 60, delta: 11 })
  assert.equal(short.series.length, 14)
  assert.equal(short.series[0], 60)
  assert.deepEqual(short.series.slice(-2), [null, 70])
  assert.equal(long.series[0], 54)
  assert.equal(assess(days, ago(2)).level, 'empty')
  assert.equal(assess(days).date, ago(-1))
})

test('没有基线、只可展示中位数、零离散度与步数场景均不触发偏离', () => {
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: ago(i + 1),
    rhr: 60 + i,
    sleep: 7,
    steps: 1000 + i,
  }))
  const check = (n) => assess([...days.slice(0, n), { date: ago(0), rhr: 100, sleep: 3, steps: 50000 }])
  assert.equal(check(2).rows.rhr.metric.baseline, null)
  assert.equal(check(3).rows.rhr.metric.baseline, 61)
  assert.equal(check(6).level, 'learning')
  assert.equal(check(6).model, null)
  assert.deepEqual(check(7).tested, ['rhr'])
  assert.deepEqual(check(7).flags, ['rhr'])
  assert.equal(check(7).level, 'single')
  assert.equal(check(7).model, null)
  const invalid = assess([...days, { date: ago(0), steps: 0, rhr: 68.1, sleep: 25, hrv: NaN, resp: -1 }])
  assert.equal(invalid.level, 'empty')
  assert.equal(invalid.rows.steps.metric.value, 0)
  assert.equal(explain(invalid).review, false)
  const flat = assess([...days, { date: ago(0), sleep: 2 }])
  assert.equal(flat.level, 'learning')
  assert.deepEqual(flat.flags, [])
  assert.equal(explain(flat).review, false)
})

test('恰在四分位提示线时不越界，连续变化须每天同方向且各自有更早的基线', () => {
  // Eight values 60…67 have Q1=61.75, Q3=65.25, giving fences 56.5 and 70.5.
  const edge = Array.from({ length: 8 }, (_, i) => ({ date: ago(i + 1), hrv: 60 + i }))
  const direction = (hrv) => assess([...edge, { date: ago(0), hrv }]).rows.hrv.direction
  assert.equal(direction(56.5), null)
  assert.equal(direction(70.5), null)
  assert.equal(direction(56.4), 'low')
  assert.equal(direction(70.6), 'high')

  // Only the day two days ago can use the observation 16 days ago.
  const older = Array.from({ length: 6 }, (_, i) => ({ date: ago(i + 3), rhr: 60 + i }))
  const series = [
    ...older,
    { date: ago(16), rhr: 63 },
    { date: ago(2), rhr: 91 },
    { date: ago(1), rhr: 90 },
    { date: ago(0), rhr: 100 },
  ]
  const report = assess(series)
  assert.equal(report.level, 'repeat')
  assert.deepEqual(report.recurring, ['rhr'])
  assert.equal(report.rows.rhr.streak, 3)
  assert.equal(assess(series.filter((d) => d.date !== ago(16))).rows.rhr.streak, 2)
  assert.equal(assess(series.filter((d) => d.date !== ago(1))).rows.rhr.streak, 1)
  assert.equal(assess([...series, { date: ago(1), rhr: 40 }]).rows.rhr.streak, 1)
  assert.match(explain(report).evidence, /连续 3 天/)
})

test('三近邻识别单项均未越线的少见组合，并能核对具体参照日、距离和贡献', () => {
  // A synthetic, perfectly anti-correlated history. The query combines a high
  // heart rate with long sleep, both still inside their individual fences.
  const history = Array.from({ length: 14 }, (_, i) => ({
    date: ago(14 - i),
    rhr: 60 + i,
    sleep: 9.5 - i / 4,
  }))
  const query = { date: ago(0), rhr: 75, sleep: 10 }
  const result = assess([...history, query])
  assert.equal(result.level, 'pattern')
  assert.deepEqual(result.flags, [])
  assert.equal(explain(result).review, true)
  assert.equal(result.model.threshold, 1)
  assert.deepEqual(result.model.closest, [ago(7), ago(8), ago(6)])
  assert.deepEqual(
    result.model.matches,
    result.model.closest.map((date) => {
      const source = history.find((d) => d.date === date)
      return { date, values: result.model.keys.map((key) => source[key]) }
    }),
  )
  // In IQR units the three neighbour offsets are (8,9), (9,8), (7,10)
  // divided by 6.5. The squared contributions are 194 and 245.
  near(result.model.score, Math.sqrt(439 / (6 * 6.5 ** 2)))
  near(result.model.shares.find((s) => s.key === 'sleep').share, 245 / 439)
  near(result.model.shares.find((s) => s.key === 'rhr').share, 194 / 439)
  const familiar = assess([...history, { ...query, rhr: 66, sleep: 8 }])
  assert.equal(familiar.level, 'usual')
  assert.equal(explain(familiar).review, false)
})

test('历史近邻阈值按留一法校准，完全重合时贡献不产生 NaN', () => {
  // Within the group of four, each historical point has three identical
  // peers. Within the group of three, the third peer is one IQR away on both axes.
  const history = Array.from({ length: 7 }, (_, i) => ({
    date: ago(i + 1),
    rhr: i < 4 ? 60 : 70,
    sleep: i < 4 ? 7 : 8,
  }))
  const { model } = assess([...history, { date: ago(0), rhr: 70, sleep: 8 }])
  near(model.threshold, 2.5 / Math.sqrt(3))
  assert.equal(model.score, 0)
  assert.ok(model.shares.every((s) => s.share === 0))
  assert.equal(model.unusual, false)
})

test('各项历史各自充足但从未同日测量时不拼接，缺项时优先使用有足够共同日期的子集', () => {
  const history = Array.from({ length: 14 }, (_, i) => ({
    date: ago(i + 1),
    rhr: i < 7 ? 62 + i : null,
    hrv: i >= 7 ? 50 + i : null,
  }))
  const today = { date: ago(0), rhr: 65, hrv: 60, sleep: 7.5 }
  const disjoint = assess([...history, today])
  assert.deepEqual(disjoint.tested, ['rhr', 'hrv'])
  assert.equal(disjoint.model, null)
  const withSleep = history.map((day, i) => ({ ...day, sleep: 7 + i / 10, hrv: i >= 5 ? 50 + i : null }))
  const reduced = assess([...withSleep, today]).model
  assert.deepEqual(reduced.keys, ['sleep', 'hrv'])
  assert.equal(reduced.count, 9)
  assert.ok(reduced.closest.every((d) => d <= ago(6)))
  const onlyOne = assess([...withSleep, { date: ago(0), sleep: 7.5 }])
  assert.equal(onlyOne.model, null)
  assert.equal(onlyOne.level, 'usual')
})

test('单项复算重新选择近邻和校准提示线，原始记录及主判断不变', () => {
  const { history, summary, frames } = sampleStream('calm', ago(0))
  const { day } = receive(frames, summary)
  const all = [...history, { ...day, rhr: 110 }]
  const snapshot = structuredClone(all)
  const report = assess(all)
  assert.equal(report.model.unusual, true)
  assert.equal(report.model.comparisons.length, 4)
  const withoutPulse = report.model.comparisons.find((item) => item.key === 'rhr')
  assert.equal(withoutPulse.unusual, false)
  const reference = assess(all.map(({ rhr, ...other }) => other)).model
  near(withoutPulse.score, reference.score)
  near(withoutPulse.threshold, reference.threshold)
  assert.deepEqual(all, snapshot)
  assert.deepEqual(report.flags, ['rhr'])
  assert.equal(assess([...history, summary]).model.comparisons.length, 0)
})

test('四个腕上场景逐秒接入，运动和断流不得沿用静息读数，独立夜间指标始终参与分析', () => {
  for (const scenario of ['calm', 'shift', 'walk', 'poor']) {
    const { history, summary, frames } = sampleStream(scenario, ago(0))
    for (let n = 0; n <= frames.length; n++) {
      const { day } = receive(frames.slice(0, n), summary)
      const report = assess([...history, day], ago(0), 28)
      const interrupted = (scenario === 'walk' || scenario === 'poor') && n >= 11 && n < 48
      const expected = n < 8 || interrupted ? ['sleep', 'hrv'] : ['rhr', 'sleep', 'hrv', 'resp']
      const note = scenario + ' @ ' + n
      assert.deepEqual(report.model.keys, expected, note)
      assert.equal(report.model.count, 28, note)
      assert.deepEqual(report.flags, scenario === 'shift' ? expected : [], note)
      assert.equal(report.level, scenario === 'shift' ? 'multiple' : 'usual', note)
    }
  }
})
