import { reasons, type Episode, type Reason } from './types.ts'
import { personalWorry, type WorryDecision } from './worry.ts'

// v1 is frozen. Any change to the meaning or order of features needs another version.
export const MODEL_VERSION = 'personal-v1'
export const MIN_LABELS = 12
export const MIN_PER_CLASS = 4
export const CANDIDATE_CUTOFF = 0.65
type Estimate = { score: number; positive: number; negative: number }
type PersonalResult = {
  features: number[]
  labels: Partial<Record<Reason, Estimate>>
  worry?: WorryDecision
}

const startOf = (e: Episode) => Date.parse(e.day + 'T' + e.start)
const changed = (e: Episode) => ['缩短', '换方式', '没去'].includes(e.outcome)

// The caller passes exactly one account's current profile. There is no shared
// model or cache across profiles. Future corrections must not inform the past.
function history(item: Episode, rows: Episode[], at: string) {
  const cutoff = Math.min(startOf(item), Date.parse(at))
  const seen = new Set<string>()
  return rows
    .filter((r) => {
      if (r.id === item.id || r.demo !== item.demo || seen.has(r.id)) return false
      if (!changed(r) && r.outcome !== '照常') return false
      if (!(
        startOf(r) < cutoff &&
        Date.parse(r.createdAt) <= Date.parse(r.updatedAt) &&
        Date.parse(r.updatedAt) < cutoff
      ))
        return false
      if (r.pain && !(Date.parse(r.day + 'T' + r.pain.at) < cutoff)) return false
      if (r.snapshot && !(Date.parse(r.snapshot.at) <= Date.parse(r.updatedAt))) return false
      seen.add(r.id)
      return true
    })
    .sort((a, b) => startOf(b) - startOf(a) || a.id.localeCompare(b.id))
}

// The question is asked after the participation outcome is known, but
// before asking for sensations, notes, causes or preferences for next time.
function featuresOf(item: Episode, prior: Episode[], at: string) {
  const start = new Date(startOf(item))
  const hour = (2 * Math.PI * (start.getHours() + start.getMinutes() / 60)) / 24
  const since = new Date(Math.min(+start, Date.parse(at)))
  since.setDate(since.getDate() - 28)
  const window = prior.filter((e) => startOf(e) >= +since)
  const same = window.filter((e) => e.activity.trim() === item.activity.trim())
  const other = window.filter((e) => e.activity.trim() !== item.activity.trim())
  const rate = (set: Episode[]) => set.filter(changed).length / Math.max(set.length, 1)
  const wish = same.find((e) => e.again)?.again
  return [
    +(item.outcome === '缩短'),
    +(item.outcome === '换方式'),
    +(item.outcome === '没去'),
    +item.conflict,
    +(item.intent === '想参加'),
    +(item.intent === '不想参加'),
    Math.min(item.minutes, 120) / 120,
    +[0, 6].includes(start.getDay()),
    Math.sin(hour),
    Math.cos(hour),
    +(same.length > 0),
    rate(same),
    +same.some((e) => e.feeling === '不适' || !!e.pain),
    +same.some((e) => e.reasons.includes('担心再痛')),
    +(wish === '还想参加'),
    +(wish === '想换兴趣'),
    +(other.length > 0),
    rate(other),
    +other.some((e) => e.reasons.includes('时间冲突')),
    +other.some((e) => e.joy != null && e.joy >= 4),
  ]
}

type Example = { x: number[]; y: number }
const sigmoid = (value: number) => 1 / (1 + Math.exp(-value))

// Minimize the average logistic loss + λ/2 ||w||². Bound the learning
// rate using the trace of an upper bound on the Hessian. No intercept penalty.
export function fitLogistic(examples: Example[], positive: number) {
  const count = examples.length
  const dims = examples[0].x.length
  const mean = new Float64Array(dims)
  for (const { x } of examples) for (let j = 0; j < dims; j++) mean[j] += x[j] / count
  let norm = 1 // intercept
  for (const { x } of examples) for (let j = 0; j < dims; j++) norm += (x[j] - mean[j]) ** 2 / count
  const lambda = 0.035
  const step = 1 / (0.25 * norm + lambda)
  const w = new Float64Array(dims)
  const g = new Float64Array(dims)
  let b = Math.log(positive / (count - positive))
  function score(x: number[]) {
    let z = b
    for (let j = 0; j < dims; j++) z += w[j] * (x[j] - mean[j])
    return sigmoid(z)
  }
  for (let i = 0; i < 160; i++) {
    g.fill(0)
    let gb = 0
    for (const { x, y } of examples) {
      const error = (score(x) - y) / count
      gb += error
      for (let j = 0; j < dims; j++) g[j] += error * (x[j] - mean[j])
    }
    b -= step * gb
    let largest = Math.abs(gb)
    for (let j = 0; j < dims; j++) {
      const delta = g[j] + lambda * w[j]
      w[j] -= step * delta
      largest = Math.max(largest, Math.abs(delta))
    }
    if (largest < 1e-6) break
  }
  return score
}

