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

const study = { id: crypto.randomUUID(), startedAt: '2024-02-28T11:00:00.000Z', paused: false }
const enrolled = {
  ...analyzed,
  snapshot: { ...analyzed.snapshot, features: [1, 0, 0, 1, 1, 0, 50 / 120, ...Array(13).fill(0)] },
  trial: { studyId: study.id, yes: analyzed.reasons, no: analyzed.denied, at: stamp },
}
test('v0.8 顾虑影响追问独立于正式标签，备份恢复同时保留原版和新版策略', () => {
  const latest = {
    ...enrolled,
    answers: { impact: '有顾虑但没影响' },
    snapshot: { ...enrolled.snapshot, policy: 'precision-v2' },
  }
  const earlier = { ...enrolled, id: crypto.randomUUID() }
  const full = profile({ ...journal, study, episodes: [latest, earlier] })
  const restore = (version) => parseBackup(JSON.stringify({ ...full, mode: 'personal', version }))
  assert.throws(() => restore(7), /旧版备份/)
  assert.deepEqual(restore(8).journey.episodes, [latest, earlier])
  assert.equal(restore(8).journey.study.paused, true)

  const read = (changes) =>
    profile({ ...journal, episodes: [{ ...episode, reasons: [], ...changes }] }).journey.episodes[0]
  for (const impact of ['影响了选择', '有顾虑但没影响', '当时没有顾虑', '记不清']) {
    const row = read({ answers: { impact } })
    assert.deepEqual(row.answers, { impact })
    assert.deepEqual(row.reasons, [])
    assert.equal(row.denied, undefined)
    assert.throws(() => read({ answers: { impact, worry: '有' } }), /不能同时填写/)
  }
  for (const impact of ['有顾虑但没影响', '当时没有顾虑'])
    assert.throws(() => read({ answers: { impact }, reasons: ['担心再痛'] }), /不能同时确认/)
  assert.throws(() => read({ answers: { impact: '有' } }), /顾虑/)
  assert.throws(() => read({ snapshot: { ...episode.snapshot, policy: 'precision-v2' } }))
  assert.throws(() => read({ snapshot: { ...enrolled.snapshot, policy: 'unknown' } }))
  assert.throws(() => read({ snapshot: { ...analyzed.snapshot, policy: 'precision-v2' } }))
})

test('v0.9 按手记保留学习排除标记和对照，试用恢复默认暂停，旧备份不可携带新字段', () => {
  const latest = {
    ...enrolled,
    skipLearning: true,
    answers: { impact: '有顾虑但没影响' },
    snapshot: { ...enrolled.snapshot, policy: 'adaptive-v3', reference: ['时间冲突', '担心再痛'] },
  }
  const regular = {
    ...episode,
    id: crypto.randomUUID(),
    outcome: '照常',
    skipLearning: true,
    reasons: [],
    snapshot: undefined,
  }
  const full = profile({ ...journal, study, episodes: [latest, regular] })
  const restore = (version, entries) =>
    parseBackup(
      JSON.stringify({
        ...full,
        mode: 'personal',
        version,
        journey: { ...full.journey, episodes: entries },
      }),
    )
  const restored = restore(9, [latest, regular])
  assert.deepEqual(restored.journey.episodes[0], latest)
  assert.equal(restored.journey.episodes[1].skipLearning, true)
  assert.equal(restored.journey.study.paused, true)
  for (const version of [undefined, 6, 7, 8]) {
    assert.throws(() => restore(version, [regular]), /旧版备份/)
    assert.throws(() => restore(version, [{ ...latest, skipLearning: undefined }]), /旧版备份/)
  }
  const empty = { ...latest, snapshot: { ...latest.snapshot, reference: [] } }
  assert.deepEqual(restore(9, [empty]).journey.episodes[0], empty)
  for (const skipLearning of [null, false, 'true', 1])
    assert.throws(() => restore(9, [{ ...regular, skipLearning }]), /标记/)
  for (const patch of [
    { policy: 'precision-v2' },
    { policy: undefined },
    { features: Array(19).fill(0) },
    { reference: undefined },
    { reference: ['时间冲突', '时间冲突'] },
    { reference: ['其他'] },
    { reference: ['未知'] },
    { reference: '时间冲突' },
    { hints: ['其他'] },
  ])
    assert.throws(() => restore(9, [{ ...latest, snapshot: { ...latest.snapshot, ...patch } }]))
  assert.throws(() => restore(9, [{ ...episode, snapshot: { ...episode.snapshot, reference: [] } }]))
})

