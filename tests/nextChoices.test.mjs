import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleJourney } from '../src/journey/logic.ts'
import { compareWindows, nextChoices } from '../src/journey/choices.ts'

const { episodes, interests } = sampleJourney('2026-12-27')
test('原因选项不以事先线索替代确认，不将担忧当作不喜欢', () => {
  const a = episodes[5]
  assert.deepEqual(nextChoices(a, interests[0]), ['visit', 'connection'])
  assert.deepEqual(nextChoices(episodes[2], interests[0]), ['schedule'])
  assert.deepEqual(nextChoices(episodes[4], interests[0]), ['visit', 'connection'])
  assert.deepEqual(nextChoices({ ...episodes[4], reasons: ['兴趣变化'] }, interests[0]), ['interest'])
  assert.deepEqual(nextChoices({ ...a, again: '暂停提醒' }), ['visit'])
  assert.deepEqual(nextChoices({ ...a, reasons: [], feeling: '未知', pain: undefined }), ['interest'])
})
test('个人参与基线按完整自然日和有效反馈计数，两个窗口均至少三条才提示', () => {
  const { recent, previous, enough } = compareWindows(episodes, '2026-12-27')
  assert.equal(recent.known, 2)
  assert.equal(previous.known, 3)
  assert.equal(enough, false)
  const window = compareWindows([...episodes, { ...episodes[5], day: '2026-12-27' }], '2026-12-27')
  assert.equal(window.lower, true)
})
