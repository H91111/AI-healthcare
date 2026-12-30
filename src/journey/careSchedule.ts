import type { CarePlan } from './types.ts'

// YYYY-MM-DD and HH:mm are local wall times, in the same zone as the editor.
// The service checks the same invariants when accepting a profile or backup.
export function localMinute(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function canChoose(plan: CarePlan, slot: string, now: string) {
  return (
    (plan.status === '待安排' || plan.status === '已安排') &&
    plan.slots.includes(slot) &&
    !plan.busy.includes(slot) &&
    plan.date + 'T' + slot >= now
  )
}

export function canFinish(plan: CarePlan, now: string) {
  return !!(
    plan.status === '已安排' &&
    plan.selected &&
    plan.slots.includes(plan.selected) &&
    !plan.busy.includes(plan.selected) &&
    plan.date + 'T' + plan.selected <= now
  )
}

export type CareAction =
  | { kind: 'choose' | 'conflict'; slot: string }
  | { kind: 'pause' | 'complete'; feedback: string }
  | { kind: 'resume' }

// No action silently selects a different time. A conflict on the chosen time
// returns the task to pending after the UI obtains explicit confirmation.
export function applyCareAction(plan: CarePlan, action: CareAction, date = new Date()): CarePlan {
  const now = localMinute(date)
  const next = { ...plan, updatedAt: date.toISOString() }
  if (action.kind === 'resume') {
    if (plan.status !== '已暂停' || !plan.slots.some((s) => plan.date + 'T' + s >= now))
      throw new Error('原计划没有剩余时段，请先核对医嘱。')
    delete next.selected
    next.status = '待安排'
    return next
  }
  if (plan.status === '已完成' || plan.status === '已暂停') throw new Error('这项任务已结束或暂停。')
  switch (action.kind) {
    case 'choose':
      if (!canChoose(plan, action.slot, now)) throw new Error('此时段已过或有冲突，请重新核对。')
      next.selected = action.slot
      next.status = '已安排'
      break
    case 'conflict':
      if (!plan.slots.includes(action.slot) || plan.date + 'T' + action.slot < now)
        throw new Error('此时段已失效。')
      next.busy = plan.busy.includes(action.slot)
        ? plan.busy.filter((time) => time !== action.slot)
        : [...plan.busy, action.slot]
      if (action.slot === plan.selected) {
        delete next.selected
        next.status = '待安排'
      }
      break
    case 'complete':
      if (!canFinish(plan, now)) throw new Error('请在所选时段开始后记录完成情况。')
      next.status = '已完成'
      next.feedback = action.feedback.trim()
      break
    case 'pause':
      next.status = '已暂停'
      next.feedback = action.feedback.trim()
      break
  }
  return next
}
