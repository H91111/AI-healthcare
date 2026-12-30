import { fall, walk } from './fixtures/weda.ts'

export type Trace = {
  id: 'fall' | 'walk'
  title: string
  hz: number
  values: number[]
  triggerIndex: number | null
  unit: string
  source: string
}

// Offline demo only. Trigger on the first confirmed sequence, never on the file label.
export function findCandidate(values: readonly number[], hz = 50): number | null {
  if (!Number.isFinite(hz) || hz <= 0) return null
  const lowWindow = Math.ceil(hz * 0.5)
  const settleWindow = Math.ceil(hz * 1.5)
  const requiredStableSamples = Math.ceil(hz * 0.4)
  let low = -Infinity
  let impact = -Infinity
  let stable = 0

  for (const [i, a] of values.entries()) {
    if (!Number.isFinite(a) || a < 0) {
      low = impact = -Infinity
      stable = 0
      continue
    }
    if (a < 5) low = i
    if (a > 25 && i - low <= lowWindow) {
      impact = i
      low = -Infinity
    }
    stable = i - impact <= settleWindow && a >= 8 && a <= 12 ? stable + 1 : 0
    if (stable >= requiredStableSamples) return i
  }
  return null
}

const base =
  'https://github.com/joaojtmarques/WEDA-FALL/blob/39e3eff7c8dbd9d114ae59bbd0d9656932cd3576/dataset/50Hz'
const hz = 50
function trace(id: Trace['id'], title: string, folder: string, values: number[]): Trace {
  return {
    id,
    title,
    hz,
    values,
    unit: 'm/s²',
    source: `${base}/${folder}/U02_R03_accel.csv`,
    triggerIndex: findCandidate(values, hz),
  }
}

export const traces: Trace[] = [
  trace('fall', '坐姿后跌（模拟）', 'F07', fall),
  trace('walk', '日常步行', 'D01', walk),
]
