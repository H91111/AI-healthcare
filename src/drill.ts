import { traces } from './replay.ts'

export type Phase =
  | 'idle'
  | 'playing'
  | 'confirm'
  | 'safe'
  | 'done'
  | 'sending'
  | 'sent'
  | 'failed'
  | 'delivered'
  | 'unanswered'
  | 'confirmed'
  | 'connected'
  | 'ended'
  | 'stopped'

export const milestones = ['sending', 'sent', 'delivered', 'confirmed', 'connected', 'ended'] as const
export const confirmMs = 10_000
export const receiptMs = 10_000
export type Action =
  | 'play'
  | 'sos'
  | 'safe'
  | 'pause'
  | 'hidden'
  | 'resume'
  | 'stop'
  | 'leave'
  | 'retry'
  | 'backup'
  | 'noReply'
  | 'ack'
  | 'connect'
  | 'hangUp'
  | 'finish'
  | { kind: 'select'; index: number }
  | { kind: 'offline'; value: boolean }
  | { kind: 'tick'; ms: number; auto: boolean }

export type Drill = {
  choice: number
  phase: Phase
  paused: boolean
  offline: boolean
  attempt: number
  target: '主联系人' | '备用联系人'
  elapsed: number
  stageStart: number
  sample: number | null
  marks: Partial<Record<(typeof milestones)[number], number>>
}
export function ready(choice = 0, offline = false): Drill {
  return {
    choice,
    offline,
    paused: false,
    phase: 'idle',
    attempt: 0,
    target: '主联系人',
    elapsed: 0,
    stageStart: 0,
    sample: null,
    marks: {},
  }
}

export function canStart(phase: Phase) {
  return ['idle', 'done', 'safe', 'stopped', 'ended'].includes(phase)
}
export function canSOS(phase: Phase) {
  return canStart(phase) || phase === 'playing' || phase === 'confirm'
}

type Transition = { state: Drill; event?: string }
function change(state: Drill, phase: Phase, event: string): Transition {
  const marks = milestones.some((step) => step === phase)
    ? { ...state.marks, [phase]: state.elapsed }
    : state.marks
  return { state: { ...state, phase, stageStart: state.elapsed, paused: false, marks }, event }
}

function request(state: Drill, cause: string): Transition {
  const attempt = state.attempt + 1
  return change(
    { ...state, attempt, marks: {} },
    'sending',
    cause + ' · ' + state.target + ' · 第 ' + attempt + ' 次尝试',
  )
}

// A local stage completes only after receiving its own action. In particular,
// forwarding a simulated request never fabricates delivery, acknowledgement or a call.
export function advance(state: Drill, action: Action): Transition {
  const phase = state.phase
  const active = !canStart(phase)
  const ignore = { state }
  if (action === 'sos' && canSOS(phase)) {
    return request(
      active ? state : ready(state.choice, state.offline),
      phase === 'confirm' ? '用户选择需要帮助，发起模拟求助' : '手动发起模拟 SOS',
    )
  }
  if (!active) {
    if (action === 'play')
      return change(
        ready(state.choice, state.offline),
        'playing',
        '开始回放 · ' + traces[state.choice].title,
      )
    if (typeof action === 'object' && action.kind === 'select' && traces[action.index])
      return { state: ready(action.index, state.offline) }
    if (typeof action === 'object' && action.kind === 'offline')
      return { state: { ...state, offline: action.value } }
    return ignore
  }
  if (action === 'stop' || action === 'leave') {
    const label = action === 'leave' ? '离开页面，停止演练' : '已停止本次演练'
    return change(state, 'stopped', phase === 'connected' ? label + '，模拟通话中止' : label)
  }
  if (state.paused)
    return action === 'resume' ? { state: { ...state, paused: false }, event: '继续本次演练' } : ignore
  if (action === 'pause' || action === 'hidden') {
    return {
      state: { ...state, paused: true },
      event: action === 'hidden' ? '页面转入后台，演练已暂停' : '手动暂停演练',
    }
  }
  const target = state.target
  if (phase === 'confirm' && action === 'safe')
    return change(state, 'safe', '用户已确认安全，取消演练求助')
  if (phase === 'failed' || phase === 'unanswered' || phase === 'delivered') {
    if (action === 'backup' && target === '主联系人')
      return request({ ...state, target: '备用联系人' }, '转向备用联系人，发起模拟求助')
    if (action === 'retry' && phase !== 'delivered')
      return request({ ...state, offline: false }, '重新发送模拟求助')
    if (action === 'ack' && phase !== 'failed')
      return change(state, 'confirmed', target + '已确认收到模拟求助')
    if (action === 'noReply' && phase === 'delivered')
      return change(state, 'unanswered', target + '未响应 · 手动模拟')
  }
  if (phase === 'confirmed') {
    if (action === 'connect') return change(state, 'connected', target + '的模拟通话已接通')
    if (action === 'finish') return change(state, 'stopped', '确认后结束演练，未模拟通话')
  }
  if (phase === 'connected' && action === 'hangUp')
    return change(
      state,
      'ended',
      '模拟通话已结束 · ' + Math.floor((state.elapsed - state.stageStart) / 1000) + ' 秒',
    )
  if (
    typeof action !== 'object' ||
    action.kind !== 'tick' ||
    !Number.isFinite(action.ms) ||
    action.ms <= 0
  )
    return ignore
  const next = { ...state, elapsed: state.elapsed + action.ms }
  const time = next.elapsed - state.stageStart
  switch (phase) {
    case 'playing': {
      const trace = traces[next.choice]
      const i = Math.floor((time * trace.hz) / 1000)
      if (trace.triggerIndex !== null && i >= trace.triggerIndex)
        return change({ ...next, sample: trace.triggerIndex }, 'confirm', '腕部样本触发疑似跌倒提醒')
      if (i >= trace.values.length)
        return change({ ...next, sample: trace.values.length - 1 }, 'done', '样本回放结束，未触发提醒')
      next.sample = i
      break
    }
    case 'confirm':
      if (!action.auto) next.stageStart += action.ms
      if (action.auto && time >= confirmMs) return request(next, '确认超时，自动发起模拟求助')
      break
    case 'sending':
      if (time >= 500) return change(next, 'sent', '模拟求助已发出 · ' + target)
      break
    case 'sent':
      if (time >= 850)
        return target === '主联系人' && state.offline
          ? change(next, 'failed', '模拟求助未送达 · 主联系人离线')
          : change(next, 'delivered', '模拟求助已送达 · ' + target + '，等待确认')
      break
    case 'delivered':
      if (time >= receiptMs) return change(next, 'unanswered', target + '未在 10 秒内确认')
      break
  }
  return { state: next }
}
