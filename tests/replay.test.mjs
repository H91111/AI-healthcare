import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findCandidate, traces } from '../src/replay.ts'

test('the staged event triggers within the manually annotated window, with no future samples', () => {
  const [fall, walk] = traces
  assert.equal(walk.triggerIndex, null)
  assert.ok(fall.triggerIndex !== null)
  const t = 1.5 + fall.triggerIndex / fall.hz
  assert.ok(t >= 2.3 && t <= 5.3)
  assert.equal(findCandidate(fall.values.slice(0, fall.triggerIndex), fall.hz), null)
  assert.equal(findCandidate(fall.values.slice(0, fall.triggerIndex + 1), fall.hz), fall.triggerIndex)
})

test('neither a lone impact nor missing readings nor continuing motion suffice', () => {
  const rest = Array(30).fill(9.8)
  assert.equal(findCandidate([50, ...rest]), null)
  assert.equal(findCandidate([3, NaN, 50, ...rest]), null)
  assert.equal(findCandidate([3, 50, ...Array(80).fill(18), ...rest]), null)
  assert.equal(findCandidate([3, ...rest, 50, ...rest]), null)
})

test('a shorter sample interval still requires a sustained settling period', () => {
  for (const hz of [10, 50, 100]) {
    const settling = Array(Math.ceil(0.4 * hz)).fill(10)
    assert.equal(findCandidate([3, 30, ...settling], hz), settling.length + 1)
  }
})
