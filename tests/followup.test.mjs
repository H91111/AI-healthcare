import test from 'node:test'
import assert from 'node:assert/strict'
import { assess } from '../src/insight.ts'
import {
  addRetest,
  compareReading,
  compareTest,
  describe,
  finish,
  orderedTests,
  originalLabel,
  readingSeries,
  progress,
  snapshot,
} from '../src/followup.ts'

const at = (minutes) => new Date(Date.UTC(2024, 2, 1, 8, minutes)).toISOString()
const entry = {
  date: '2024-03-01',
  rhr: 95,
  sleep: 0,
  hrv: null,
  steps: 7000,
  source: '手动',
  recorded: at(-1),
  origins: { rhr: { source: '导入', recorded: at(-10) } },
}
const history = Array.from({ length: 7 }, (_, i) => ({
  date: new Date(Date.UTC(2024, 2, -i)).toISOString().slice(0, 10),
  rhr: 60 + i,
  sleep: i < 4 ? 7 : 8,
  resp: 15,
}))
const start = (row = entry) => snapshot(row, assess([...history, row]), at(0))
const retest = (values, overrides = {}) => ({
  id: crypto.randomUUID(),
  measuredAt: at(5),
  createdAt: at(5),
  condition: '相近条件',
  feeling: '未填写',
  note: '',
  values,
  ...overrides,
})

test('首测逐项保留来源、记录时间和零值，后续编辑或删除原记录、改变基线均不影响快照', () => {
  const days = structuredClone([...history, entry])
  const row = days.at(-1)
  const report = assess(days, row.date, 28)
  const item = snapshot(row, report, at(0))
  assert.equal(item.day, row.date)
  assert.equal(item.period, 28)
  assert.equal(item.unusual, true)
  assert.deepEqual(item.initial, [
    {
      key: 'rhr',
      value: 95,
      source: '导入',
      recorded: at(-10),
      count: 7,
      baseline: 63,
      low: 57,
      high: 69,
    },
    {
      key: 'sleep',
      value: 0,
      source: '手动',
      recorded: at(-1),
      count: 7,
      baseline: 7,
      low: 5.5,
      high: 9.5,
    },
  ])
  const saved = structuredClone(item)
  row.rhr = 65
  row.origins.rhr.source = '手动'
  days.forEach((day) => {
    day.sleep = 8
  })
  assert.equal(assess(days).rows.sleep.band.spread, 0)
  days.length = 0
  report.rows.rhr.metric.baseline = 80
  report.rows.rhr.band.low = 70
  report.model.unusual = false
  assert.deepEqual(item, saved)
  assert.equal(compareTest(item, retest({ rhr: 65 }))[0].label, '回到线内')
})

test('拒绝日期不符、读数过期或只有步数的首测', () => {
  const report = assess([...history, entry])
  assert.throws(() => snapshot({ ...entry, date: '2024-02-29' }, report), /日期/)
  assert.throws(() => snapshot({ ...entry, sleep: 7 }, report), /变化/)
  assert.throws(() => snapshot({ ...entry, resp: 15 }, report), /变化/)
  assert.throws(() => start({ ...entry, sleep: null, rhr: null }), /至少一项/)
})

test('首测偏离按指标区分，复测刚好落在提示线上算线内，零睡眠与缺测分开处理', () => {
  const item = start()
  assert.equal(originalLabel(item), '2 项指标偏离')
  assert.equal(originalLabel(start({ ...entry, sleep: 7 })), '静息心率偏离')
  assert.equal(originalLabel(start({ ...entry, rhr: 63, sleep: 7 })), '日常复核')
  assert.match(describe(item), /尚未复测/)
  assert.deepEqual(
    compareTest(item).map((r) => r.label),
    ['未复测', '未复测'],
  )
  const [pulse] = item.initial
  assert.equal(compareReading(pulse, pulse.low), 'inside')
  assert.equal(compareReading(pulse, pulse.high), 'inside')
  const labels = (values) => compareTest(item, retest(values)).map((r) => r.label)
  assert.deepEqual(labels({ rhr: 90, sleep: 0 }), ['仍偏高', '仍偏低'])
  assert.deepEqual(labels({ rhr: 55, sleep: 10 }), ['低于提示线', '高于提示线'])
  const [empty, zero] = compareTest(item, retest({ sleep: 0 }))
  assert.deepEqual([empty.next, empty.valueAfter, empty.flagged], ['missing', undefined, false])
  assert.deepEqual([zero.next, zero.valueAfter, zero.flagged], ['low', 0, true])
  const summary = describe(addRetest(item, retest({ rhr: 63 })))
  assert.match(summary, /可比较 1 项/)
  assert.match(summary, /1 项未复测/)
  assert.doesNotMatch(summary, /恢复|正常|安全/)
})

test('条件不同或不确定时不判断方向，不适加重的反馈仍会显示', () => {
  const item = start()
  for (const condition of ['条件不同', '不确定']) {
    const result = retest({ rhr: 62, sleep: 0 }, { condition, feeling: '更不舒服' })
    for (const row of compareTest(item, result)) {
      assert.equal(row.label, '条件待核对')
      assert.equal(row.flagged, false)
    }
    const summary = describe(addRetest(item, result))
    assert.match(summary, /不适加重/)
    assert.match(summary, /不判断变化方向/)
    assert.doesNotMatch(summary, /仍偏|回到线内|可比较|超出|恢复|正常/)
  }
})

