import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createServer } from '../server/index.mjs'

async function start(t) {
  const folder = mkdtempSync(join(tmpdir(), 'zhiwei-verification-'))
  const dbPath = join(folder, 'test.sqlite')
  let server, base
  async function restart() {
    if (server) await new Promise((resolve) => server.close(resolve))
    server = createServer({ dbPath })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    base = 'http://127.0.0.1:' + server.address().port
  }
  await restart()
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    unlinkSync(dbPath)
    rmdirSync(folder)
  })
  async function api(route, data, cookie = '', headers = {}) {
    const res = await fetch(base + '/api/' + route, {
      method: ['session', 'identity'].includes(route) ? 'GET' : route === 'profile' ? 'PUT' : 'POST',
      headers: { 'content-type': 'application/json', origin: base, cookie, ...headers },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
    const raw = res.headers.get('set-cookie')
    return { status: res.status, data: await res.json(), cookie: raw?.split(';')[0], raw }
  }
  return { api, restart, dbPath }
}

const first = { username: '示例A', password: 'long-test-passphrase' }
const second = { username: '示例B', password: 'different-passphrase' }
const sample = {
  date: '2024-02-29',
  rhr: 67,
  sleep: null,
  steps: 0,
  source: '导入',
  recorded: '2024-03-01T02:00:00.000Z',
}

test('奶蛙会话与 v0.4–v0.9.0 分离，旧标签页不能误删试用、学习排除标记或同场对照', async (t) => {
  const { api, restart } = await start(t)
  const a = await api('register', first)
  assert.match(a.cookie, /^naiwa_v91_session=/)
  const legacy = [
    'zhiwei_session=',
    'zhitong_session=',
    'zhitong_v6_session=',
    'zhitong_v7_session=',
    'zhitong_v8_session=',
    'zhitong_v9_session=',
  ]
    .map((key) => a.cookie.replace('naiwa_v91_session=', key))
    .join('; ')
  assert.deepEqual((await api('session', undefined, legacy)).data, { user: null })
  const saved = {
    ...a.data.profile,
    journey: {
      study: { id: crypto.randomUUID(), startedAt: sample.recorded, paused: false },
      interests: [{ name: '篮球', goal: '与同学一起打球', wish: '还想参加' }],
      episodes: [
        {
          id: crypto.randomUUID(),
          activity: '篮球',
          day: sample.date,
          start: '17:00',
          minutes: 50,
          intent: '想参加',
          conflict: true,
          outcome: '缩短',
          actual: 20,
          feeling: '无不适',
          reasons: ['时间冲突'],
          denied: ['当时不适'],
          primary: '时间冲突',
          answers: { impact: '有顾虑但没影响' },
          skipLearning: true,
          note: '',
          createdAt: sample.recorded,
          updatedAt: sample.recorded,
          snapshot: {
            version: 'personal-v1',
            policy: 'adaptive-v3',
            reference: ['时间冲突', '担心再痛'],
            features: [1, 0, 0, 1, 1, 0, 50 / 120, ...Array(13).fill(0)],
            first: true,
            learned: [],
            hints: ['时间冲突'],
            evidence: ['已知有课'],
            at: sample.recorded,
          },
        },
      ],
    },
  }
  const userId = a.data.user.id
  const write = { userId, revision: 0, clientVersion: 9, profile: saved }
  assert.equal((await api('profile', write, a.cookie)).status, 200)
  await restart()
  const reopened = await api('login', first, legacy)
  const both = legacy + '; ' + reopened.cookie
  assert.deepEqual(reopened.data.profile, saved)
  const stripped = { userId, revision: reopened.data.revision, profile: a.data.profile }
  const refused = await api('profile', stripped, both)
  assert.equal(refused.status, 409)
  assert.match(refused.data.error, /版本过旧/)
  const old = structuredClone(saved)
  delete old.journey.episodes[0].skipLearning
  delete old.journey.episodes[0].snapshot.reference
  old.journey.episodes[0].snapshot.policy = 'precision-v2'
  const v8 = { ...stripped, profile: old, clientVersion: 8 }
  assert.equal((await api('profile', v8, both)).status, 409)
  delete old.journey.episodes[0].snapshot.policy
  delete old.journey.episodes[0].answers.impact
  const v7 = { ...stripped, profile: old, clientVersion: 7 }
  assert.equal((await api('profile', v7, both)).status, 409)
  delete old.journey.study
  const v6 = { ...stripped, profile: old, clientVersion: 6 }
  assert.equal((await api('profile', v6, both)).status, 409)
  const entry = old.journey.episodes[0]
  delete entry.denied
  delete entry.primary
  delete entry.answers
  delete entry.snapshot
  const v5 = { ...stripped, profile: old, clientVersion: 5 }
  assert.equal((await api('profile', v5, both)).status, 409)
  assert.deepEqual((await api('session', undefined, both)).data, reopened.data)
  // The same request from an aware client represents a confirmed reset or
  // restoration of a v0.4 backup. It must still obey the revision check.
  const reset = { ...stripped, clientVersion: 9 }
  assert.equal((await api('profile', { ...reset, revision: 0 }, both)).status, 409)
  assert.equal((await api('profile', reset, both)).status, 200)
  assert.deepEqual((await api('session', undefined, both)).data.profile, a.data.profile)
})

test('档案在重启后保留，不同账户数据隔离，旧版本和无效导入不能覆盖记录', async (t) => {
  const { api, restart } = await start(t)
  const a = await api('register', first)
  assert.equal(a.status, 200)
  assert.match(a.raw, /HttpOnly; SameSite=Strict/)
  assert.equal(a.data.profile.days.length, 0)
  assert.equal((await api('register', { ...first, username: '示例a' })).status, 409)
  const b = await api('register', second)
  assert.notEqual(a.data.user.id, b.data.user.id)
  const saved = {
    ...a.data.profile,
    name: '晓夏',
    health: { height: 160, weight: 50, measuredOn: sample.date },
    days: [sample],
  }
  const write = { userId: a.data.user.id, revision: 0, profile: saved }
  assert.equal((await api('profile', write)).status, 401)
  assert.equal((await api('profile', write, b.cookie)).status, 409)
  const concurrent = await Promise.all([
    api('profile', write, a.cookie),
    api('profile', write, a.cookie),
  ])
  assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409])
  for (const days of [
    [sample, sample],
    [{ ...sample, date: '2024-02-30' }],
    [{ ...sample, source: '演示' }],
  ]) {
    const invalid = await api(
      'profile',
      { ...write, revision: 1, profile: { ...saved, days } },
      a.cookie,
    )
    assert.equal(invalid.status, 400)
  }
  await restart()
  const restored = (await api('session', undefined, a.cookie)).data
  assert.deepEqual(restored.profile, saved)
  assert.equal(restored.revision, 1)
  assert.deepEqual((await api('session', undefined, b.cookie)).data, b.data)
})

