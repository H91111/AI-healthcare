import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { createProfile, validateProfile } from '../server/schema.ts'
import { openStore } from '../server/storage.mjs'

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
