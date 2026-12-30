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
    { version: 3 },
    { days: [{ ...old, source: '演示' }] },
    { health: { contactName: '小林', contactPhone: '-----' } },
    { moods: [{ ...original.moods[0], demo: true }] },
    { events: undefined },
    { days: [old, old] },
  ])
    assert.throws(() => parseBackup(JSON.stringify({ mode: 'personal', ...v2, ...extra })))
  assert.throws(() => parseBackup('{"mode":"personal"}'))
})
