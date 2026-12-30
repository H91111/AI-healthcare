import test from 'node:test'
import assert from 'node:assert/strict'
import { interpret, matches, predict, sampleJourney, summarize } from '../src/journey/logic.ts'

const sample = () => sampleJourney('2026-12-30').episodes
const stamp = (day, start = '12:00') => new Date(day + 'T' + start).toISOString()

test('知痛 · 拾趣：七场球按活动机会去重，时间与身体原因均可保留', () => {
  const episodes = sample()
  assert.deepEqual(
    episodes.map((r) => r.id),
    ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'],
  )
  assert.ok(episodes.every((r) => r.demo && r.createdAt <= r.updatedAt))
  const report = summarize(episodes)
  assert.deepEqual(report, {
    total: 7,
    held: 6,
    known: 5,
    changed: 4,
    related: 3,
    counts: {
      当时不适: 2,
      担心再痛: 1,
      时间冲突: 2,
      兴趣变化: 0,
      场地或同伴: 0,
      情绪或精力: 0,
      其他: 0,
    },
    results: { 待参加: 0, 照常: 1, 缩短: 1, 换方式: 1, 没去: 2, 未举行: 1, 未反馈: 1 },
  })
  const a6 = episodes[5]
  assert.deepEqual(a6.snapshot.hints, ['时间冲突', '担心再痛'])
  assert.ok(a6.snapshot.at < a6.updatedAt)
  assert.deepEqual(a6.reasons, ['当时不适', '时间冲突'])
  assert.deepEqual(predict(a6, episodes).hints, a6.snapshot.hints)
  assert.deepEqual(interpret(a6.note), a6.reasons)
})

test('待发生、未举行、未反馈和没有确认原因，不擅自计为因痛缺席', () => {
  const [a1, a2, , , , a6, a7] = sample()
  const result = summarize([
    a1,
    a2,
    a7,
    { ...a6, reasons: [] },
    { ...a7, id: 'plan', outcome: '待参加' },
  ])
  assert.deepEqual(
    [result.total, result.held, result.known, result.changed, result.related],
    [5, 3, 2, 1, 0],
  )
  assert.ok(Object.values(result.counts).every((count) => count === 0))
  assert.equal(summarize([{ ...a6, reasons: ['当时不适', '担心再痛'] }]).related, 1)
  assert.equal(summarize([]).held, 0)
})

test('样例跨月、跨年和周六上午均使用已经过去的完整日期', () => {
  for (const today of ['2026-12-26', '2026-12-27', '2027-01-01', '2024-03-01']) {
    const { episodes } = sampleJourney(today)
    assert.ok(episodes.every((item) => item.day < today))
    assert.deepEqual(
      episodes.map((item) => new Date(item.day + 'T12:00').getDay()),
      [1, 3, 5, 6, 1, 3, 6],
    )
    assert.equal(matches(episodes[3], episodes)[0].distance, 1 / 3)
  }
})

test('个人内检索只使用已知的同活动无不适场次，按计划条件匹配，保留最接近三场', () => {
  const rows = sample()
  const [a1, , , a4] = rows
  assert.deepEqual(matches(a4, rows), [{ episode: a1, distance: 1 / 3 }])
  const revised = { ...a1, actual: 15, joy: 1, outcome: '缩短' }
  assert.equal(matches(a4, [revised])[0].distance, 1 / 3)
  const longer = { ...a1, minutes: 100, start: '09:30' }
  assert.equal(matches(a4, [longer])[0].distance, (0.5 + 1 + 1) / 3)
  assert.deepEqual(
    matches(a4, [
      { ...a1, demo: undefined },
      { ...a1, activity: '摄影' },
      { ...a1, feeling: '未知' },
      { ...a1, outcome: '换方式' },
      { ...a1, outcome: '没去' },
      { ...a1, actual: 0, outcome: '未反馈' },
      { ...a1, id: a4.id },
      { ...a1, day: a4.day },
      { ...a1, day: '2026-12-31' },
      { ...a1, updatedAt: stamp(a4.day, '17:01') },
    ]),
    [],
  )
  const previous = ['2026-12-05', '2026-12-12', '2026-11-28'].map((day) => ({
    ...a1,
    id: day,
    day,
    createdAt: stamp(day),
    updatedAt: stamp(day, '18:05'),
  }))
  assert.deepEqual(
    matches(a4, [...rows, ...previous]).map((m) => m.episode.id),
    ['2026-12-12', '2026-12-05', '2026-11-28'],
  )
})

test('预测仅使用事前线索，屏蔽事后补记、本人标签、评分和未来信息', () => {
  const rows = sample()
  const a4 = rows[3],
    a6 = rows[5]
  const baseline = predict(a6, rows)
  const replaced = {
    ...a6,
    feeling: '无不适',
    pain: undefined,
    note: '最近喜欢别的了',
    outcome: '待参加',
    reasons: ['兴趣变化'],
    again: '想换兴趣',
    joy: 1,
  }
  assert.deepEqual(predict(replaced, rows), baseline)
  const knownAfter = stamp(a6.day, '17:01')
  for (const bad of [
    { ...a4, updatedAt: knownAfter },
    { ...a4, createdAt: knownAfter, updatedAt: knownAfter },
    { ...a4, demo: undefined },
    { ...a4, activity: '看电影' },
    { ...a4, day: a6.day, start: '18:00' },
  ]) {
    assert.deepEqual(predict(a6, [bad]).hints, ['时间冲突'])
  }
  const earlier = { ...a6, snapshot: { ...a6.snapshot, at: stamp(a4.day, '16:00') } }
  assert.deepEqual(predict(earlier, [a4]).hints, ['时间冲突'])
  assert.match(predict(a6, []).question, /时间/)
  assert.match(predict({ ...a6, conflict: false }, rows).question, /顾虑/)
  assert.match(predict({ ...a6, conflict: false, intent: '不想参加' }, []).question, /还想参加/)
  assert.deepEqual(predict(a4, []).hints, [])
})

test('短句建议明确处理否定、担忧及混合原因，无法判断时保持空白', () => {
  for (const [text, tags] of [
    ['现在不疼，就是怕再疼。', ['担心再痛']],
    ['都没有不适，我也不怕疼了', []],
    ['不是因为疼，是要考试', ['时间冲突']],
    ['最近期末忙，上次打球膝盖疼，现在有点不敢打了。', ['担心再痛', '时间冲突']],
    ['不担心膝盖疼，我只是想换个兴趣', ['兴趣变化']],
    ['上次疼，今天没有疼', []],
    ['膝盖不舒服，同时还要赶实验', ['当时不适', '时间冲突']],
    ['没时间，另外最近更喜欢摄影', ['时间冲突', '兴趣变化']],
    ['球场关闭，队友没来', ['场地或同伴']],
    ['不忙，也没课，有点说不清', []],
    ['   ', []],
  ])
    assert.deepEqual(interpret(text), tags, text)
})
