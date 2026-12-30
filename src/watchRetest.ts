import { assess, type Period } from './insight.ts'
import { receive, type Frame } from './wearable.ts'
import type { Day } from './engine.ts'

export const retestLength = 12
export const retestSpeed = 4
export type RetestScript = 'usual' | 'elevated' | 'unstable'

// The second stream has its own sequence numbers. Its quality window must never
// use the original segment to make up for too few valid frames.
export function retestFrames(script: RetestScript, steps: number): Frame[] {
  return Array.from({ length: retestLength }, (_, i) => {
    const seq = i + 1
    const quality = script !== 'unstable' || seq % 2 ? 'good' : seq % 4 ? 'loose' : 'lost'
    const high = script === 'elevated'
    return {
      seq,
      at: '08:01:' + String(i).padStart(2, '0'),
      quality,
      activity: 'rest',
      steps,
      hr: quality === 'good' ? (high ? 83 : 68) + [1, 0, -2, 2, -1, 0][i % 6] : null,
      resp: quality === 'good' ? ((high ? 190 : 150) + [2, -2, 0, 1, 0, -1][i % 6]) / 10 : null,
    }
  })
}

export function compareRetest(history: Day[], first: Day, period: Period, frames: Frame[]) {
  const sample = receive(frames.filter((f) => f.seq <= retestLength), first)
  const firstReady = first.rhr != null && first.resp != null
  const finished = frames.some((f) => f.seq === retestLength)
  const accepted = firstReady && finished && sample.ready
  const comparison = accepted ? assess([...history, sample.day], first.date, period) : null
  return { count: sample.windowCount, comparison }
}
