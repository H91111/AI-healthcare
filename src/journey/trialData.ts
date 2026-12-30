import { reasons, type Journey, type Episode, type Reason } from './types.ts'
import type { TrialRow } from './trialModel.ts'

const protocol = 'zhitong-independent-v1'
const targets = reasons.slice(0, 6)
export type TrialFile = {
  format: typeof protocol
  participant: string
  samples: Omit<TrialRow, 'participant'>[]
}

export function withdraw(data: Journey): Journey {
  const { study: _study, ...rest } = data
  return {
    ...rest,
    episodes: rest.episodes.map(({ trial: _trial, ...entry }) => entry),
  }
}

// The on-screen independent comparison and exported trial must use the same records.
export function independentTrial(e: Episode, study: Journey['study']) {
  const { snapshot: s, trial: t } = e
  return (
    !!study &&
    t?.studyId === study.id &&
    !(
      !t ||
      t.invalid ||
      e.skipLearning ||
      e.demo ||
      e.pain?.source === '模拟手表' ||
      !['缩短', '换方式', '没去'].includes(e.outcome) ||
      !s?.first ||
      s.version !== 'personal-v1' ||
      !s.features ||
      !(
        Date.parse(study.startedAt) <= Date.parse(e.createdAt) &&
        Date.parse(e.createdAt) <= Date.parse(s.at) &&
        Date.parse(s.at) <= Date.parse(t.at) &&
        Date.parse(t.at) <= Date.parse(e.updatedAt)
      ) ||
      targets.some(
        (r) =>
          t.yes.includes(r) !== e.reasons.includes(r) ||
          t.no.includes(r) !== (e.denied ?? []).includes(r),
      )
    )
  )
}

// Do not export journal IDs, timestamps, account details, symptom descriptions or text.
export function collectTrial(data: Journey) {
  const study = data.study
  const file: TrialFile = { format: protocol, participant: study?.id ?? '', samples: [] }
  let skipped = 0,
    excluded = 0
  if (study) {
    const entries = data.episodes
      .filter((e) => e.trial?.studyId === study.id)
      .sort(
        (a, b) => Date.parse(a.snapshot?.at ?? a.createdAt) - Date.parse(b.snapshot?.at ?? b.createdAt),
      )
    for (const e of entries) {
      const { snapshot: s, trial: t } = e
      if (!independentTrial(e, study) || !t || !s?.features) {
        excluded++
        continue
      }
      if (!t.yes.length && !t.no.length) {
        skipped++
        continue
      }
      file.samples.push({
        order: file.samples.length,
        features: s.features.slice(),
        hints: targets.filter((r) => s.hints.includes(r)),
        yes: targets.filter((r) => t.yes.includes(r)),
        no: targets.filter((r) => t.no.includes(r)),
      })
    }
  }
  return { file, skipped, excluded }
}

function check(ok: unknown): asserts ok {
  if (!ok) throw Error('文件格式或样本有误。请使用「试用验证」单独导出的 JSON，不能使用个人完整备份。')
}
function fields(v: unknown, names: string[]): asserts v is Record<string, unknown> {
  check(v && typeof v === 'object' && !Array.isArray(v))
  check(
    Object.keys(v as object).length === names.length &&
      names.every((n) => Object.hasOwn(v as object, n)),
  )
}
function labels(v: unknown): asserts v is Reason[] {
  check(
    Array.isArray(v) &&
      v.length <= 6 &&
      v.every((r) => targets.includes(r)) &&
      new Set(v).size === v.length,
  )
}
export function readTrial(text: string): TrialFile {
  let file: unknown
  try {
    file = JSON.parse(text)
  } catch {
    throw Error('无法读取试用文件，请选择有效的 JSON。')
  }
  fields(file, ['format', 'participant', 'samples'])
  check(
    file.format === protocol &&
      typeof file.participant === 'string' &&
      /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(file.participant),
  )
  check(Array.isArray(file.samples) && file.samples.length > 0 && file.samples.length <= 1000)
  for (const [i, row] of file.samples.entries()) {
    fields(row, ['order', 'features', 'hints', 'yes', 'no'])
    labels(row.yes)
    labels(row.no)
    labels(row.hints)
    const no = row.no
    check(row.order === i && row.yes.length + no.length && !row.yes.some((r) => no.includes(r)))
    const x = row.features
    check(
      Array.isArray(x) &&
        x.length === 20 &&
        x.every(
          (f, j) =>
            Number.isFinite(f) &&
            ([8, 9].includes(j)
              ? Math.abs(f) <= 1
              : [6, 11, 17].includes(j)
                ? f >= 0 && f <= 1
                : f === 0 || f === 1),
        ),
    )
    check(
      x[0] + x[1] + x[2] === 1 &&
        x[4] + x[5] <= 1 &&
        x[6] > 0 &&
        Math.abs(x[8] ** 2 + x[9] ** 2 - 1) < 1e-6,
    )
  }
  return file as TrialFile
}

export function combineTrials(files: TrialFile[]): TrialRow[] {
  if (new Set(files.map((f) => f.participant)).size !== files.length)
    throw Error('有重复的试用编号。请清空后只导入每人最新的一份文件。')
  if (files.length > 50 || files.reduce((n, f) => n + f.samples.length, 0) > 4000)
    throw Error('一次最多分析 50 份文件、4,000 条样本。')
  return files.flatMap((f) => f.samples.map((s) => ({ ...s, participant: f.participant })))
}
