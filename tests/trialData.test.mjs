import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { collectTrial, combineTrials, withdraw, readTrial } from '../src/journey/trialData.ts'
import { freeze } from '../src/journey/attribution.ts'

function sample() {
  const study = { id: randomUUID(), startedAt: '2026-01-04T08:00:00.000Z', paused: false }
  const e = {
    id: randomUUID(),
    activity: '私人活动',
    day: '2026-01-05',
    start: '10:13',
    minutes: 50,
    outcome: '没去',
    intent: '想参加',
    conflict: true,
    actual: 0,
    feeling: '未知',
    note: '私人原文',
    reasons: ['时间冲突'],
    denied: ['当时不适'],
    createdAt: '2026-01-04T09:00:00.000Z',
    updatedAt: '2026-01-05T10:00:00.000Z',
    trial: { studyId: study.id, yes: ['时间冲突'], no: ['当时不适'], at: '2026-01-05T09:30:00.000Z' },
  }
  e.snapshot = freeze(e, [], '2026-01-05T09:00:00.000Z')
  return { study, episodes: [e], interests: [] }
}

test('独立样本可导入，隐去日期、活动、记录 ID 和自由文字', () => {
  const data = sample(),
    { file } = collectTrial(data)
  const text = JSON.stringify(file)
  assert.doesNotMatch(text, /私人|2026-01|10:13|studyId|note|evidence/)
  assert.ok(!text.includes(data.episodes[0].id))
  assert.deepEqual(readTrial(text), file)
  const rows = combineTrials([file])
  assert.deepEqual(rows[0].yes, ['时间冲突'])
  assert.deepEqual(rows[0].no, ['当时不适'])
  assert.equal(rows[0].participant, data.study.id)
  assert.equal(rows[0].features.length, 20)
  assert.throws(() => combineTrials([file, file]), /重复/)
  assert.equal(combineTrials([file, collectTrial(sample()).file]).length, 2)
})
test('撤回保留手记，排除更正、跳过、跨人、逆序及模拟记录', () => {
  const data = sample()
  const e = data.episodes[0]
  const closed = withdraw(data)
  assert.equal(closed.study, undefined)
  assert.equal(closed.episodes[0].trial, undefined)
  assert.deepEqual(closed.episodes[0].reasons, e.reasons)
  assert.equal(collectTrial(closed).file.samples.length, 0)
  for (const change of [
    { demo: true },
    { trial: { ...e.trial, invalid: true } },
    { snapshot: { ...e.snapshot, first: false } },
    { trial: { ...e.trial, studyId: randomUUID() } },
    { trial: { ...e.trial, at: e.createdAt } },
    { reasons: [] },
    { trial: { ...e.trial, yes: [], no: [] }, reasons: [], denied: [] },
    { pain: { source: '模拟手表' } },
  ]) {
    assert.equal(collectTrial({ ...data, episodes: [{ ...e, ...change }] }).file.samples.length, 0)
  }
})
test('只能读最小格式，拒绝身份字段、越界值、伪装的演示、矛盾标签及重复记录', () => {
  const { file } = collectTrial(sample())
  const row = file.samples[0]
  for (const f of [
    sample(),
    { ...file, participant: 'synthetic-v07' },
    { ...file, name: '不应接收' },
    { ...file, samples: [row, row] },
    ...[
      { yes: row.no },
      { note: '不能分享' },
      { features: Array(20).fill(0) },
      { hints: ['其他'] },
      { no: ['当时不适', '当时不适'] },
      { features: [2, ...row.features.slice(1)] },
      { yes: [], no: [] },
    ].map((x) => ({ ...file, samples: [{ ...row, ...x }] })),
  ])
    assert.throws(() => readTrial(JSON.stringify(f)))
})
