import { outcomes, reasons, type Episode, type Journey, type Outcome, type Reason } from './types.ts'

function changed(outcome: Outcome) {
  return outcome === '缩短' || outcome === '换方式' || outcome === '没去'
}

// The caller supplies one person's records for the desired window. Missing
// feedback means the event was held but the participation outcome is unknown.
export function summarize(episodes: Episode[]) {
  const results = Object.fromEntries(outcomes.map((v) => [v, 0])) as Record<Outcome, number>
  const counts = Object.fromEntries(reasons.map((v) => [v, 0])) as Record<Reason, number>
  let related = 0
  for (const row of episodes) {
    results[row.outcome]++
    if (!changed(row.outcome)) continue
    // Count overlapping explanations separately but count each episode once.
    for (const reason of new Set(row.reasons)) counts[reason]++
    if (row.reasons.includes('当时不适') || row.reasons.includes('担心再痛')) related++
  }
  const n = results['缩短'] + results['换方式'] + results['没去']
  const known = results['照常'] + n
  return {
    total: episodes.length,
    held: known + results['未反馈'],
    known,
    changed: n,
    related,
    counts,
    results,
  }
}

const starts = (row: Episode) => Date.parse(row.day + 'T' + row.start)

// A retrospective edit cannot substitute for what was known then. Without
// earlier revisions, conservatively discard rows edited after the cutoff.
function history(item: Episode, episodes: Episode[]) {
  const start = starts(item)
  const cutoff = item.snapshot ? Math.min(start, Date.parse(item.snapshot.at)) : start
  return episodes.filter(
    (row) =>
      row.id !== item.id &&
      !!row.demo === !!item.demo &&
      row.activity.trim() === item.activity.trim() &&
      starts(row) < cutoff &&
      (!row.pain || Date.parse(row.day + 'T' + row.pain.at) < cutoff) &&
      Date.parse(row.createdAt) <= cutoff &&
      Date.parse(row.updatedAt) <= cutoff,
  )
}

function period(time: string) {
  const hour = Number(time.slice(0, 2))
  return hour < 6 ? 0 : hour < 12 ? 1 : hour < 17 ? 2 : hour < 20 ? 3 : 4
}
function weekend(day: string) {
  const d = new Date(day + 'T12:00').getDay()
  return d === 0 || d === 6
}

// Equal-weight personal neighbours on pre-activity context. Actual minutes
// and subjective ratings are outcomes, never inputs to the distance.
export function matches(item: Episode, episodes: Episode[]) {
  return history(item, episodes)
    .filter(
      (row) =>
        (row.outcome === '照常' || row.outcome === '缩短') &&
        row.feeling === '无不适' &&
        !row.pain &&
        !row.reasons.includes('当时不适'),
    )
    .map((episode) => {
      const differences = [
        Number(period(episode.start) !== period(item.start)),
        Number(weekend(episode.day) !== weekend(item.day)),
      ]
      if (episode.minutes > 0 && item.minutes > 0) {
        differences.push(
          Math.abs(episode.minutes - item.minutes) / Math.max(episode.minutes, item.minutes),
        )
      }
      const distance = differences.reduce((a, b) => a + b, 0) / differences.length
      return { episode, distance }
    })
    .sort((a, b) => a.distance - b.distance || starts(b.episode) - starts(a.episode))
    .slice(0, 3)
}

