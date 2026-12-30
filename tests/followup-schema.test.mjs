import assert from 'node:assert/strict'
import test from 'node:test'
import { parseBackup } from '../src/importer.ts'
import { createProfile } from '../server/schema.ts'

const begin = '2024-03-01T04:30:00.000Z'
const before = '2024-03-01T04:29:59.000Z'
const end = '2024-03-01T07:00:00.000Z'
const future = '2099-01-01T12:00:00.000Z'
const first = {
  key: 'rhr',
  value: 82,
  source: '导入',
  recorded: before,
  count: 12,
  baseline: 67.5,
  low: 58,
  high: 76,
}
const other = {
  ...first,
  key: 'sleep',
  value: 5,
  count: 3,
  low: null,
  high: null,
  baseline: 7.5,
  source: '手动',
}
const reading = {
  id: crypto.randomUUID(),
  measuredAt: begin,
  createdAt: begin,
  condition: '相近条件',
  feeling: '未填写',
  note: '',
  values: { sleep: 0 },
}
const group = {
  id: crypto.randomUUID(),
  day: '2024-02-29',
  period: 14,
  startedAt: begin,
  initial: [first, other],
  unusual: false,
  retests: [reading],
}
function restore(followUps) {
  const payload = { mode: 'personal', version: 4, exportedAt: end, ...createProfile(), followUps }
  return parseBackup(JSON.stringify(payload))
}
const reject = (patch) => assert.throws(() => restore([{ ...group, ...patch }]))

test('v0.4 跟踪快照独立恢复，缺失保持缺失，真实零值和将来提醒保留', () => {
  const awake = { ...group, dueAt: future }
  const finished = {
    ...group,
    id: crypto.randomUUID(),
    closedAt: end,
    outcome: '已寻求专业帮助',
    retests: [],
  }
  const archived = restore([awake, finished])
  assert.deepEqual(archived.followUps, [awake, finished])
  assert.deepEqual(archived.days, [])
  const initial = [
    { ...first, key: 'hrv', value: 46.5, count: 0, baseline: null, low: null, high: null },
    { ...first, key: 'resp', value: 14.7, baseline: 12.25, low: -1, high: 28.9 },
  ]
  const partial = { ...group, initial, period: 28, retests: [{ ...reading, values: { hrv: 45.5 } }] }
  assert.deepEqual(restore([partial]).followUps, [partial])
  assert.deepEqual(restore(undefined), createProfile())
  assert.deepEqual(restore([]).followUps, [])
})

test('无效的编号、跟踪初值、来源、样本数和提示线会阻止恢复', () => {
  for (const patch of [
    { id: 'bad' },
    { id: reading.id },
    { day: '2024-02-31' },
    { day: future.slice(0, 10) },
    { period: 21 },
    { unusual: 'false' },
    { initial: [] },
    { initial: [first, first] },
    { startedAt: future },
    { startedAt: '2024-02-30T00:00:00.000Z' },
    { startedAt: '2024-03-01' },
    { dueAt: before },
    { dueAt: null },
    { closedAt: before, outcome: '已完成核对' },
    { closedAt: future, outcome: '暂停跟踪' },
    { closedAt: end },
    { outcome: '已完成核对' },
    { closedAt: end, outcome: '未知' },
    { closedAt: end, outcome: '已完成核对', dueAt: future },
  ])
    reject(patch)
  for (const patch of [
    { source: '演示' },
    { recorded: '昨天' },
    { value: 0 },
    { value: 78.5 },
    { value: 401 },
    { key: 'steps' },
    { count: 2 },
    { count: 15 },
    { count: 8.5 },
    { count: 6 },
    { baseline: null },
    { baseline: 401 },
    { low: null },
    { high: null },
    { low: 78 },
    { low: 66, high: 66 },
    { low: '58' },
    { key: 'hrv', value: 51.25 },
    { key: 'resp', value: 150.1 },
    { key: 'sleep', value: 25 },
  ])
    reject({ initial: [{ ...first, ...patch }, other] })
  const another = { ...group, id: crypto.randomUUID(), retests: [] }
  assert.throws(() => restore([group, another]), /进行中/)
  assert.throws(() => restore([group, { ...another, day: '2024-02-28', id: group.id }]), /编号/)
  assert.throws(() => restore(Array(201).fill(group)), /200/)
})

test('复测须发生在跟踪期间内，只有快照内的有效读数可以恢复', () => {
  const invalid = [
    { id: group.id },
    { measuredAt: before },
    { measuredAt: end },
    { createdAt: before },
    { createdAt: future },
    { condition: '随便' },
    { feeling: '很高兴' },
    { note: '字'.repeat(201) },
    { values: {} },
    { values: null },
    { values: { rhr: null } },
    { values: { sleep: -1 } },
    { values: { rhr: 0 } },
    { values: { rhr: 66.5 } },
    { values: { rhr: 67, resp: 12 } },
    { values: { steps: 5000 } },
    { values: { sleep: 25 } },
  ]
  for (const patch of invalid) reject({ retests: [{ ...reading, ...patch }] })
  reject({ retests: [reading, reading] })
  reject({ retests: Array(101).fill(reading) })
  reject({ closedAt: begin, outcome: '暂停跟踪', retests: [{ ...reading, createdAt: end }] })
})
