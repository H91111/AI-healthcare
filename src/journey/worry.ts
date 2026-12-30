import type { Episode } from './types.ts'

// A small conditional-frequency model for a particularly costly false alarm.
// Use only the known outcome, not previous pain or the current answer.
// Small groups share a weak prior across the three participation outcomes.
export type Example = { x: number[]; y: number }
const outcomes = ['缩短', '换方式', '没去'] as const
const group = (x: number[]) => x.slice(0, 3).findIndex((v) => v === 1)
const sum = (items: Example[]) => items.reduce((n, r) => n + r.y, 0)
const SHRINKAGE = 4
const MIN_HITS = 2

export function fitWorry(train: Example[], validation: Example[]) {
  const pos = sum(train),
    known = sum(validation)
  const ready =
    train.length >= 12 &&
    Math.min(pos, train.length - pos) >= 4 &&
    Math.min(known, validation.length - known) >= 2
  const base = pos / Math.max(1, train.length)
  // A branch needs repeated support in train, then independent validation.
  // Never carve an already small validation group into subgroups by prior pain.
  const bands = outcomes.map((outcome, i) => {
    const a = train.filter((r) => group(r.x) === i)
    const b = validation.filter((r) => group(r.x) === i)
    const yes = sum(a),
      hits = sum(b)
    const score = (yes + SHRINKAGE * base) / (a.length + SHRINKAGE)
    const distinctive = a.length >= 4 && yes >= MIN_HITS && score > base
    // Require at least 2 validation observations. Pool four pseudo-observations
    // from training when judging whether the pattern is still above baseline.
    const validationScore = (hits + SHRINKAGE * score) / (b.length + SHRINKAGE)
    const verified = b.length >= 2 && 3 * hits >= b.length && validationScore > Math.max(base, 1 / 3)
    const accepted = ready && distinctive && verified
    return { outcome, score, train: a.length, yes, checked: b.length, hits, accepted }
  })
  function decide(x: number[]) {
    const band = bands[group(x)]
    return { ready, suggest: !!band?.accepted, band }
  }
  return { ready, bands, decide }
}
export type WorryDecision = ReturnType<ReturnType<typeof fitWorry>['decide']>

// Only rows that passed personalModel's history and snapshot filters enter.
// Preserve real availability: a retrospective edit after the validation cutoff
// is not a training answer for that validation period.
export function personalWorry(eligible: Episode[], query: number[]): WorryDecision {
  const rows = eligible
    .filter((e) => e.reasons.includes('担心再痛') !== !!e.denied?.includes('担心再痛'))
    .sort((a, b) => Date.parse(a.snapshot!.at) - Date.parse(b.snapshot!.at) || a.id.localeCompare(b.id))
  const cut = Math.floor(rows.length * 0.75)
  const before = rows[cut]?.snapshot?.at
  const example = (e: Episode): Example => ({
    x: e.snapshot!.features!,
    y: +e.reasons.includes('担心再痛'),
  })
  const train = rows
    .slice(0, cut)
    .filter((e) => before && Date.parse(e.updatedAt) < Date.parse(before))
    .map(example)
  const validation = rows.slice(cut).map(example)
  return fitWorry(train, validation).decide(query)
}

export function worryExplanation({ ready, band, suggest }: WorryDecision) {
  if (!ready || !band) return '担心再痛的个人对照不足，不预判这项原因。'
  return (
    '同为“' +
    band.outcome +
    '”的验证记录有 ' +
    band.checked +
    ' 条，其中 ' +
    band.hits +
    ' 条确认顾虑有影响。' +
    (suggest ? '本次仅列为待核实。' : '未通过训练与验证条件，不列为候选。')
  )
}
