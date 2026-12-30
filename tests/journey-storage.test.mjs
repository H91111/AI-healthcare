import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { createProfile, validateProfile } from '../server/schema.ts'
import { openStore } from '../server/storage.mjs'
import { parseBackup } from '../src/importer.ts'

const stamp = '2024-03-01T10:00:00.000Z'
const future = '2099-01-01'
const episode = {
  id: crypto.randomUUID(),
  activity: '篮球',
  day: '2024-02-29',
  start: '17:00',
  minutes: 50,
  intent: '想参加',
  conflict: true,
  outcome: '缩短',
  actual: 20,
  feeling: '不适',
  pain: { site: '右膝', at: '17:17', detail: '', source: '手动', intensity: 3 },
  note: '实验课提前，也有不适',
  reasons: ['时间冲突', '当时不适'],
  joy: 4,
  again: '还想参加',
  snapshot: { at: stamp, hints: ['时间冲突'], version: 'rules-v1' },
  createdAt: stamp,
  updatedAt: stamp,
}
const interest = { name: '篮球', wish: '还想参加', goal: '和队友一起' }
const care = {
  task: '测试任务',
  limits: '测试限制',
  stop: '测试停止条件',
  date: future,
  slots: ['17:00', '20:00'],
  busy: ['17:00'],
  selected: '20:00',
  status: '已安排',
  feedback: '',
  updatedAt: stamp,
}
const journal = { interests: [interest], episodes: [episode], care }
const profile = (journey) => validateProfile({ ...createProfile(), journey })

const analyzed = {
  ...episode,
  denied: ['担心再痛', '兴趣变化'],
  primary: '时间冲突',
  unsure: false,
  answers: { onset: '之前或当时', free: '不能', worry: '没有', desire: '仍然想' },
  snapshot: {
    at: stamp,
    hints: ['时间冲突', '当时不适'],
    version: 'personal-v1',
    features: [1, 0, -0.3, 0.625],
    first: true,
    learned: ['时间冲突'],
    evidence: ['活动前有课'],
  },
}

test('v0.4 至 v0.6 备份可恢复，保留确认、排除、未答、原始快照与主因', () => {
  const from = (version, fields) =>
    parseBackup(JSON.stringify({ version, mode: 'personal', ...fields }))
  const v4 = createProfile()
  assert.deepEqual(from(4, v4), v4)
  const v5 = { ...v4, journey: journal }
  assert.deepEqual(from(5, v5), v5)
  const unknown = {
    ...episode,
    id: crypto.randomUUID(),
    reasons: [],
    denied: ['当时不适'],
    unsure: true,
    answers: { onset: '之后才有' },
    snapshot: { ...analyzed.snapshot, first: false },
  }
  const v6 = {
    ...v4,
    journey: {
      ...journal,
      episodes: [episode, analyzed, unknown].map((row) => ({ ...row, id: crypto.randomUUID() })),
    },
  }
  assert.deepEqual(from(6, v6), v6)
  const store = openStore(':memory:')
  try {
    store.addAccount('x', 'test', new Uint8Array(16), new Uint8Array(64), v4)
    assert.equal(
      store.transaction(() => store.replace('x', 0, from(6, v6))),
      true,
    )
    assert.deepEqual(store.read('x').profile, v6)
  } finally {
    store.close()
  }
})

test('活动归因校验拒绝标签冲突、无效追问、异常特征与时序错误', () => {
  const read = (changes) => profile({ ...journal, episodes: [{ ...analyzed, ...changes }] })
  const invalid = [
    { outcome: '照常' },
    { primary: '其他' },
    { unsure: true },
    { unsure: '是' },
    { denied: ['时间冲突'] },
    { denied: ['兴趣变化', '兴趣变化'] },
    { denied: ['非法'] },
    { answers: { onset: '之后才有' } },
    { answers: { worry: '没有' }, denied: [], reasons: ['时间冲突', '担心再痛'] },
    { answers: { onset: '没注意' } },
    { answers: { free: '不确定' } },
    { answers: { worry: false } },
    { answers: { desire: '错误' } },
  ]
  for (const patch of [
    { version: 'rules-v1' },
    { version: 'other' },
    { demo: true },
    { features: undefined },
    { features: [] },
    { features: Array(33).fill(1) },
    { features: [NaN] },
    { features: [-11] },
    { features: ['1'] },
    { learned: ['不确定'] },
    { first: 'false' },
    { evidence: Array(7).fill('线索') },
    { evidence: ['a'.repeat(101)] },
    { at: '2024-02-29T11:00:00Z' },
  ])
    invalid.push({ snapshot: { ...analyzed.snapshot, ...patch } })
  for (const changes of invalid) assert.throws(() => read(changes), JSON.stringify(changes))
})

