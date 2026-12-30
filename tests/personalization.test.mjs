import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ranked, blank } from '../src/model.ts'

test('cold start and personal data isolation', () => {
  assert.equal(blank('personal').days.length, 0)
  assert.equal(blank('personal').moods.length, 0)
  assert.equal(blank('demo').days.length, 15)
  assert.equal(ranked(undefined, []).learned, false)
})
test('opposite feedback in different states changes the fitted preference', () => {
  const high = { energy: 5, mood: 5 },
    low = { energy: 1, mood: 1 }
  const hist = [high, low, high, low].map((context, i) => ({
    activityId: 'listen',
    rating: i % 2 ? -1 : 1,
    context,
  }))
  const bonus = (c) => {
    const model = ranked(c, hist)
    assert.equal(model.learned, true)
    const prior = ranked(
      c,
      hist.map((h) => ({ ...h, context: undefined })),
    )
    const get = (r) => r.options.find((a) => a.id === 'listen').score
    return get(model) - get(prior)
  }
  assert.ok(bonus(high) > 0)
  assert.ok(bonus(low) < 0)
  assert.equal(ranked(high, hist.slice(0, 2)).learned, false)
})
