import { reasons, type Reason } from './types.ts'
import { predict } from './logic.ts'
import { fitWorry } from './worry.ts'
import {
  CANDIDATE_CUTOFF,
  MIN_LABELS,
  MIN_PER_CLASS,
  fitLogistic,
  syntheticHistory,
} from './personalModel.ts'

export type TrialRow = {
  participant: string
  order: number
  features: number[]
  hints: Reason[]
  yes: Reason[]
  no: Reason[]
}

export type Metrics = {
  tp: number
  fp: number
  fn: number
  tn: number
  precision: number | null
  recall: number | null
  f1: number | null
}

type SplitMode = 'empty' | 'time' | 'participants'
const targets = reasons.filter((r) => r !== '其他')
const MIN_VALIDATION_CLASS = 2
const grid = Array.from({ length: 15 }, (_, i) => (15 + 5 * i) / 100)
const ratio = (n: number, d: number) => (d ? n / d : null)
const uniqueUsers = (rows: TrialRow[]) => new Set(rows.map((r) => r.participant)).size

// Partition without inspecting labels. All six targets share exactly the same
// held-out rows. Participants use random study identifiers, never account IDs.
function partition(rows: TrialRow[]) {
  const groups = new Map<string, TrialRow[]>()
  for (const row of rows) {
    if (
      !row.participant ||
      !Number.isSafeInteger(row.order) ||
      row.order < 0 ||
      row.features.length !== 20 ||
      !row.features.every((f) => Number.isFinite(f) && Math.abs(f) <= 1) ||
      row.yes.some((r) => row.no.includes(r))
    )
      throw new Error('样本顺序、向量或回答有误，请重新导出。')
    if (!groups.has(row.participant)) groups.set(row.participant, [])
    groups.get(row.participant)!.push(row)
  }
  const ids = [...groups.keys()].sort()
  if (ids.some((id) => id.startsWith('synthetic-')) && ids.some((id) => !id.startsWith('synthetic-')))
    throw new Error('请分开评估模拟和试用记录。')
  for (const group of groups.values()) {
    group.sort((a, b) => a.order - b.order)
    if (group.some((r, i) => i > 0 && group[i - 1].order === r.order))
      throw new Error('同一参与者的样本序号重复，请勿重复导入。')
  }
  const n = ids.length
  const mode: SplitMode = n === 0 ? 'empty' : n === 1 ? 'time' : 'participants'
  const train: TrialRow[] = []
  const validation: TrialRow[] = []
  const test: TrialRow[] = []
  if (n >= 3) {
    const reserve = Math.ceil(n / 5)
    ids.forEach((id, i) => {
      const fold = i < n - 2 * reserve ? train : i < n - reserve ? validation : test
      for (const row of groups.get(id)!) fold.push(row)
    })
  } else if (n) {
    const history = groups.get(ids[0])!
    const trainEnd = Math.floor(history.length * (n === 1 ? 0.6 : 0.75))
    const testStart = n === 1 ? Math.floor(history.length * 0.8) : history.length
    train.push(...history.slice(0, trainEnd))
    validation.push(...history.slice(trainEnd, testStart))
    test.push(...(n === 1 ? history.slice(testStart) : groups.get(ids[1])!))
  }
  return {
    mode,
    participants: n,
    train,
    validation,
    test,
    split: { train: train.length, validation: validation.length, test: test.length },
    users: { train: uniqueUsers(train), validation: uniqueUsers(validation), test: uniqueUsers(test) },
  }
}

function answered(rows: TrialRow[], reason: Reason) {
  const items = rows
    .filter((row) => row.yes.includes(reason) || row.no.includes(reason))
    .map((row) => ({
      x: row.features,
      y: +row.yes.includes(reason),
      hint: +row.hints.includes(reason),
    }))
  const yes = items.reduce((n, item) => n + item.y, 0)
  return { items, yes, no: items.length - yes }
}

type Scored = { y: number; score: number }

function measure(rows: Scored[], threshold: number): Metrics {
  let tp = 0,
    tn = 0,
    fp = 0,
    fn = 0
  for (const { y, score } of rows) {
    if (score >= threshold) {
      if (y) tp++
      else fp++
    } else if (y) fn++
    else tn++
  }
  return {
    tp,
    tn,
    fp,
    fn,
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    f1: ratio(2 * tp, 2 * tp + fp + fn),
  }
}

// Prefer the fixed threshold on a tie. Evaluate scores once for the whole grid.
function chooseCutoff(validation: Scored[]) {
  let best = CANDIDATE_CUTOFF
  let bestF1 = measure(validation, best).f1!
  for (const cutoff of grid) {
    const f1 = measure(validation, cutoff).f1!
    if (
      f1 > bestF1 ||
      (f1 === bestF1 && Math.abs(cutoff - CANDIDATE_CUTOFF) < Math.abs(best - CANDIDATE_CUTOFF))
    ) {
      bestF1 = f1
      best = cutoff
    }
  }
  return best
}

