import { dateKey } from '../model.ts'
import { summarize } from './logic.ts'
import type { Episode, Interest } from './types.ts'

// Only explicitly confirmed causes are allowed to select a follow-up.
// A change in preferences must never be inferred from missed participation.
export function nextChoices(row: Episode, interest?: Interest) {
  const has = (r: Episode['reasons'][number]) => row.reasons.includes(r)
  const wishes = [interest?.wish, row.again]
  const pause = wishes.includes('暂停提醒')
  const wantsChange = has('兴趣变化') || wishes.includes('想换兴趣')
  const symptoms = has('当时不适') || has('担心再痛') || row.feeling === '不适'
  const options: ('visit' | 'interest' | 'schedule' | 'connection')[] = []
  if (symptoms) options.push('visit')
  if (!pause) {
    if (wantsChange) options.push('interest')
    if (has('时间冲突') && !wantsChange && !symptoms) options.push('schedule')
    if (symptoms && !wantsChange && wishes.includes('还想参加') && row.activity === '篮球')
      options.push('connection')
    if (!options.length) options.push('interest')
  }
  return options
}

export function compareWindows(list: Episode[], today: string) {
  const base = new Date(today + 'T12:00')
  const cutoff = dateKey(-6, base)
  const first = dateKey(-34, base)
  const recent = summarize(list.filter((e) => e.day >= cutoff && e.day <= today))
  const previous = summarize(list.filter((e) => e.day >= first && e.day < cutoff))
  const enough = recent.known >= 3 && previous.known >= 3
  const lower = enough && recent.results.照常 / recent.known < previous.results.照常 / previous.known
  return { recent, previous, enough, lower }
}
