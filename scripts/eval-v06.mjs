// Reproducible engineering check only. This script never opens the user DB.
import { personalModel, syntheticHistory, CANDIDATE_CUTOFF } from '../src/journey/personalModel.ts'
import { reasons } from '../src/journey/types.ts'
import { predict } from '../src/journey/logic.ts'
import { freeze } from '../src/journey/attribution.ts'

const rows = syntheticHistory('2026-12-30')
const train = rows.slice(0, 72)
const test = rows.slice(72)
const labels = reasons.filter((r) => r !== '其他')
const scores = test.map((row) => {
  const { labels: models } = personalModel(row, train, row.snapshot.at)
  const rules = predict(row, train).hints
  const deployed = freeze(row, train, row.snapshot.at).hints
  return { row, models, rules, deployed }
})

function measure(reason, choose) {
  let tp = 0,
    fp = 0,
    fn = 0,
    tn = 0,
    missing = 0,
    noModel = 0
  for (const { row, models, rules, deployed } of scores) {
    const yes = row.reasons.includes(reason)
    const no = row.denied.includes(reason)
    if (yes === no) {
      missing++
      continue
    }
    if (!models[reason]) {
      noModel++
      continue
    }
    const guess = choose(models[reason], rules, deployed)
    if (guess) {
      if (yes) tp++
      else fp++
    } else {
      if (yes) fn++
      else tn++
    }
  }
  const ratio = (a, b) => (b ? +(a / b).toFixed(3) : null)
  return {
    evaluated: tp + tn + fp + fn,
    missing,
    noModel,
    tp,
    fp,
    tn,
    fn,
    precision: ratio(tp, tp + fp),
    recall: ratio(tp, tp + fn),
    f1: ratio(2 * tp, 2 * tp + fp + fn),
  }
}
const metrics = labels.map((reason) => ({
  reason,
  personal: measure(reason, (m) => m.score >= CANDIDATE_CUTOFF),
  rulesV05: measure(reason, (_, rules) => rules.includes(reason)),
  union: measure(reason, (_, __, deployed) => deployed.includes(reason)),
}))
const meanF1 = (kind) => {
  const values = metrics
    .map((m) => m[kind])
    .filter((m) => m.f1 !== null)
    .map(({ tp, fp, fn }) => (2 * tp) / (2 * tp + fp + fn))
  return values.length ? +(values.reduce((a, b) => a + b, 0) / values.length).toFixed(3) : null
}
console.log(
  JSON.stringify(
    {
      scope: '单个合成档案，仅验证代码路径。不可解释为真实准确率、医学因果或用户效果。',
      split: {
        train: train.length,
        test: test.length,
        trainThrough: train.at(-1).day,
        testFrom: test[0].day,
      },
      threshold: CANDIDATE_CUTOFF,
      modelCoverage: scores.filter((e) => Object.keys(e.models).length > 0).length,
      macroF1: { personal: meanF1('personal'), rulesV05: meanF1('rulesV05'), union: meanF1('union') },
      metrics,
    },
    null,
    2,
  ),
)
