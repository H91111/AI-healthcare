import type { Day } from './engine.ts'

export type Scenario = 'calm' | 'shift' | 'walk' | 'poor'
export type Frame = {
  seq: number
  at: string
  hr: number | null
  resp: number | null
  quality: 'good' | 'loose' | 'lost'
  activity: 'rest' | 'walk'
  steps: number
}

export const frameCount = 60
const dayMs = 86_400_000
const tenth = (v: number) => Math.round(v * 10) / 10

// All scenarios share the same synthetic history. UTC arithmetic advances
// calendar dates without local daylight-saving changes shifting a sample.
function historyFor(date: string): Day[] {
  const end = Date.parse(date + 'T00:00:00Z')
  if (!Number.isFinite(end) || new Date(end).toISOString().slice(0, 10) !== date)
    throw new RangeError('模拟日期格式应为 YYYY-MM-DD')
  return Array.from({ length: 28 }, (_, i) => {
    const d = end / dayMs - 28 + i
    return {
      date: new Date(d * dayMs).toISOString().slice(0, 10),
      rhr: Math.round(68 + 2.7 * Math.sin(d * 1.7) + Math.cos(d * 0.7)),
      resp: tenth(15 + 0.65 * Math.cos(d * 1.4) + 0.2 * Math.sin(d * 0.9)),
      sleep: Math.round(444 + 23 * Math.sin(d * 1.2) + 10 * Math.cos(d * 0.5)) / 60,
      hrv: Math.round(52 + 4 * Math.cos(d * 1.9) + 2 * Math.sin(d * 0.6)),
      steps: Math.round(420 + 165 * Math.sin(d * 0.8) + 60 * Math.cos(d * 2.3)),
    }
  })
}

/** 合成演示。昨夜睡眠、夜间 HRV 来自独立日汇总，不从 60 秒的心率推算。 */
export function sampleStream(
  scenario: Scenario,
  date: string,
): {
  history: Day[]
  summary: Day
  frames: Frame[]
} {
  const shifted = scenario === 'shift'
  const history = historyFor(date)
  const summary: Day = { date, sleep: shifted ? 5 : 7.5, hrv: shifted ? 32 : 53 }
  let steps = 426
  const frames = Array.from({ length: frameCount }, (_, i): Frame => {
    const seq = i + 1
    const moving = scenario === 'walk' && seq >= 11 && seq <= 40
    const interrupted = scenario === 'poor' && seq >= 11 && seq <= 40
    const quality = interrupted ? (seq <= 23 ? 'loose' : 'lost') : 'good'
    if (moving) steps += seq % 3 === 0 ? 1 : 2
    const effort = moving ? Math.min((seq - 10) / 9, 1) : 0
    const pulse = (shifted ? 84 : 68) + 35 * effort + 2 * Math.sin(i * 0.63) + Math.cos(i * 1.21)
    const breath = (shifted ? 19.2 : 15) + 6 * effort + 0.4 * Math.sin(i * 0.44) + 0.2 * Math.cos(i)
    return {
      seq,
      at: '08:00:' + String(i).padStart(2, '0'),
      hr: quality === 'good' ? Math.round(pulse) : null,
      resp: quality === 'good' ? tenth(breath) : null,
      activity: moving ? 'walk' : 'rest',
      quality,
      steps,
    }
  })
  return { history, summary, frames }
}

function median(values: number[]) {
  values.sort((a, b) => a - b)
  const middle = Math.floor(values.length / 2)
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2
}

function readable(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value > 0
}

/** 最近 12 个模拟秒内的短时中位数，仅作教学代理值，不是设备提供的静息测量。 */
export function receive(frames: Frame[], summary: Day) {
  const bySeq = new Map<number, Frame>()
  let last = 0
  for (const f of frames) {
    if (!Number.isInteger(f.seq) || f.seq < 1 || f.seq > frameCount) continue
    last = Math.max(last, f.seq)
    // Late packets can fill a gap, but a duplicate must not count twice.
    const prior = bySeq.get(f.seq)
    if (!prior || prior.quality === 'lost' || (prior.quality === 'loose' && f.quality === 'good'))
      bySeq.set(f.seq, f)
  }
  const pulse: number[] = []
  const breath: number[] = []
  let valid = 0,
    lost = 0,
    loose = 0,
    moving = 0
  let steps: number | null = null
  let latestValid = false
  for (let seq = 1; seq <= last; seq++) {
    const f = bySeq.get(seq)
    if (!f || f.quality === 'lost') {
      lost++
      continue
    }
    if (Number.isSafeInteger(f.steps) && f.steps >= 0) steps = f.steps
    if (f.quality !== 'good' || !readable(f.hr) || !readable(f.resp)) {
      loose++
      continue
    }
    if (f.activity !== 'rest') {
      moving++
      continue
    }
    valid++
    if (seq === last) latestValid = true
    if (seq > last - 12) {
      pulse.push(f.hr)
      breath.push(f.resp)
    }
  }
  const windowCount = pulse.length
  const ready = latestValid && windowCount >= 8
  const day: Day = {
    date: summary.date,
    sleep: summary.sleep,
    hrv: summary.hrv,
    steps,
    rhr: ready ? Math.round(median(pulse)) : null,
    resp: ready ? tenth(median(breath)) : null,
  }
  return { day, valid, lost, loose, moving, windowCount, ready }
}