test('v0.2 日记录可原样重开，新增及单独更新 HRV、呼吸频率和分项来源后保持隔离', async (t) => {
  const { api, dbPath, restart } = await start(t)
  const a = await api('register', first)
  const b = await api('register', second)
  const save = (account, revision, days) =>
    api(
      'profile',
      { userId: account.data.user.id, revision, profile: { ...account.data.profile, days } },
      account.cookie,
    )
  const read = async (account) => (await api('session', undefined, account.cookie)).data.profile.days
  const original = { source: '导入', recorded: sample.recorded }
  const manual = { source: '手动', recorded: '2024-03-02T06:00:00.000Z' }
  const legacy = { ...sample, origins: { rhr: original } }
  const untouched = { ...sample, date: '2024-03-01' }
  // v0.2 records have neither of the two new properties, not even null placeholders.
  assert.equal((await save(a, 0, [legacy, untouched])).status, 200)
  await restart()
  assert.deepEqual(await read(a), [legacy, untouched])

  const expanded = {
    ...legacy,
    hrv: 48.2,
    resp: 15.7,
    origins: { ...legacy.origins, hrv: manual, resp: original },
  }
  const onlyNewMetrics = {
    ...sample,
    date: '2024-03-02',
    rhr: null,
    steps: null,
    resp: 14.5,
    origins: { resp: original },
  }
  // The schema omits unmeasured optional fields, including explicit nulls, without inventing zeros.
  const otherAccount = { ...sample, hrv: 53.1 }
  assert.equal((await save(b, 0, [{ ...otherAccount, resp: null }])).status, 200)
  assert.equal((await save(a, 1, [expanded, untouched, { ...onlyNewMetrics, hrv: null }])).status, 200)
  assert.deepEqual(await read(a), [expanded, untouched, onlyNewMetrics])
  const changed = {
    ...expanded,
    hrv: 51.4,
    resp: 16.1,
    origins: { ...expanded.origins, resp: manual },
  }
  const days = [changed, untouched, onlyNewMetrics]
  assert.equal((await save(a, 2, days)).status, 200)
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const physical = db
      .prepare('SELECT extra FROM daily_records WHERE user_id = ? AND date = ?')
      .get(a.data.user.id, sample.date)
    assert.deepEqual(JSON.parse(physical.extra), {
      hrv: changed.hrv,
      resp: changed.resp,
      origins: changed.origins,
    })
  } finally {
    db.close()
  }
  for (const key of ['hrv', 'resp']) {
    const origins = { ...changed.origins, [key]: { ...manual, source: '演示' } }
    assert.equal((await save(a, 3, [{ ...changed, origins }])).status, 400)
  }
  await restart()
  assert.deepEqual(await read(a), days)
  assert.deepEqual(await read(b), [otherAccount])

  // Remove one field and then its entire day without affecting the second account.
  const cleared = { ...legacy, resp: changed.resp, origins: { rhr: original, resp: manual } }
  assert.equal((await save(a, 3, [{ ...cleared, hrv: null }, untouched])).status, 200)
  assert.deepEqual(await read(a), [cleared, untouched])
  assert.equal((await save(a, 4, [untouched])).status, 200)
  await restart()
  assert.deepEqual(await read(a), [untouched])
  assert.deepEqual(await read(b), [otherAccount])
})

