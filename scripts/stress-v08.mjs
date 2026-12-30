// Seeds 1..64 are development checks. The second panel is reserved for final evaluation.
import assert from 'node:assert/strict'
import { evaluateTrial, syntheticTrial } from '../src/journey/trialModel.ts'

const target = '担心再痛'
const count = (rows, field) => rows.reduce((n, row) => n + row[field], 0)
const ratio = (a, b) => (b ? a / b : null)
const mean = (xs) =>
  ratio(
    xs.reduce((a, b) => a + b, 0),
    xs.length,
  )

function pool(labels, strategy) {
  const scores = labels.map((l) => l[strategy])
  const tp = count(scores, 'tp')
  const fp = count(scores, 'fp')
  const fn = count(scores, 'fn')
  const tn = count(scores, 'tn')
  return {
    tp,
    fp,
    fn,
    tn,
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    falsePositiveRate: ratio(fp, fp + tn),
    f1: ratio(2 * tp, 2 * tp + fp + fn),
  }
}

// Give both strategies exactly the same target positions. Keep rounds with only
// negatives in the pooled counts so their false positives cannot disappear.
export function summarize(reports) {
  const testRows = reports.reduce((n, report) => n + report.split.test, 0)
  const labels = reports[0].labels.map(({ reason }) => {
    const all = reports.map((r) => r.labels.find((l) => l.reason === reason))
    const answered = count(all, 'testYes') + count(all, 'testNo')
    const paired = all.filter((l) => l.tuned && l.optimized)
    for (const l of paired) {
      for (const m of [l.tuned, l.optimized]) {
        assert.equal(m.tp + m.fn, l.testYes)
        assert.equal(m.fp + m.tn, l.testNo)
      }
    }
    const evaluated = count(paired, 'testYes') + count(paired, 'testNo')
    const v07 = pool(paired, 'tuned')
    const v08 = pool(paired, 'optimized')
    return {
      reason,
      unanswered: testRows - answered,
      noPairedModel: answered - evaluated,
      evaluated,
      shareOfAnswered: ratio(evaluated, answered),
      v07,
      v08,
      delta: { fp: v08.fp - v07.fp, fn: v08.fn - v07.fn },
    }
  })
  const common = labels.filter(({ v07: m }) => m.tp + m.fn > 0 && m.fp + m.tn > 0)
  const runs = reports.filter((r) => r.macroF1.tuned != null && r.optimizedMacro != null)
  return {
    rounds: reports.length,
    splitPerRound: reports[0].split,
    usersPerRound: reports[0].users,
    testRows,
    pooledMacroF1: {
      compared: common.length,
      v07: mean(common.map((l) => l.v07.f1)),
      v08: mean(common.map((l) => l.v08.f1)),
    },
    meanRoundMacroF1: {
      rounds: runs.length,
      v07: mean(runs.map((r) => r.macroF1.tuned)),
      v08: mean(runs.map((r) => r.optimizedMacro)),
    },
    worry: labels.find((l) => l.reason === target),
    otherLabels: labels.filter((l) => l.reason !== target),
  }
}

// Two disjoint sets of 32 deterministic simulation seeds. The legacy demo
// (20261230) is excluded. No profile, database or exported sample is opened.
const panel = (offset) =>
  Array.from({ length: 64 }, (_, i) => Math.imul(i + 1 + offset, 0x9e3779b1) >>> 0)
export const seeds = panel(0)
export const finalSeeds = panel(64)

if (import.meta.main) {
  const development = process.argv.includes('--development')
  const selected = development ? seeds : finalSeeds
  const batches = selected.map((seed) =>
    syntheticTrial(seed).map((row) => ({ ...row, participant: 'synthetic-' + seed })),
  )
  // Catch accidentally ignoring the optional seed before presenting a repeated
  // single example as many simulation runs.
  const signatures = batches.map((b) => JSON.stringify(b.map((r) => [r.features, r.yes, r.no])))
  assert.equal(new Set(signatures).size, seeds.length)
  const time = batches.slice(0, 32).map((rows) => evaluateTrial(rows))
  const grouped = []
  for (let i = 32; i < batches.length; i += 8) {
    const report = evaluateTrial(batches.slice(i, i + 8).flat())
    assert.deepEqual(report.users, { train: 4, validation: 2, test: 2 })
    grouped.push(report)
  }
  const output = {
    scope: '同一合成生成器的压力测试。不同随机种子不能替代真实参与者，不能说明真实使用效果。',
    seeds: '前 32 个各自按时间留出。后 32 个分成四组，每组 8 个不同编号，按编号分组留出。',
    phase: development ? '开发回归' : '独立模拟复核',
    seedValues: selected,
    comparison: 'v07 为逐项调阈值，v08 为新策略。delta 为新版减旧版，fp 是误报，fn 是漏报。',
    aggregation: '按原因汇总两版都有模型的明确回答，再宏平均有正负对照的原因。另列各轮宏 F1 的平均值。',
    time: summarize(time),
    grouped: summarize(grouped),
  }
  console.log(JSON.stringify(output, null, 2))
}