// This is a prompt selector, not a diagnosis. No current symptom report,
// free text, outcome label, confirmed reason or rating enters the hypotheses.
export function predict(item: Episode, episodes: Episode[]) {
  const hints: Reason[] = []
  const evidence: string[] = []
  const priorPain = history(item, episodes)
    .filter((row) => row.pain)
    .sort((a, b) => starts(b) - starts(a))[0]
  if (item.conflict) {
    hints.push('时间冲突')
    evidence.push('这次安排与其他日程重叠')
  }
  if (priorPain) {
    // Prior pain is background information, not evidence of a decision driven by fear.
    evidence.push(priorPain.day + ' 的同类活动有不适记录，不能据此认定这次也疼或有顾虑')
  }
  if (item.intent === '不想参加') {
    hints.push('兴趣变化')
    evidence.push('这次参与意愿较低，长期偏好仍待本人说明')
  }
  let question = '这次有哪些事影响了你的安排？'
  if (!hints.length && priorPain) question = '这次决定时身体感觉如何？有没有顾虑或其他影响？'
  if (hints.length === 1) {
    if (item.conflict) question = '如果有合适的时间，你还想参加吗？有没有其他影响？'
    else question = '如果时间、身体和场地都合适，你还想参加吗？'
  }
  if (Date.parse(item.createdAt) > starts(item)) evidence.push('计划为事后补录')
  return {
    hints,
    question,
    explanation: evidence.length
      ? evidence.join('。') + '。'
      : '目前没有足够的事前线索，原因由你确认。',
  }
}

import { readNote } from './language.ts'

export function interpret(text: string): Reason[] {
  const parsed = readNote(text)
  return reasons.filter((r) => !!parsed.support[r])
}

export function sampleJourney(today: string): Journey {
  // Anchor A7 to the most recent *completed* Saturday, even on Saturday
  // mornings. Use calendar days so local clocks remain 17:00 across DST.
  const origin = new Date(today + 'T00:00:00Z')
  origin.setUTCDate(origin.getUTCDate() - origin.getUTCDay() - 13)
  const episodes: Episode[] = []
  function add(offset: number, end: string, values: Partial<Episode>) {
    const day = new Date(origin.getTime() + offset * 86400000).toISOString().slice(0, 10)
    const time = (clock: string) => new Date(day + 'T' + clock).toISOString()
    const row: Episode = {
      id: 'A' + (episodes.length + 1),
      activity: '篮球',
      day,
      start: '17:00',
      minutes: 50,
      intent: '想参加',
      conflict: false,
      outcome: '未反馈',
      feeling: '未知',
      note: '',
      reasons: [],
      demo: true,
      createdAt: time('10:00'),
      updatedAt: time(end),
      ...values,
    }
    if (changed(row.outcome)) {
      const { hints } = predict(row, episodes)
      row.snapshot = {
        at: time(row.outcome === '缩短' ? '17:20' : '17:05'),
        hints,
        version: 'rules-v1',
      }
    }
    episodes.push(row)
  }
  add(0, '17:51', {
    outcome: '照常',
    actual: 50,
    feeling: '无不适',
    joy: 5,
    again: '还想参加',
    note: '打满了 50 分钟，这场没疼。',
  })
  add(2, '15:40', { outcome: '未举行', note: '场馆临时关闭，球局取消。' })
  add(4, '17:07', {
    outcome: '没去',
    conflict: true,
    reasons: ['时间冲突'],
    note: '临时补课，身体没影响。',
  })
  add(5, '17:22', {
    outcome: '缩短',
    actual: 20,
    feeling: '不适',
    reasons: ['当时不适'],
    again: '还想参加',
    pain: { site: '右膝', at: '17:17', detail: '打球时感到不适，17:20 离场。', source: '模拟手表' },
    note: '膝盖不舒服，提前下场了。',
  })
  add(7, '17:58', {
    outcome: '换方式',
    feeling: '无不适',
    reasons: ['担心再痛'],
    again: '还想参加',
    joy: 4,
    note: '这次没疼，怕又疼，但还是想跟大家一起，改在场边拍照。',
  })
  add(9, '17:07', {
    outcome: '没去',
    conflict: true,
    feeling: '不适',
    reasons: ['当时不适', '时间冲突'],
    pain: { site: '右膝', at: '16:55', detail: '事后补记，决定不去前已经感到不适。', source: '手动' },
    note: '赶实验，也确实膝盖不舒服，两个都影响了。',
  })
  add(12, '18:00', { outcome: '未反馈' })
  return {
    interests: [
      { name: '篮球', goal: '和队友一起打球', wish: '还想参加' },
      { name: '摄影', goal: '抓拍队友的精彩瞬间', wish: '还想参加' },
    ],
    episodes,
  }
}
