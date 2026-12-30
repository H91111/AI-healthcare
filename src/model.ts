import { Matrix, solve } from 'ml-matrix'
import { activities, recommend, type Activity, type CheckIn, type Day, type Feedback } from './engine.ts'

export type Mode = 'demo' | 'personal'
type Origin = { source: '演示' | '手动' | '导入'; recorded: string }
export type Entry = Day &
  Origin & { origins?: Partial<Record<'rhr' | 'sleep' | 'steps' | 'hrv' | 'resp', Origin>> }

// Store exceptions only. An unchanged value keeps its original timestamp and source
// even if the other readings for that day are imported or edited repeatedly.
export function keepOrigins(next: Entry, previous?: Entry): Entry {
  if (!previous) return next
  const origins: Entry['origins'] = {}
  for (const key of ['rhr', 'sleep', 'steps', 'hrv', 'resp'] as const) {
    if (next[key] == null || next[key] !== previous[key]) continue
    const { source, recorded } = previous.origins?.[key] ?? previous
    if (next.source !== source || next.recorded !== recorded) origins[key] = { source, recorded }
  }
  return Object.keys(origins).length ? { ...next, origins } : next
}
export type HealthInfo = {
  birthDate?: string
  sex?: '男' | '女' | '其他'
  height?: number
  weight?: number
  measuredOn?: string
  bloodType?: 'A' | 'B' | 'AB' | 'O' | '未知'
  conditions?: string
  allergies?: string
  medications?: string
  contactName?: string
  contactPhone?: string
  stepGoal?: number
  sleepGoal?: number
  interests?: string[]
}
export type MoodEntry = CheckIn & { day: string; time: string; note: string; demo?: boolean }
export type Response = Feedback & { time: string; context?: CheckIn }
export type Profile = {
  journey?: import('./journey/types.ts').Journey
  followUps?: import('./followup.ts').FollowUp[]
  health?: HealthInfo
  name: string
  days: Entry[]
  moods: MoodEntry[]
  feedback: Response[]
  events: { time: string; title: string }[]
  auto: boolean
  personalize: boolean
}
export const dateKey = (offset = 0, base = new Date()) => {
  const d = new Date(base)
  d.setDate(d.getDate() + offset)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export const stamp = (time: string) =>
  new Date(time).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
export const now = () => new Date().toISOString()
export function blank(mode: Mode): Profile {
  const demo = mode === 'demo'
  const rhr = [69, 71, 70, 73, 70, 72, 70, 70, 64, 67, 66, 70, 68, 71, 68]
  const minutes = [420, 446, 430, 448, 428, 431, 414, 428, 344, 389, 436, 361, 428, 398, 452]
  const steps = [
    5500, 5121, 5392, 4598, 5012, 6308, 5004, 5240, 2810, 3991, 3826, 4887, 4648, 5773, 6284,
  ]
  const days: Entry[] = demo
    ? rhr.map((v, i) => ({
        date: dateKey(i - 14),
        rhr: v,
        sleep: minutes[i] / 60,
        hrv: [54, 50, 49, 56, 52, 53, 48, 53, 38, 49, 51, 43, 54, 53, 52][i],
        resp: [15, 15.8, 14.8, 15.6, 15.3, 15.2, 14.9, 15.2, 16.6, 15.3, 14.9, 15.9, 14.8, 15.1, 15.1][
          i
        ],
        steps: steps[i],
        source: '演示',
        recorded: now(),
      }))
    : []
  return {
    name: demo ? '小林' : '朋友',
    days,
    moods: demo ? [{ mood: 4, energy: 3, day: dateKey(), time: now(), note: '', demo: true }] : [],
    feedback: [],
    events: [],
    auto: true,
    personalize: true,
  }
}
export const scale = {
  mood: ['很低落', '有点闷', '一般', '不错', '很开心'],
  energy: ['很累', '偏低', '一般', '充足', '很充沛'],
}
export function sleepText(hours: number) {
  // A lower statistical fence can fall below zero even when all readings are valid.
  const minutes = Math.round(hours * 60)
  const min = Math.abs(minutes)
  return (minutes < 0 ? '−' : '') + Math.floor(min / 60) + ' 小时 ' + (min % 60) + ' 分'
}
export function format(v: number | null | undefined, k: Exclude<keyof Day, 'date'>) {
  if (v == null) return '未记录'
  return k === 'sleep'
    ? sleepText(v)
    : v.toLocaleString('zh-CN') + (k === 'hrv' ? ' 毫秒' : k === 'steps' ? ' 步' : ' 次/分')
}

// A small contextual ridge model. Only ratings paired with an actual check-in
// train the model. Re-fit locally so deleting a rating removes its contribution.
function features(a: Activity, c: CheckIn) {
  const same = activities.map((item) => Number(a.id === item.id))
  return [
    ...same,
    ...same.map((v) => (v * (c.energy - 3)) / 2),
    ...same.map((v) => (v * (c.mood - 3)) / 2),
  ]
}
export function ranked(
  c: CheckIn | undefined,
  history: Response[],
  minutes = Infinity,
  interests: string[] = [],
) {
  const options = recommend(c, history, minutes)
  for (const a of options) {
    if (interests.includes(a.category)) {
      a.score += 2.5
      if (!a.reason.startsWith('你之前')) a.reason = '符合你在健康档案中选择的' + a.category + '兴趣'
    }
  }
  options.sort((a, b) => b.score - a.score)
  const rows = history
    .filter((h) => h.context && activities.some((a) => a.id === h.activityId))
    .slice(-60)
  if (!c || rows.length < 3) return { options, learned: false }
  const x = new Matrix(
    rows.map((h) =>
      features(
        activities.find((a) => a.id === h.activityId)!,
        h.context!,
      ),
    ),
  )
  const y = Matrix.columnVector(rows.map((h) => h.rating))
  const xt = x.transpose()
  const coef = solve(xt.mmul(x).add(Matrix.eye(x.columns).mul(2)), xt.mmul(y))
  for (const a of options) {
    const predicted = Matrix.rowVector(features(a, c)).mmul(coef).get(0, 0)
    a.score += predicted * 3
    if (predicted > 0.22) a.reason = '根据你在相似状态下的反馈推荐'
  }
  options.sort((a, b) => b.score - a.score)
  return { options, learned: true }
}
export type Suggestion = ReturnType<typeof ranked>['options'][number]