test('兴趣与活动档案校验保留多选、明确无痛、缺失和未来计划，拒绝演示或矛盾反馈', () => {
  const { pain, actual, joy, again, snapshot, ...basic } = episode
  const next = { ...basic, day: future, outcome: '待参加', feeling: '未知', reasons: [] }
  const read = (entry) => profile({ interests: [], episodes: [entry] }).journey.episodes[0]
  assert.deepEqual(validateProfile(createProfile()), createProfile())
  assert.deepEqual(profile(journal).journey, journal)
  assert.deepEqual(read(next), next)
  const worry = { ...basic, feeling: '无不适', outcome: '没去', actual: 0, reasons: ['担心再痛'] }
  assert.deepEqual(read(worry), worry)
  assert.throws(() => read({ ...worry, reasons: ['当时不适'] }))
  for (const changes of [
    { demo: true },
    { id: 'A1' },
    { day: future },
    { day: '2024-02-31' },
    { start: '24:00' },
    { minutes: 0 },
    { actual: 50 },
    { outcome: '没去' },
    { outcome: '未举行' },
    { outcome: '未反馈' },
    { joy: 0 },
    { again: '错误' },
    { intent: '待定' },
    { conflict: '是' },
    { note: 'a'.repeat(251) },
    { reasons: ['当时不适', '当时不适'] },
    { reasons: ['未知'] },
    { feeling: '无不适' },
    { pain: { ...pain, source: '模拟手表' } },
    { pain: { ...pain, intensity: 11 } },
    { pain: { ...pain, at: '17:60' } },
    { pain: { ...pain, site: '' } },
    { snapshot: { ...snapshot, hints: ['未知'] } },
    { snapshot: { ...snapshot, at: '2024-03-02T00:00:00Z' } },
    { createdAt: '2024-03-02T00:00:00Z' },
    { updatedAt: future + 'T00:00:00Z' },
  ])
    assert.throws(() => read({ ...episode, ...changes }), JSON.stringify(changes))
  for (const changes of [
    { demo: true },
    { interests: [interest, interest] },
    { interests: [{ ...interest, name: ' ' }] },
    { interests: [{ ...interest, goal: 'x'.repeat(101) }] },
    { episodes: [episode, episode] },
    { episodes: Array(1001).fill(episode) },
  ])
    assert.throws(() => profile({ ...journal, ...changes }))
})

test('康复计划校验允许暂停，拒绝冲突时段、超出限制和提前完成', () => {
  const read = (values) => profile({ ...journal, care: { ...care, ...values } }).journey.care
  assert.equal(read({ status: '已暂停' }).selected, care.selected)
  assert.equal(read({ status: '已暂停', selected: undefined }).selected, undefined)
  assert.equal(read({ status: '已完成', date: '2024-02-29' }).selected, care.selected)
  for (const changes of [
    { status: '已完成' },
    { selected: '17:00' },
    { selected: '19:00' },
    { selected: undefined },
    { status: '待安排' },
    { status: '错误' },
    { busy: ['18:30'] },
    { slots: ['20:00', '20:00'] },
    { slots: [] },
    { slots: [...care.slots, '18:00'] },
    { slots: ['20:00', '99:00'], busy: [] },
    { task: '' },
    { limits: '' },
    { stop: '' },
    { date: '2024-02-30' },
    { feedback: 'x'.repeat(251) },
  ])
    assert.throws(() => read(changes), JSON.stringify(changes))
})

test('旧库升级保留日记录与版本，同日活动按账户独立、顺序可逆、冲突和失败不影响原记录', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'journey-store-'))
  const path = join(directory, 'test.sqlite')
  let store = openStore(path)
  const db = new DatabaseSync(path)
  t.after(() => {
    db.close()
    store.close()
    unlinkSync(path)
    rmdirSync(directory)
  })
  const save = (uid, rev, data) => store.transaction(() => store.replace(uid, rev, data))
  for (const id of ['a', 'b'])
    store.addAccount(id, id, new Uint8Array(16), new Uint8Array(64), createProfile())
  const old = validateProfile({
    ...createProfile(),
    days: [{ date: episode.day, steps: 10, source: '手动', recorded: stamp }],
  })
  assert.equal(save('a', 0, old), true)
  store.close()
  // Reproduce the exact v1 layout on this test's private, disposable fixture.
  db.exec('DROP TABLE journey_episodes; PRAGMA user_version = 1;')
  store = openStore(path)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2)
  assert.deepEqual(store.read('a').profile, old)
  const first = { ...episode, id: crypto.randomUUID(), start: '10:00', note: '同日第二条' }
  const full = { ...old, journey: { ...journal, episodes: [episode, first] } }
  assert.equal(save('a', 1, full), true)
  assert.equal(save('b', 0, profile(journal)), true)
  const count = (id) => db.prepare('SELECT count(*) n FROM journey_episodes WHERE user_id=?').get(id).n
  assert.equal(count('a'), 2)
  const meta = db.prepare('SELECT data FROM profiles WHERE user_id=?').get('a')
  assert.equal(JSON.parse(meta.data).journey.episodes, undefined)
  const reversed = { ...full, journey: { ...journal, episodes: [first, episode] } }
  assert.equal(save('a', 2, reversed), true)
  assert.equal(save('a', 2, old), false)
  store.close()
  store = openStore(path)
  assert.deepEqual(store.read('a').profile, reversed)
  assert.deepEqual(store.read('b').profile, profile(journal))
  db.exec(
    "CREATE TRIGGER block_delete BEFORE DELETE ON journey_episodes BEGIN SELECT RAISE(ABORT, 'blocked'); END;",
  )
  assert.throws(() => save('a', 3, old), /blocked/)
  assert.equal(store.read('a').revision, 3)
  assert.deepEqual(store.read('a').profile, reversed)
  db.exec('DROP TRIGGER block_delete')
  assert.equal(save('a', 3, old), true)
  assert.equal(count('a'), 0)
  assert.deepEqual(store.read('a').profile, old)
  assert.equal(count('b'), 1)
  store.remove('b')
  assert.equal(count('b'), 0)
})