export function evaluateTrial(rows: TrialRow[]) {
  const { mode, participants, train, validation, test, split, users } = partition(rows)
  const labels = targets.map((reason) => {
    const tr = answered(train, reason)
    const dev = answered(validation, reason)
    const holdout = answered(test, reason)
    const eligible = tr.items.length >= MIN_LABELS && Math.min(tr.yes, tr.no) >= MIN_PER_CLASS
    const canTune = eligible && Math.min(dev.yes, dev.no) >= MIN_VALIDATION_CLASS
    const hasBoth = Math.min(holdout.yes, holdout.no) >= 1
    let threshold: number | null = null
    let fixed: Metrics | null = null
    let tuned: Metrics | null = null
    let optimized: Metrics | null = null
    let policy = '样本不足'
    let bands: ReturnType<typeof fitWorry>['bands'] = []
    let worryReady = false
    const rules = holdout.items.length
      ? measure(
          holdout.items.map(({ y, hint }) => ({ y, score: hint })),
          0.5,
        )
      : null
    if (eligible) {
      const score = fitLogistic(tr.items, tr.yes)
      const infer = ({ x, y }: { x: number[]; y: number }) => ({ y, score: score(x) })
      threshold = canTune ? chooseCutoff(dev.items.map(infer)) : CANDIDATE_CUTOFF
      // Choose v0.8 from development evidence only. Never read holdout labels
      // or the original hints in fitting, calibration or policy selection.
      let decide = (x: number[]) => score(x) >= threshold!
      policy = canTune ? '沿用 v0.7 的验证阈值' : '沿用固定阈值'
      if (reason === '担心再痛') {
        const model = fitWorry(tr.items, dev.items)
        worryReady = model.ready
        bands = model.bands
        decide = (x) => model.decide(x).suggest
        policy = !model.ready
          ? '独立验证不足，暂不提示'
          : bands.some((b) => b.accepted)
            ? '按活动变化分组验证'
            : '没有分组通过验证，暂不提示'
      } else if (canTune && (reason === '时间冲突' || reason === '兴趣变化')) {
        // Compare the direct schedule / intent signal with LR on validation,
        // using only the original frozen inputs, never a volunteer's answer.
        const index = reason === '时间冲突' ? 3 : 5
        const direct = measure(
          dev.items.map(({ x, y }) => ({ y, score: x[index] })),
          0.5,
        )
        const tunedDev = measure(dev.items.map(infer), threshold)
        if (direct.tp >= 2 && direct.f1! >= tunedDev.f1! && direct.fp <= tunedDev.fp) {
          decide = (x) => x[index] === 1
          policy = reason === '时间冲突' ? '验证后采用日程重叠线索' : '验证后采用事前意愿线索'
        }
      }
      if (holdout.items.length) {
        optimized = measure(
          holdout.items.map(({ x, y }) => ({ y, score: +decide(x) })),
          0.5,
        )
        const scored = holdout.items.map(infer)
        fixed = measure(scored, CANDIDATE_CUTOFF)
        tuned = measure(scored, threshold)
      }
    }
    const status = !eligible
      ? '训练需 12 条明确反馈，正负各至少 4 条'
      : !hasBoth
        ? '测试需正负各 1 条，暂不计入宏 F1'
        : !canTune
          ? '验证正负未各满 2 条，沿用 0.65'
          : '已用验证集选阈值'
    return {
      reason,
      positive: tr.yes + dev.yes + holdout.yes,
      negative: tr.no + dev.no + holdout.no,
      trainYes: tr.yes,
      trainNo: tr.no,
      validationYes: dev.yes,
      validationNo: dev.no,
      testYes: holdout.yes,
      testNo: holdout.no,
      status,
      threshold,
      rules,
      fixed,
      tuned,
      optimized,
      policy,
      bands,
      worryReady,
      canTune,
      comparable: eligible && hasBoth,
    }
  })
  const common = labels.filter((l) => l.comparable)
  const macro = (key: 'rules' | 'fixed' | 'tuned' | 'optimized') =>
    ratio(
      common.reduce((sum, l) => sum + l[key]!.f1!, 0),
      common.length,
    )
  return {
    mode,
    participants,
    split,
    users,
    labels,
    compared: common.length,
    optimizedMacro: macro('optimized'),
    macroF1: { rules: macro('rules'), fixed: macro('fixed'), tuned: macro('tuned') },
  }
}

export type TrialReport = ReturnType<typeof evaluateTrial>

// Exercise the same chronological evaluation without touching a user's data.
// The v0.6 fixture stores vectors but no suggested labels, so replay its rules.
export function syntheticTrial(seed = 20261230): TrialRow[] {
  const history = syntheticHistory('2026-12-30', seed)
  return history.map((item, order) => ({
    participant: 'synthetic-v07',
    order,
    features: item.snapshot!.features!,
    hints: predict(item, history.slice(Math.max(0, order - 28), order)).hints,
    yes: item.reasons.filter((reason) => reason !== '其他'),
    no: item.denied ?? [],
  }))
}
