import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import {
  personalModel,
  syntheticHistory,
  MODEL_VERSION,
  CANDIDATE_CUTOFF,
} from '../src/journey/personalModel.ts'

const fixture = syntheticHistory('2026-12-30')
const target = fixture.at(-1)
const prior = fixture.slice(0, -1)
const score = (item = target, rows = prior, at = target.snapshot.at) => personalModel(item, rows, at)
const key = '时间冲突'

test('模拟历史可复现，独立于个人档案，不把未知或未举行的活动当作计划改变', () => {
  assert.deepEqual(fixture, syntheticHistory('2026-12-30'))
  assert.ok(
    fixture.every(
      (e) =>
        e.demo &&
        e.snapshot.version === MODEL_VERSION &&
        e.snapshot.first &&
        e.snapshot.features.length === 20,
    ),
  )
  assert.deepEqual(score({ ...target, demo: undefined }).labels, {})
  assert.deepEqual(score(target, []).labels, {})
  for (const outcome of ['照常', '待参加', '未反馈', '未举行'])
    assert.deepEqual(score({ ...target, outcome }).labels, {})
})

test('同一事件的感受、实际时长、文字、勾选、否认和追问答案不会改变事前模型', () => {
  const altered = {
    ...target,
    feeling: '无不适',
    pain: undefined,
    actual: 0,
    again: '暂停提醒',
    joy: 1,
    note: '只是因为有课',
    reasons: [],
    denied: [key],
    answers: { free: '能', onset: '之后才有' },
    unsure: true,
    snapshot: { ...target.snapshot, hints: [key], features: target.snapshot.features.map(() => 0) },
  }
  assert.deepEqual(score(altered, [altered, ...fixture]), score())
  const result = score()
  assert.equal(Object.keys(result.labels).length, 6)
  assert.ok(Object.values(result.labels).every((l) => l.score > 0 && l.score < 1))
  assert.equal(result.labels[key].positive, prior.filter((x) => x.reasons.includes(key)).length)
  assert.equal(result.labels[key].negative, prior.filter((x) => x.denied.includes(key)).length)
  assert.ok(result.labels[key].score > score({ ...target, conflict: false }).labels[key].score)
  assert.deepEqual(result.features, target.snapshot.features)
})

test('逐标签处理明确否认，其他标签和空白不计为负例；正负任一不足时回退', () => {
  const rows = prior
    .slice(0, 12)
    .map((row, i) => ({ ...row, reasons: i < 4 ? [key] : ['其他'], denied: i >= 4 ? [key] : [] }))
  const { labels } = score(target, rows)
  assert.deepEqual(Object.keys(labels), [key])
  assert.equal(labels[key].positive, 4)
  assert.equal(labels[key].negative, 8)
  const withOther = rows.map((r) => ({ ...r, reasons: [...r.reasons, '当时不适'] }))
  assert.deepEqual(score(target, withOther).labels, labels)
  for (const subset of [
    rows.slice(0, -1),
    rows.map((r) => ({ ...r, denied: [] })),
    rows.map((r, i) => (i === 3 ? { ...r, reasons: [], denied: [key] } : r)),
    rows.map((r, i) => (i === 3 ? { ...r, denied: [key] } : r)),
  ])
    assert.deepEqual(score(target, subset).labels, {})
})

test('校验首次冻结向量，拒绝重算快照、旧版、截断、NaN、更新晚于截止时刻和重复行', () => {
  const train = prior
    .slice(0, 12)
    .map((r, i) => ({ ...r, reasons: i < 6 ? [key] : [], denied: i < 6 ? [] : [key] }))
  const row = train.at(-1)
  const s = row.snapshot
  const rest = train.slice(0, -1)
  const start = new Date(target.day + 'T' + target.start).toISOString()
  for (const patched of [
    { snapshot: undefined },
    { snapshot: { ...s, version: 'rules-v1' } },
    { snapshot: { ...s, first: false } },
    { snapshot: { ...s, features: [1, 2] } },
    { snapshot: { ...s, features: s.features.map(() => NaN) } },
    { snapshot: { ...s, at: target.snapshot.at } },
    { updatedAt: start },
    { createdAt: start },
    { day: target.day, start: target.start },
    { demo: undefined },
    { id: rest[0].id },
  ])
    assert.deepEqual(score(target, [...rest, { ...row, ...patched }]).labels, {})
  assert.deepEqual(score(target, train, s.at).labels, {})
  assert.deepEqual(score(target, [...train].reverse()), score(target, train))
  // Once observations are frozen the training vector is not reconstructed
  // from a later, editable schedule or note.
  const updated = train.map((r) => ({ ...r, note: '新文字', conflict: !r.conflict, intent: '不确定' }))
  assert.deepEqual(score(target, updated), score(target, train))
})

test('多标签能同时命中不同因素；删除记录后不复用缓存参数', () => {
  const rows = prior.map((r) => ({
    ...r,
    reasons: r.conflict ? [key, '兴趣变化'] : [],
    denied: r.conflict ? [] : [key, '兴趣变化'],
  }))
  const result = score(target, rows)
  assert.deepEqual(result.labels[key], result.labels['兴趣变化'])
  assert.ok(result.labels[key].score >= CANDIDATE_CUTOFF)
  assert.ok(score({ ...target, conflict: false }, rows).labels[key].score < CANDIDATE_CUTOFF)
  assert.deepEqual(score(target, rows.slice(0, 2)).labels, {})
})

test('时间留出脚本固定训练区间，仅在已回答标签上计算指标，逐项核对分母', () => {
  const text = execFileSync(process.execPath, ['scripts/eval-v06.mjs'], { encoding: 'utf8' })
  const report = JSON.parse(text)
  assert.equal(report.split.train, 72)
  assert.equal(report.split.test, 24)
  assert.ok(report.split.trainThrough < report.split.testFrom)
  assert.match(report.scope, /合成/)
  for (const row of report.metrics) {
    assert.ok(row.union.tp >= row.rulesV05.tp && row.union.tp >= row.personal.tp)
    assert.ok(row.union.fp >= row.rulesV05.fp && row.union.fp >= row.personal.fp)
    for (const model of [row.personal, row.rulesV05, row.union]) {
      assert.equal(model.evaluated + model.noModel + model.missing, report.split.test)
      assert.equal(model.tp + model.tn + model.fp + model.fn, model.evaluated)
    }
  }
})