test('复测不覆盖初值，旧日数据删除后跟踪仍可重启读取，同日不同账户互不影响', async (t) => {
  const { api, restart } = await start(t)
  const a = await api('register', first)
  const b = await api('register', second)
  const save = (account, revision, profile) =>
    api('profile', { userId: account.data.user.id, revision, profile }, account.cookie)
  const read = async (account) => (await api('session', undefined, account.cookie)).data
  const old = { ...a.data.profile, days: [sample] }
  assert.equal((await save(a, 0, old)).status, 200)
  await restart()
  assert.deepEqual((await read(a)).profile, old)
  const group = {
    id: crypto.randomUUID(),
    day: sample.date,
    period: 14,
    startedAt: '2024-03-01T04:00:00.000Z',
    initial: [
      {
        key: 'rhr',
        value: sample.rhr,
        source: sample.source,
        recorded: sample.recorded,
        count: 7,
        baseline: 60,
        low: 54,
        high: 65,
      },
    ],
    unusual: false,
    retests: [],
    dueAt: '2024-03-01T05:00:00.000Z',
  }
  const open = { ...old, followUps: [group] }
  const other = {
    ...b.data.profile,
    followUps: [{ ...group, id: crypto.randomUUID(), initial: [{ ...group.initial[0], value: 66 }] }],
  }
  assert.equal((await save(a, 1, open)).status, 200)
  assert.equal((await save(b, 0, other)).status, 200)
  const testReading = {
    id: crypto.randomUUID(),
    measuredAt: '2024-03-01T05:01:00.000Z',
    createdAt: '2024-03-01T05:02:00.000Z',
    condition: '相近条件',
    feeling: '差不多',
    note: '同一设备',
    values: { rhr: 63 },
  }
  const repeated = { ...group, retests: [testReading] }
  const saved = { ...old, followUps: [repeated] }
  assert.equal((await save(a, 2, saved)).status, 200)
  assert.deepEqual((await read(a)).profile, saved)
  const fake = { ...repeated, initial: [{ ...group.initial[0], source: '演示' }] }
  assert.equal((await save(a, 3, { ...saved, followUps: [fake] })).status, 400)
  assert.equal((await save(a, 1, open)).status, 409)
  assert.deepEqual((await read(a)).profile, saved)
  const { dueAt, ...finished } = repeated
  const closed = {
    ...old,
    days: [],
    followUps: [{ ...finished, closedAt: '2024-03-01T05:12:00.000Z', outcome: '已完成核对' }],
  }
  assert.equal((await save(a, 3, closed)).status, 200)
  await restart()
  assert.deepEqual((await read(a)).profile, closed)
  assert.deepEqual((await read(b)).profile, other)
  const cleared = { ...closed, followUps: [] }
  assert.equal((await save(a, 4, cleared)).status, 200)
  await restart()
  assert.deepEqual((await read(a)).profile, cleared)
  assert.deepEqual((await read(b)).profile, other)
})

