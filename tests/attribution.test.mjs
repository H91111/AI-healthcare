import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleJourney } from '../src/journey/logic.ts'
import {
  freeze,
  review,
  answerChange,
  blocked,
  comparison,
  comparePeriod,
  reportAgreement,
} from '../src/journey/attribution.ts'
import { syntheticHistory } from '../src/journey/personalModel.ts'

const sample = sampleJourney('2026-12-27').episodes
const a = sample[5]
const at = a.snapshot.at
const base = {
  ...a,
  answers: undefined,
  note: '',
  feeling: '未知',
  pain: undefined,
  snapshot: undefined,
  reasons: [],
}
test('确认前版本不读取本次自评、原因、文本、主因和实际时长，保留历史依据', () => {
  const past = sample.slice(0, 5)
  const shot = freeze(base, past, at)
  assert.deepEqual(shot.hints, ['担心再痛', '时间冲突'])
  assert.equal(shot.features.length, 20)
  assert.ok(shot.first)
  assert.deepEqual(
    freeze(
      {
        ...base,
        actual: 88,
        feeling: '不适',
        note: '时间不够',
        answers: { free: '不能' },
        reasons: ['当时不适'],
        primary: '当时不适',
        denied: ['担心再痛'],
      },
      past,
      at,
    ),
    shot,
  )
  const old = { ...base, snapshot: shot }
  assert.deepEqual(freeze({ ...old, again: '想换兴趣' }, [old], at), shot)
  assert.equal(freeze({ ...old, minutes: 60 }, [old], at).first, false)
  assert.equal(freeze({ ...old, outcome: '未举行' }, past, at), undefined)
  assert.deepEqual(
    freeze(
      base,
      past.map((e) => ({ ...e, updatedAt: at })),
      at,
    ).hints,
    ['时间冲突'],
  )
})
test('身体感觉与决策顺序分开，反向线索阻止误归因，模棱两可可跳过', () => {
  const e = { ...a, primary: '当时不适', answers: { free: '不能' } }
  const next = { ...e, ...answerChange(e, 'onset', '之后才有') }
  assert.equal(next.feeling, '不适')
  assert.equal(next.primary, undefined)
  assert.equal(blocked(next, '当时不适'), true)
  assert.deepEqual(next.reasons, ['时间冲突'])
  assert.deepEqual(review({ ...next, unsure: true, reasons: [] }).ask, [])
  assert.equal(review(next).factors.find((f) => f.reason === '当时不适').state, '有分歧')
  assert.equal(blocked({ ...next, answers: { worry: '没有' } }, '担心再痛'), true)
})
test('动态追问不超过两个，不把文字线索自动当成本人确认', () => {
  const x = { ...base, note: '这次不疼，只怕再疼', conflict: false }
  assert.ok(review(x).ask.includes('worry'))
  assert.ok(review({ ...x, note: '早上考试，膝盖也疼，非常担心再痛' }).ask.length <= 2)
  assert.equal(comparison([x]).confirmed.length, 0)
  const result = comparison([...sample, { ...x, unsure: true }])
  assert.equal(result.uncertain, 1)
  assert.equal(result.mixed, 1)
  assert.equal(result.confirmed.length, 4)
})
test('缺失反馈可改变结论时不报告参与比例下降，排除未举行、未来场次', () => {
  const build = (n, outcome) => ({ ...base, day: '2026-12-' + n, id: String(n), outcome })
  const list = [
    build(15, '照常'),
    build(16, '照常'),
    build(17, '没去'),
    build(22, '没去'),
    build(23, '没去'),
    build(24, '照常'),
    build(25, '未举行'),
    build(31, '没去'),
  ]
  const v = comparePeriod(list, '2026-12-27', 7)
  assert.equal(v.rateDrop, true)
  assert.equal(v.current.held, 3)
  assert.equal(
    comparePeriod(
      [...list, build(26, '未反馈'), build(27, '未反馈'), build(21, '未反馈')],
      '2026-12-27',
      7,
    ).rateDrop,
    false,
  )
})
test('只核对明确反馈，未明示的候选不视为误报', () => {
  const row = {
    ...a,
    denied: ['担心再痛'],
    snapshot: { first: true, version: 'personal-v1', hints: ['担心再痛', '时间冲突', '兴趣变化'] },
  }
  const v = reportAgreement([row, { ...row, snapshot: { ...row.snapshot, first: false } }, ...sample])
  assert.deepEqual(v, { n: 1, hit: 1, miss: 1, falseAlarm: 1, negative: 0, unknown: 1 })
})
test('样本充足时个体模型不能删除可核实的日程冲突', () => {
  const rows = syntheticHistory('2026-12-30')
  const last = rows.pop()
  const shot = freeze({ ...last, conflict: true }, rows, last.snapshot.at)
  assert.ok(shot.hints.includes('时间冲突'))
  assert.ok(shot.learned.length >= 1)
  assert.ok(shot.evidence.length <= 6)
})
