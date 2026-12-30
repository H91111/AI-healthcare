import test from 'node:test'
import assert from 'node:assert/strict'
import { createProfile, validateProfile } from '../server/schema.ts'
import { ranked } from '../src/model.ts'

test('a complete profile survives export with no credentials and valid date boundaries', () => {
  const health = {
    birthDate: '2000-02-29',
    height: 175.5,
    weight: 60,
    measuredOn: '2025-01-01',
    interests: ['摄影'],
    stepGoal: 7000,
    contactName: '测试联系人',
    contactPhone: '12345',
  }
  const original = { ...createProfile(), health }
  assert.deepEqual(
    validateProfile({
      ...original,
      password: 'omitted',
      userId: 'other',
      health: { ...health, extra: 1 },
    }),
    original,
  )
  for (const patch of [
    { measuredOn: undefined },
    { birthDate: '2001-02-29' },
    { weight: 0 },
    { stepGoal: 1.5 },
    { contactPhone: '123' },
    { interests: ['任意'] },
  ]) {
    assert.throws(() => validateProfile({ ...original, health: { ...health, ...patch } }))
  }
})
test('interests affect suggestions, while rating and time still matter', () => {
  const result = ranked(undefined, [], 10, ['摄影'])
  assert.equal(result.options[0].category, '摄影')
  assert.ok(!ranked(undefined, [], 5, ['摄影']).options.some((a) => a.minutes > 5))
  assert.notEqual(
    ranked(undefined, [{ activityId: 'photo', time: '2025-01-01', rating: -1 }], 10, ['摄影']).options[0]
      .id,
    'photo',
  )
})
