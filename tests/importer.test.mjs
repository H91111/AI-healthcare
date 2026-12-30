import assert from 'node:assert/strict'
import test from 'node:test'
import { dailyCSV, parseBackup, parseCSV, planCSV } from '../src/importer.ts'
import { createProfile } from '../server/schema.ts'
import { keepOrigins } from '../src/model.ts'

const old = {
  date: '2025-01-15',
  rhr: 71,
  sleep: 7.5,
  steps: 0,
  source: '手动',
  recorded: '2025-01-15T12:34:00.000Z',
}

test('中英文 CSV 允许换列、缺测和零值，Excel 导出回读保留小时与分钟', () => {
  const { entries, duplicates } = parseCSV(
    '\uFEFF步数,日期,睡眠时长（小时）,静息心率\r\n"0",2025/1/15,07:31,\r\n,2025-01-14,7.5,72\r\n,2025/1/15,,66',
  )
  assert.equal(duplicates, 1)
  assert.equal(entries[0].date, '2025-01-14')
  assert.equal(entries[1].steps, 0)
  assert.equal(entries[1].rhr, 66)
  assert.equal(entries[1].sleep, 451 / 60)
  assert.equal(entries[0].steps, null)
  const withoutTime = (rows) => rows.map(({ recorded, ...rest }) => rest)
  const exported = dailyCSV(entries)
  assert.ok(exported.startsWith('\uFEFF日期,静息心率,睡眠时长,步数'))
  assert.deepEqual(withoutTime(parseCSV(exported).entries), withoutTime(entries))
  assert.ok(parseCSV('date,steps\n2024-02-29,0').entries[0].source === '导入')
})

test('空白项不删除已有数据，变更仅在选择合并后生效，重导入不重复写入', () => {
  const incoming = parseCSV('date,rhr,sleep,steps\n2025-01-15,65,,\n2025-01-16,,,123')
  const skipped = planCSV([old], incoming, 'skip')
  assert.deepEqual([skipped.added, skipped.updated, skipped.skipped], [1, 0, 1])
  assert.deepEqual(skipped.days[0], old)
  const merged = planCSV([old], incoming, 'merge')
  assert.deepEqual([merged.added, merged.updated, merged.skipped], [1, 1, 0])
  assert.equal(merged.days[0].rhr, 65)
  assert.equal(merged.days[0].steps, 0)
  assert.equal(merged.days[0].sleep, 7.5)
  assert.ok(!('hrv' in merged.days[0]) && !('resp' in merged.days[0]))
  assert.equal(old.rhr, 71)
  const again = planCSV(merged.days, incoming, 'merge')
  assert.equal(again.skipped, 2)
  assert.deepEqual(again.days, merged.days)
})

test('部分导入和再次手动编辑后，未修改的指标保留来源和录入时间，备份也可还原', () => {
  const incoming = parseCSV('date,rhr,steps\n2025-01-15,65,0')
  const [merged] = planCSV([old], incoming, 'merge').days
  assert.deepEqual(merged.origins.sleep, { source: '手动', recorded: old.recorded })
  assert.deepEqual(merged.origins.steps, merged.origins.sleep)
  const edit = keepOrigins({ ...old, rhr: 65, steps: 50, recorded: '2025-01-16T00:30:00.000Z' }, merged)
  assert.equal(edit.origins.rhr.source, '导入')
  assert.equal(edit.origins.rhr.recorded, merged.recorded)
  assert.equal(edit.origins.sleep.recorded, old.recorded)
  assert.equal(edit.origins.steps, undefined)
  const backup = { mode: 'personal', ...createProfile(), days: [edit] }
  assert.deepEqual(parseBackup(JSON.stringify(backup)).days, [edit])
  edit.origins.rhr.source = '演示'
  assert.throws(() => parseBackup(JSON.stringify(backup)), /来源/)
})

test('日期冲突、缺失、非法值和无法识别的列均阻止导入，返回可定位的提示', () => {
  for (const [csv, pattern] of [
    ['date,steps\n2025-02-29,123', /第 2 行/],
    ['date,rhr\n2099-01-01,85', /日期/],
    ['date,rhr\n2025-01-03,77\n2025-1-3,68', /第 3 行.*冲突/],
    ['date,sleep\n2025-01-01,24:01', /睡眠时长/],
    ['date,sleep\n2025-01-01,07:65', /睡眠时长/],
    ['date,steps\n2025-01-01,2.5', /步数/],
    ['date,rhr\n2025-01-01,=SUM(A1)', /静息心率/],
    ['date,rhr,steps\n2025-01-01,70', /列数/],
    ['date,rhr,steps\n2025-01-01,,', /至少/],
    ['date,体温\n2025-01-01,37', /不支持/],
    ['date,steps,步数\n2025-01-01,5,5', /重复/],
    [dailyCSV([]), /没有身体数据/],
  ])
    assert.throws(() => parseCSV(csv), pattern)
})

