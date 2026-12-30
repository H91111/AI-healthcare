// Reproducible software exercise. Reads neither a profile nor a trial export.
import { evaluateTrial, syntheticTrial } from '../src/journey/trialModel.ts'
import { CANDIDATE_CUTOFF } from '../src/journey/personalModel.ts'

console.log(
  JSON.stringify(
    {
      scope: '仅验证评测代码。单个模拟参与者，不能说明真实用户的识别效果或医学因果。',
      seed: 20261230,
      baseline: '模拟档案按 v0.5 规则重放，真实试用在界面中用已冻结的原有提示。',
      fixedThreshold: CANDIDATE_CUTOFF,
      ...evaluateTrial(syntheticTrial()),
    },
    null,
    2,
  ),
)
