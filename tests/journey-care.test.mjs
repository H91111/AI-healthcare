import assert from 'node:assert/strict'
import test from 'node:test'
import { applyCareAction, canChoose, canFinish, localMinute } from '../src/journey/careSchedule.ts'

const now = new Date(2026, 11, 30, 14, 0)
const sample = {
  task: '示例任务', limits: '原限制', stop: '原停止条件', feedback: '',
  date: '2026-12-30', slots: ['17:00', '20:00'], busy: ['17:00'],
  status: '待安排', updatedAt: now.toISOString(),
}
const choose = { kind: 'choose', slot: '20:00' }

test('转录任务只能选择原定且无冲突的时段，全部冲突不会代为改期', () => {
  assert.equal(localMinute(now), '2026-12-30T14:00')
  assert.equal(canChoose(sample, '20:00', localMinute(now)), true)
  for (const slot of ['15:00', '17:00']) {
    assert.throws(() => applyCareAction(sample, { kind: 'choose', slot }, now))
  }
  const chosen = applyCareAction(sample, choose, now)
  assert.equal(chosen.status, '已安排')
  const conflict = applyCareAction(chosen, { kind: 'conflict', slot: '20:00' }, now)
  assert.deepEqual(conflict, { ...sample, busy: sample.slots })
  const cleared = applyCareAction(conflict, { kind: 'conflict', slot: '17:00' }, now)
  assert.equal(cleared.status, '待安排')
  assert.equal(cleared.selected, undefined)
  assert.deepEqual(sample.busy, ['17:00'])
})

test('暂停保留原记录，核对后仍须手动选择，过期时段不可重新安排', () => {
  const chosen = applyCareAction(sample, choose, now)
  const paused = applyCareAction(chosen, { kind: 'pause', feedback: '  需要核对  ' }, now)
  assert.equal(paused.feedback, '需要核对')
  assert.equal(paused.selected, '20:00')
  assert.throws(() => applyCareAction(paused, choose, now))
  const resumed = applyCareAction(paused, { kind: 'resume' }, now)
  assert.equal(resumed.selected, undefined)
  assert.equal(resumed.status, '待安排')
  const tomorrow = new Date(2026, 11, 31, 0, 1)
  assert.throws(() => applyCareAction(paused, { kind: 'resume' }, tomorrow))
  assert.throws(() => applyCareAction(resumed, choose, tomorrow))
})

test('只能对已选且已开始的任务确认完成，完成后不会重复安排', () => {
  const chosen = applyCareAction(sample, choose, now)
  const completion = { kind: 'complete', feedback: '已完成并记录' }
  assert.equal(canFinish(chosen, localMinute(now)), false)
  assert.throws(() => applyCareAction(chosen, completion, now))
  const start = new Date(2026, 11, 30, 20, 0)
  assert.equal(canFinish(chosen, localMinute(start)), true)
  assert.throws(() => applyCareAction(sample, completion, start))
  const done = applyCareAction(chosen, completion, start)
  assert.equal(done.status, '已完成')
  assert.equal(done.feedback, completion.feedback)
  assert.throws(() => applyCareAction(done, choose, start))
})