test('只修改偏好不会重写日记录，混合保存只写入变更日期', async (t) => {
  const { api, dbPath } = await start(t)
  const { cookie, data } = await api('register', first)
  const save = (revision, profile) =>
    api('profile', { userId: data.user.id, revision, profile }, cookie)
  const changed = { ...sample, date: '2024-03-01' }
  const removed = { ...sample, date: '2024-03-02' }
  const profile = { ...data.profile, days: [sample, changed, removed] }
  assert.equal((await save(0, profile)).status, 200)
  const db = new DatabaseSync(dbPath)
  try {
    // Observe physical row operations, since an identical API result can hide
    // an unnecessary delete-and-reinsert or an unconditional SQL update.
    db.exec(`
      CREATE TABLE writes (event TEXT);
      CREATE TRIGGER log_i AFTER INSERT ON daily_records BEGIN
        INSERT INTO writes VALUES ('insert ' || NEW.date); END;
      CREATE TRIGGER log_u AFTER UPDATE ON daily_records BEGIN
        INSERT INTO writes VALUES ('update ' || NEW.date); END;
      CREATE TRIGGER log_d AFTER DELETE ON daily_records BEGIN
        INSERT INTO writes VALUES ('delete ' || OLD.date); END;
    `)
    const writes = () =>
      db
        .prepare('SELECT event FROM writes ORDER BY event')
        .all()
        .map((r) => r.event)
    profile.personalize = false
    assert.equal((await save(1, profile)).status, 200)
    assert.deepEqual(writes(), [])
    profile.days = [sample, { ...changed, sleep: 7.5 }, { ...sample, date: '2024-03-03' }]
    assert.equal((await save(2, profile)).status, 200)
    assert.deepEqual(writes(), ['delete 2024-03-02', 'insert 2024-03-03', 'update 2024-03-01'])
    assert.deepEqual((await api('session', undefined, cookie)).data.profile, profile)
  } finally {
    db.close()
  }
})

test('更新密码撤销旧会话，退出和删除账户使旧凭据失效并清理关联记录', async (t) => {
  const { api, dbPath } = await start(t)
  const a = await api('register', first)
  const b = await api('login', first)
  const userId = a.data.user.id
  const next = { username: first.username, password: 'replacement-passphrase' }
  const req = { userId, currentPassword: first.password, newPassword: next.password }
  assert.equal(
    (await api('password', { ...req, currentPassword: 'incorrect-passphrase' }, a.cookie)).status,
    403,
  )
  const changed = await api('password', req, a.cookie)
  assert.equal(changed.status, 200)
  for (const cookie of [a.cookie, b.cookie])
    assert.deepEqual((await api('session', undefined, cookie)).data, { user: null })
  assert.equal((await api('login', first)).status, 401)
  assert.equal((await api('logout', {}, changed.cookie)).status, 200)
  assert.deepEqual((await api('session', undefined, changed.cookie)).data, { user: null })
  const login = await api('login', next)
  assert.equal(login.data.user.id, userId)
  assert.equal(
    (
      await api(
        'profile',
        { userId, revision: 0, profile: { ...login.data.profile, days: [sample] } },
        login.cookie,
      )
    ).status,
    200,
  )
  assert.equal((await api('delete', { userId, password: first.password }, login.cookie)).status, 403)
  assert.equal((await api('delete', { userId, password: next.password }, login.cookie)).status, 200)
  assert.deepEqual((await api('session', undefined, login.cookie)).data, { user: null })
  assert.equal((await api('login', next)).status, 401)
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    for (const table of ['users', 'profiles', 'daily_records', 'sessions'])
      assert.equal(db.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0)
  } finally {
    db.close()
  }
})

test('拒绝跨站提交、非 JSON 写入和已过期的登录状态', async (t) => {
  const { api, dbPath } = await start(t)
  assert.equal((await api('register', first, '', { origin: 'https://example.org' })).status, 403)
  assert.equal((await api('register', first, '', { 'content-type': 'text/plain' })).status, 415)
  const a = await api('register', first)
  const db = new DatabaseSync(dbPath)
  try {
    db.exec('UPDATE sessions SET expires = 0')
  } finally {
    db.close()
  }
  assert.deepEqual((await api('session', undefined, a.cookie)).data, { user: null })
  assert.deepEqual((await api('identity', undefined, a.cookie)).data, { userId: null })
  assert.equal(
    (await api('profile', { userId: a.data.user.id, revision: 0, profile: a.data.profile }, a.cookie))
      .status,
    401,
  )
})