// Missing labels are never implicit negatives. Fit only the labels with
// enough explicit feedback. An omitted score means "use the fallback".
export function personalModel(item: Episode, episodes: Episode[], at: string): PersonalResult {
  const prior = history(item, episodes, at)
  const features = featuresOf(item, prior, at)
  const labels: PersonalResult['labels'] = {}
  if (!changed(item) || !features.every(Number.isFinite)) return { features, labels }
  const ready = prior.filter((e) => {
    const s = e.snapshot
    return (
      changed(e) &&
      s?.first === true &&
      s.version === MODEL_VERSION &&
      Date.parse(e.createdAt) <= Date.parse(s.at) &&
      s.features?.length === features.length &&
      s.features.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)
    )
  })
  for (const reason of reasons) {
    if (reason === '其他') continue // no coherent phenomenon to predict
    const examples: Example[] = []
    let positive = 0
    for (const row of ready) {
      const yes = row.reasons.includes(reason)
      const no = !!row.denied?.includes(reason)
      if (yes === no) continue
      examples.push({ x: row.snapshot!.features!, y: +yes })
      if (yes) positive++
    }
    const negative = examples.length - positive
    if (examples.length < MIN_LABELS || Math.min(positive, negative) < MIN_PER_CLASS) continue
    labels[reason] = { score: fitLogistic(examples, positive)(features), positive, negative }
  }
  return { features, labels, worry: personalWorry(ready, features) }
}

// Standalone deterministic stress fixture. Never appended to any profile.
// Generate simulated self-reports first, then noisy correlated observations.
// Include hidden labels to exercise the missing-answer mask.
export function syntheticHistory(today: string, seed = 20261230): Episode[] {
  const chance = (p: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296 < p
  }
  const rows: Episode[] = []
  for (let index = 0; index < 96; index++) {
    const date = new Date(today + 'T12:00')
    date.setDate(date.getDate() + index - 96)
    const day = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0'),
    ].join('-')
    const hour = chance(0.6) ? 17 : chance(0.5) ? 10 : 14
    const hhmm = (minute: number) => hour + ':' + String(minute).padStart(2, '0')
    const io = (minute: number) => new Date(day + 'T' + hhmm(minute)).toISOString()
    const truth: Reason[] = []
    const discomfort = chance(0.31)
    const concern = chance(0.23)
    const deadline = chance(0.39)
    const losingInterest = chance(0.22)
    if (discomfort) truth.push('当时不适')
    if (concern) truth.push('担心再痛')
    if (deadline) truth.push('时间冲突')
    if (losingInterest) truth.push('兴趣变化')
    if (chance(0.12)) truth.push('场地或同伴')
    if (chance(0.17)) truth.push('情绪或精力')
    if (!truth.length) truth.push('其他')
    const activity = chance(0.7) ? '篮球' : '摄影'
    const outcome = chance(discomfort ? 0.72 : 0.12)
      ? '缩短'
      : chance(concern ? 0.78 : 0.23)
        ? '换方式'
        : '没去'
    const intent = chance(losingInterest ? 0.65 : 0.1) ? '不想参加' : chance(0.25) ? '不确定' : '想参加'
    const result: Episode = {
      id: 'fixture-' + index,
      activity,
      day,
      start: hhmm(0),
      minutes: chance(0.5) ? 45 : 60,
      outcome,
      intent,
      conflict: chance(deadline ? 0.8 : 0.1),
      demo: true,
      createdAt: new Date(day + 'T08:00').toISOString(),
      updatedAt: io(52),
      feeling: discomfort ? '不适' : chance(0.55) ? '无不适' : '未知',
      note: '模拟场次，仅用于验证算法流程',
      reasons: truth.filter(() => chance(0.9)),
      denied: reasons.filter((r) => r !== '其他' && !truth.includes(r) && chance(0.66)),
      again: losingInterest ? '想换兴趣' : '还想参加',
      joy: chance(0.6) ? 4 : 2,
    }
    const at = io(49)
    const features = featuresOf(result, history(result, rows, at), at)
    result.snapshot = { at, first: true, features, hints: [], version: MODEL_VERSION }
    rows.push(result)
  }
  return rows
}