test('试用反馈随个人档案保存，恢复备份默认暂停，退出仅清除试用及答卷', () => {
  const full = profile({ ...journal, study, episodes: [enrolled] })
  const from = (version) => parseBackup(JSON.stringify({ ...full, mode: 'personal', version }))
  assert.throws(() => from(6), /旧版备份/)
  const restored = from(7)
  assert.deepEqual(restored.journey, { ...full.journey, study: { ...study, paused: true } })
  const store = openStore(':memory:')
  try {
    for (const id of ['a', 'b'])
      store.addAccount(id, id, new Uint8Array(16), new Uint8Array(64), createProfile())
    const save = (rev, data) => store.transaction(() => store.replace('a', rev, data))
    assert.equal(save(0, full), true)
    assert.deepEqual(store.read('a').profile.journey.episodes[0], enrolled)
    assert.deepEqual(store.read('b').profile, createProfile())
    assert.equal(save(1, restored), true)
    assert.deepEqual(store.read('a').profile, restored)
    const { trial, ...kept } = enrolled
    const normal = profile({ ...journal, episodes: [kept] })
    assert.equal(save(2, normal), true)
    assert.deepEqual(store.read('a').profile, normal)
    assert.equal(save(2, full), false)
    assert.deepEqual(store.read('a').profile, normal)
  } finally {
    store.close()
  }
})

test('独立自报仅限试用后新建的真实记录，明确标签需与快照、最终反馈和时间顺序一致', () => {
  const read = (entry, config) =>
    profile({ ...journal, study: config, episodes: [entry] }).journey.episodes[0]
  assert.throws(() => read(enrolled), /试用编号/)
  for (const change of [
    { demo: true },
    { id: 'invalid' },
    { id: crypto.randomUUID() },
    { startedAt: '2024-03-01T10:00:01Z' },
    { startedAt: '2099-01-01T00:00:00Z' },
    { paused: 1 },
  ])
    assert.throws(() => read(enrolled, { ...study, ...change }))
  const { trial, snapshot } = enrolled
  for (const change of [
    { demo: true },
    { yes: ['其他'] },
    { no: ['其他'] },
    { no: ['时间冲突'] },
    { no: [] },
    { no: ['兴趣变化', '兴趣变化'] },
    { yes: [] },
    { at: '2024-03-01T10:00:01Z' },
    { at: '2024-03-01T09:59:59Z' },
    { invalid: 'true' },
  ])
    assert.throws(() => read({ ...enrolled, trial: { ...trial, ...change } }, study))
  for (const change of [
    { first: false },
    { features: Array(20).fill(0) },
    { features: [1, 0, 0] },
    { features: [...snapshot.features.slice(0, 19), -1.1] },
    { hints: ['其他'] },
  ])
    assert.throws(() => read({ ...enrolled, snapshot: { ...snapshot, ...change } }, study))
  assert.throws(() => read({ ...enrolled, snapshot: undefined }, study))
  const later = '2024-03-01T10:00:01.000Z'
  assert.throws(() =>
    read({ ...enrolled, snapshot: { ...snapshot, at: later }, updatedAt: later }, study),
  )
  const skipped = {
    ...enrolled,
    reasons: [],
    denied: [],
    trial: { ...trial, yes: [], no: [] },
  }
  delete skipped.primary
  assert.deepEqual(read(skipped, study), skipped)
  const corrected = { ...episode, outcome: '照常', reasons: [], trial: { ...trial, invalid: true } }
  delete corrected.snapshot
  assert.deepEqual(read(corrected, study), corrected)
  const extra = { ...enrolled, reasons: [...enrolled.reasons, '其他'] }
  assert.deepEqual(read(extra, study), extra)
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
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 5)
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
  for (const version of [2, 3, 4]) {
    store.close()
    db.exec('PRAGMA user_version = ' + version)
    store = openStore(path)
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 5)
    assert.deepEqual(store.read('a').profile, reversed)
    assert.deepEqual(store.read('b').profile, profile(journal))
  }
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
  db.exec('PRAGMA user_version = 6;')
  assert.throws(() => openStore(path), /更高版本/)
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 6)
})