test('旧版个人备份恢复完整记录，拒绝演示数据和不正确的档案', () => {
  const { health, ...v1 } = createProfile()
  const original = {
    ...v1,
    days: [old],
    moods: [{ time: old.recorded, day: old.date, mood: 4, energy: 3, note: '放松' }],
  }
  const restored = parseBackup(JSON.stringify({ mode: 'personal', ...original }))
  assert.deepEqual(restored, { ...original, health: {} })
  const v2 = {
    ...restored,
    health: { bloodType: 'A', contactName: '小林', contactPhone: '13800000000' },
  }
  assert.deepEqual(
    parseBackup(JSON.stringify({ version: 2, mode: 'personal', exportedAt: old.recorded, ...v2 })),
    v2,
  )
  for (const extra of [
    { mode: 'demo' },
    { version: 10 },
    { days: [{ ...old, source: '演示' }] },
    { health: { contactName: '小林', contactPhone: '-----' } },
    { moods: [{ ...original.moods[0], demo: true }] },
    { events: undefined },
    { days: [old, old] },
  ])
    assert.throws(() => parseBackup(JSON.stringify({ mode: 'personal', ...v2, ...extra })))
  assert.throws(() => parseBackup('{"mode":"personal"}'))
})

test('v0.3 模板为空，支持仅填 HRV 或静息呼吸频率、任意列序，旧记录无新增字段', () => {
  assert.equal(
    dailyCSV([]),
    '\uFEFF日期,静息心率,睡眠时长,步数,HRV（RMSSD 毫秒）,静息呼吸频率（次/分）\r\n',
  )
  const rows = parseCSV('呼吸频率,日期,心率变异性（毫秒）\n,2025-1-15,0.1\n150,2025-1-16,').entries
  assert.equal(rows[0].hrv, 0.1)
  assert.ok(!('resp' in rows[0]))
  assert.equal(rows[1].resp, 150)
  assert.ok(!('hrv' in rows[1]))
  const restore = (days) =>
    parseBackup(JSON.stringify({ mode: 'personal', version: 3, ...createProfile(), days }))
  assert.deepEqual(restore(rows).days, rows)
  const csv = dailyCSV([old, rows[1]])
  const [legacy, breathing] = parseCSV(csv).entries
  assert.ok(!('hrv' in legacy) && !('resp' in legacy))
  assert.ok(!('hrv' in breathing))
  assert.equal(breathing.resp, 150)
  const { entries, duplicates } = parseCSV(
    'date,HRV_RMSSD_MS,resting_respiratory_rate\n2025-1-15,1000,\n2025-1-15,,0.1',
  )
  assert.equal(duplicates, 1)
  assert.equal(entries[0].hrv, 1000)
  assert.equal(entries[0].resp, 0.1)
  const [both] = parseCSV(dailyCSV(entries)).entries
  assert.equal(both.hrv, 1000)
  assert.equal(both.resp, 0.1)
  assert.deepEqual(restore(entries).days, entries)
})

test('新旧格式 CSV 交替导入和手动修改保留未变更指标的来源和时间，v0.3 备份可恢复', () => {
  const original = { ...old, hrv: 38.6, resp: 16.2 }
  const data = parseCSV('date,hrv,resp\n2025-01-15,,15.5')
  assert.deepEqual(planCSV([original], data, 'skip').days, [original])
  const [merged] = planCSV([original], data, 'merge').days
  assert.equal(merged.hrv, original.hrv)
  assert.equal(merged.resp, 15.5)
  assert.deepEqual(merged.origins.hrv, { source: '手动', recorded: original.recorded })
  assert.equal(merged.origins.resp, undefined)
  assert.equal(planCSV([merged], data, 'merge').skipped, 1)
  const [legacy] = planCSV([merged], parseCSV('日期,步数\n2025-01-15,250'), 'merge').days
  assert.equal(legacy.hrv, original.hrv)
  assert.equal(legacy.resp, 15.5)
  const edit = keepOrigins(
    { ...original, steps: 250, hrv: 40, resp: 15.5, recorded: '2025-01-17T12:00:00.000Z' },
    legacy,
  )
  assert.deepEqual(edit.origins.resp, { source: '导入', recorded: merged.recorded })
  assert.equal(edit.origins.hrv, undefined)
  const backup = { mode: 'personal', version: 3, ...createProfile(), days: [edit] }
  assert.deepEqual(parseBackup(JSON.stringify(backup)).days, [edit])
  edit.origins.resp.source = '演示'
  assert.throws(() => parseBackup(JSON.stringify(backup)), /来源/)
})

test('CSV 和备份拒绝新指标的零值、越界、过多小数及无对应读数的来源', () => {
  const fromJSON = (day) =>
    parseBackup(JSON.stringify({ mode: 'personal', version: 3, ...createProfile(), days: [day] }))
  for (const [key, max, label] of [
    ['hrv', 1000, /HRV/],
    ['resp', 150, /静息呼吸频率/],
  ]) {
    for (const value of [0, -0.1, 0.01, 15.63, max + 0.1, 'NaN']) {
      assert.throws(() => parseCSV('日期,' + key + '\n2025-1-15,' + value), label)
      assert.throws(() => fromJSON({ ...old, [key]: value }), label)
    }
    assert.throws(() => fromJSON({ ...old, [key]: '16.5' }), label)
    assert.throws(
      () => fromJSON({ ...old, origins: { [key]: { recorded: old.recorded, source: '手动' } } }),
      /缺失指标/,
    )
    assert.throws(() => parseCSV('date,' + key + '\n2025-1-15,16\n2025-1-15,16.5'), /第 3 行.*冲突/)
  }
  assert.throws(() => parseCSV('日期,呼吸频率,resp\n2025-1-15,12,12'), /重复/)
  assert.throws(() => parseCSV('日期,hrv,resp\n2025-1-15,,'), /至少/)
  assert.deepEqual(fromJSON({ ...old, hrv: null, resp: null }).days, [old])
})