test('无历史或历史无波动时保留读数，不拿中位数当作提示线', () => {
  const item = start({ ...entry, rhr: null, sleep: null, hrv: 42, resp: 17 })
  assert.deepEqual(
    item.initial.map((r) => [r.key, r.count, r.baseline, r.low, r.high]),
    [
      ['hrv', 0, null, null, null],
      ['resp', 7, 15, null, null],
    ],
  )
  const result = retest({ hrv: 30, resp: 15 })
  for (const row of compareTest(item, result)) {
    assert.deepEqual([row.next, row.label, row.flagged], ['unknown', '无提示线', false])
  }
  const summary = describe(addRetest(item, result))
  assert.match(summary, /2 项没有可用提示线/)
  assert.doesNotMatch(summary, /可比较|恢复|正常/)
})

test('仅组合偏离时复测只比较单项，不重算组合或宣称已经恢复', () => {
  const item = start({ ...entry, rhr: 69, sleep: 5.5 })
  assert.equal(originalLabel(item), '组合偏离')
  const result = retest({ rhr: 62, sleep: 7 }, { feeling: '好一些' })
  assert.deepEqual(
    compareTest(item, result).map((r) => r.label),
    ['未越线', '未越线'],
  )
  const summary = describe(addRetest(item, result))
  assert.match(summary, /未用复测值重新计算/)
  assert.doesNotMatch(summary, /恢复|正常|安全/)
})

test('按测量时间取最近一次，同一时刻再看录入时间，补录不覆盖最新结论或改变保存顺序', () => {
  const first = retest({ rhr: 62, sleep: 7 })
  const latest = retest({ rhr: 87 }, { createdAt: at(6) })
  const backfill = retest({ sleep: 3 }, { measuredAt: at(2), createdAt: at(9) })
  const saved = [first, latest, backfill]
  const item = saved.reduce(addRetest, start())
  assert.deepEqual(orderedTests(item), [latest, first, backfill])
  assert.match(describe(item), /静息心率超出/)
  assert.match(describe(item), /1 项未复测/)
  assert.doesNotMatch(describe(item), /睡眠时长/)
  assert.deepEqual(item.retests, saved)
})

test('到期按毫秒判断，复测与结束均清除提醒，归档后禁止新增', () => {
  const item = { ...start(), dueAt: at(5) }
  const due = Date.parse(item.dueAt)
  assert.equal(progress(item, due - 1), '待复测')
  assert.equal(progress(item, due), '提醒到时')
  const active = addRetest(item, retest({ sleep: 0 }))
  assert.equal(active.dueAt, undefined)
  assert.equal(progress(active, due), '跟踪中')
  assert.equal(item.retests.length, 0)
  assert.equal(item.dueAt, at(5))
  const scheduled = { ...active, dueAt: at(10) }
  assert.equal(progress(scheduled, Date.parse(at(11))), '提醒到时')
  const closed = finish(scheduled, '暂停跟踪', at(12))
  assert.equal(closed.dueAt, undefined)
  assert.equal(closed.closedAt, at(12))
  assert.equal(closed.outcome, '暂停跟踪')
  assert.equal(progress(closed), '已结束')
  assert.deepEqual(closed.retests, active.retests)
  assert.throws(() => addRetest(closed, retest({ rhr: 65 })), /结束/)
})

test('趋势按实测时间排列，零值保留，跳过的旧记录、缺测或条件不一致均断线', () => {
  const item = start()
  const series = [0, 1, 2, 3, 4, 5, 6, 7].map((sleep, i) =>
    retest(i === 3 ? { rhr: 66 } : { sleep }, {
      measuredAt: at(i + 1),
      createdAt: at(10),
      condition: i === 5 ? '不确定' : '相近条件',
    }),
  )
  item.retests = series.slice(0, 2).reverse()
  assert.deepEqual(
    readingSeries(item, 'sleep').map((p) => [p.value, p.join]),
    [
      [0, false],
      [0, true],
      [1, true],
    ],
  )
  item.retests = series.reverse()
  const points = readingSeries(item, 'sleep')
  assert.deepEqual(
    points.map((p) => p.index),
    [0, 3, 4, 5, 6, 7, 8],
  )
  assert.deepEqual(
    points.map((p) => p.value),
    [0, 2, undefined, 4, 5, 6, 7],
  )
  assert.deepEqual(
    points.map((p) => p.join),
    [false, false, false, false, false, false, true],
  )
  assert.throws(() => readingSeries(item, 'resp'), /没有此项/)
})

test('拒绝重复提交、时间越界、空读数、额外指标和第 101 次复测', () => {
  const item = start()
  const first = retest({ rhr: 60 }, { measuredAt: item.startedAt })
  let active = addRetest(item, first)
  assert.throws(() => addRetest(active, { ...first }), /已保存/)
  for (const values of [
    { rhr: undefined },
    { sleep: Infinity },
    { rhr: 0 },
    { rhr: 61.1 },
    { sleep: 25 },
  ]) {
    assert.throws(() => addRetest(active, retest(values)))
  }
  assert.throws(
    () =>
      addRetest(active, retest({ rhr: 60 }, { createdAt: new Date(Date.now() + 60000).toISOString() })),
    /复测时间/,
  )
  for (const measuredAt of [at(-1), at(6), 'invalid']) {
    assert.throws(() => addRetest(active, retest({ rhr: 62 }, { measuredAt })), /复测时间/)
  }
  for (const values of [{}, { steps: 42 }, { rhr: 65, resp: 12 }]) {
    assert.throws(() => addRetest(active, retest(values)), /指标/)
  }
  for (let i = 1; i < 100; i++) active = addRetest(active, retest({ sleep: 7 }))
  assert.equal(active.retests.length, 100)
  assert.throws(() => addRetest(active, retest({ rhr: 67 })), /100/)
})
