export const outcomes = ['待参加', '照常', '缩短', '换方式', '没去', '未举行', '未反馈'] as const
export const reasons = [
  '当时不适',
  '担心再痛',
  '时间冲突',
  '兴趣变化',
  '场地或同伴',
  '情绪或精力',
  '其他',
] as const
export const wishes = ['还想参加', '想换兴趣', '不确定', '暂停提醒'] as const
export type Outcome = (typeof outcomes)[number]
export type Reason = (typeof reasons)[number]
export type Wish = (typeof wishes)[number]
export type Interest = { name: string; goal: string; wish: Wish }
export type Episode = {
  id: string
  activity: string
  day: string // local YYYY-MM-DD
  start: string // local HH:mm
  minutes: number // planned
  intent: '想参加' | '不确定' | '不想参加'
  conflict: boolean // known calendar conflict
  outcome: Outcome
  actual?: number
  feeling: '未知' | '不适' | '无不适'
  pain?: {
    site: string
    at: string // local HH:mm
    intensity?: number // 0-10
    detail: string
    source: '手动' | '模拟手表'
  }
  note: string
  reasons: Reason[] // only explicitly confirmed
  joy?: number // 1..5
  again?: Wish
  // Explicit feedback only. Missing labels remain unknown for the personal model.
  denied?: Reason[]
  primary?: Reason
  unsure?: boolean
  answers?: {
    onset?: '之前或当时' | '之后才有' | '记不清'
    free?: '能' | '不能' | '说不准'
    desire?: '仍然想' | '想换一项' | '说不准'
    worry?: '有' | '没有' | '说不准'
    impact?: '影响了选择' | '有顾虑但没影响' | '当时没有顾虑' | '记不清'
  }
  snapshot?: {
    at: string
    hints: Reason[]
    version: string
    policy?: 'precision-v2' | 'adaptive-v3'
    reference?: Reason[] // same-event v0.8 baseline before user input
    features?: number[]
    learned?: Reason[]
    first?: boolean
    evidence?: string[]
  }
  createdAt: string // ISO UTC
  updatedAt: string
  trial?: { studyId: string; yes: Reason[]; no: Reason[]; at: string; invalid?: true }
  skipLearning?: true // excluded from learning and trial exports
  demo?: true
}
export type CarePlan = {
  task: string
  limits: string
  stop: string
  date: string // YYYY-MM-DD
  slots: string[] // 1-2 allowed HH:mm
  busy: string[] // subset of slots
  selected?: string // allowed HH:mm
  status: '待安排' | '已安排' | '已完成' | '已暂停'
  feedback: string
  updatedAt: string // ISO UTC
}
export type Journey = {
  interests: Interest[]
  episodes: Episode[]
  study?: { id: string; startedAt: string; paused: boolean }
  care?: CarePlan
}
