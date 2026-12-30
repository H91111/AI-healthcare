import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  Check,
  ChevronDown,
  CheckCheck,
  CircleAlert,
  Clock3,
  Pause,
  Phone,
  PhoneOff,
  Play,
  Radio,
  RotateCcw,
  Send,
  ShieldCheck,
  Siren,
  Square,
  Trash2,
  UserRoundCheck,
  Watch,
  WifiOff,
} from 'lucide-react'
import { traces } from './replay'
import {
  advance,
  canSOS,
  canStart,
  confirmMs,
  milestones,
  ready,
  receiptMs,
  type Action,
  type Drill,
  type Phase,
} from './drill'
import './safety.css'

type Props = {
  onEvent: (event: string) => void
  events: { time: string; title: string }[]
  autoEscalate: boolean
  clearEvents?: () => void
}

const labels: Record<Phase, string> = {
  idle: '等待演练',
  playing: '回放中',
  confirm: '你还好吗？',
  safe: '已确认安全',
  done: '回放结束',
  sending: '正在发起',
  sent: '已发出',
  failed: '未送达',
  delivered: '等待对方确认',
  unanswered: '暂未回应',
  confirmed: '已收到回执',
  connected: '模拟通话中',
  ended: '通话已结束',
  stopped: '演练已结束',
}
const steps = {
  sending: { icon: Radio, label: '发起' },
  sent: { icon: Send, label: '发出' },
  delivered: { icon: CheckCheck, label: '送达' },
  confirmed: { icon: UserRoundCheck, label: '对方确认' },
  connected: { icon: Phone, label: '通话接通' },
  ended: { icon: PhoneOff, label: '通话结束' },
}

function description(state: Drill) {
  const { phase, target } = state
  if (state.paused) return '演练已暂停。倒计时和模拟发送都会等到你选择继续后再运行。'
  const status: Record<Phase, string> = {
    idle: '选择一段腕部样本开始回放，也可以直接练习模拟 SOS。',
    playing: '正在回放腕部加速度，观察低值、冲击与回稳信号。',
    confirm: '样本触发疑似跌倒提醒。请在手表模拟器上选择下一步。',
    safe: '你已确认安全，没有发起模拟求助。',
    done: '样本回放完毕，没有触发疑似跌倒提醒。',
    sending: '正在准备发往' + target + '的模拟请求，尚未发出。',
    sent: '模拟请求已发出，正在等待送达结果。',
    failed: '主联系人离线，模拟求助未送达。可恢复连接重试或改用备用联系人。',
    delivered: '模拟求助已送达，等待' + target + '确认。可扮演联系人回应，也可模拟对方未响应。',
    unanswered: '模拟请求已送达，' + target + '没有回应。可重发或模拟对方稍后确认。',
    confirmed: target + '已确认收到模拟求助。可继续演练通话，也可在此结束。',
    connected: '与' + target + '的模拟通话已接通。仅演示通话状态，不采集声音。',
    ended: '模拟通话已结束。可以在下方记录中复盘本次演练。',
    stopped: '本次演练已结束。进度仅显示结束前实际完成的模拟步骤。',
  }
  return status[phase]
}

function secondsLeft(ms: number, state: Drill) {
  return Math.max(0, Math.ceil((ms - state.elapsed + state.stageStart) / 1000))
}

type SendAction = (action: Action) => void
function ReceiptActions({ state, send }: { state: Drill; send: SendAction }) {
  const { phase, paused, target } = state
  if (paused)
    return (
      <button className="sf-main" onClick={() => send('resume')}>
        <Play size={16} />
        继续演练
      </button>
    )
  const waiting = phase === 'unanswered' || phase === 'delivered'
  return (
    <>
      {waiting && (
        <button className="sf-main" onClick={() => send('ack')}>
          <Check size={16} />
          模拟联系人确认
        </button>
      )}
      {phase === 'delivered' && (
        <button className="sf-stop" onClick={() => send('noReply')}>
          模拟未响应
        </button>
      )}
      {(phase === 'unanswered' || phase === 'failed') && (
        <button className={phase === 'failed' ? 'sf-main' : 'sf-stop'} onClick={() => send('retry')}>
          <RotateCcw size={16} />
          {phase === 'failed' ? '恢复连接并重试' : '重新发送'}
        </button>
      )}
      {(waiting || phase === 'failed') && target === '主联系人' && (
        <button className="sf-stop" onClick={() => send('backup')}>
          改用备用联系人
        </button>
      )}
      {phase === 'confirmed' && (
        <>
          <button className="sf-main" onClick={() => send('connect')}>
            <Phone size={16} />
            模拟通话接通
          </button>
          <button className="sf-stop" onClick={() => send('finish')}>
            结束演练
          </button>
        </>
      )}
      {phase === 'connected' && (
        <button className="sf-sos" onClick={() => send('hangUp')}>
          <PhoneOff size={16} />
          结束模拟通话
        </button>
      )}
    </>
  )
}

function Flow({ state, send }: { state: Drill; send: SendAction }) {
  const { phase, marks, attempt, target, elapsed, stageStart } = state
  const waiting = phase === 'delivered'
  const timed =
    phase === 'connected'
      ? Math.floor((elapsed - stageStart) / 1000) + ' 秒'
      : waiting
        ? secondsLeft(receiptMs, state) + ' 秒后标记未响应'
        : ''
  return (
    <>
      <div className="sf-box-title">
        <h2>
          <Radio size={20} />
          模拟求助进度
        </h2>
        <span>{attempt ? target + ' · 第 ' + attempt + ' 次尝试' : '尚未发起'}</span>
      </div>
      <ol className="sf-steps">
        {milestones.map((stage, i) => {
          const { icon: Icon, label } = steps[stage]
          const completed = marks[stage] !== undefined
          const at = marks[stage] ?? 0
          const issue =
            phase === 'failed' && stage === 'delivered'
              ? '未送达'
              : phase === 'unanswered' && stage === 'confirmed'
                ? '未响应'
                : ''
          const pending =
            !completed &&
            !issue &&
            attempt > 0 &&
            i > 0 &&
            marks[milestones[i - 1]] !== undefined &&
            !canStart(phase)
          return (
            <li
              key={stage}
              className={issue ? 'sf-problem' : completed ? 'sf-reached' : pending ? 'sf-next' : ''}
            >
              <span>{issue ? <CircleAlert size={18} /> : <Icon size={18} />}</span>
              <b>{label}</b>
              <small>
                {issue ||
                  (completed
                    ? i === 0
                      ? '起点'
                      : '+' + ((at - (marks.sending ?? 0)) / 1000).toFixed(1) + ' 秒'
                    : pending
                      ? '等待中'
                      : '—')}
              </small>
            </li>
          )
        })}
      </ol>
      {attempt > 0 ? (
        <div className={'sf-response' + (['failed', 'unanswered'].includes(phase) ? ' sf-problem' : '')}>
          <div className="sf-box-title">
            <strong>{state.paused ? '已暂停' : labels[phase]}</strong>
            <span>{timed}</span>
          </div>
          <p role="status">{description(state)}</p>
          {!canStart(phase) && (
            <div className="sf-actions">
              <ReceiptActions state={state} send={send} />
              {phase !== 'confirmed' && phase !== 'connected' && (
                <button className="sf-cancel" onClick={() => send('stop')}>
                  停止演练
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="sf-caption-text">
          模拟求助使用虚构的两位联系人。发起后逐步标记进度，重试将重新计时。
        </p>
      )}
    </>
  )
}

export default function Safety({ onEvent, events, autoEscalate, clearEvents }: Props) {
  const [state, update] = useState(() => ready())
  const [all, showAll] = useState(false)
  const wristRef = useRef<HTMLElement>(null)
  const flowRef = useRef<HTMLElement>(null)
  const latest = useRef(state)
  const eventRef = useRef(onEvent)
  useEffect(() => {
    eventRef.current = onEvent
  }, [onEvent])
  // Clicks and timers both consult the last accepted state. Write the log outside
  // the React updater, so re-renders cannot duplicate an event or advance a phase.
  const send = useCallback((action: Action) => {
    const result = advance(latest.current, action)
    if (result.state === latest.current) return
    latest.current = result.state
    update(result.state)
    if (result.event) eventRef.current(result.event)
  }, [])
  const { choice, phase, paused, offline, attempt, sample } = state
  const trace = traces[choice]
  const active = !canStart(phase)
  const confirming = phase === 'confirm'
  const duration = trace.values.length / trace.hz
  const index = sample ?? 0
  const seconds = secondsLeft(confirmMs, state)
  useEffect(() => {
    if (!active) return
    const hide = () => {
      if (document.hidden) send('hidden')
    }
    const leave = () => {
      if (location.hash !== '#safety') send('leave')
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('hashchange', leave)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('hashchange', leave)
    }
  }, [active, send])
  useEffect(() => {
    if (!active || paused) return
    let previous = performance.now()
    const timer = window.setInterval(
      () => {
        if (latest.current.phase !== phase) return
        if (document.hidden) {
          send('hidden')
          return
        }
        const now = performance.now()
        send({ kind: 'tick', ms: now - previous, auto: autoEscalate })
        previous = now
      },
      phase === 'playing' ? 40 : phase === 'confirm' ? 100 : phase === 'connected' ? 250 : 150,
    )
    return () => window.clearInterval(timer)
  }, [active, paused, phase, autoEscalate, send])
  useEffect(() => {
    if (phase === 'confirm' && window.matchMedia('(max-width: 820px)').matches)
      wristRef.current?.scrollIntoView({ block: 'center' })
    if (phase === 'sending') flowRef.current?.scrollIntoView({ block: 'center' })
  }, [phase])
  const x = (i: number) => (i / (trace.values.length - 1)) * 600
  const y = (a: number) => 144 - a * 2.4
  const points = useMemo(
    () =>
      trace.values.map(
        (v, i) => ((i / (trace.values.length - 1)) * 600).toFixed(1) + ',' + y(v).toFixed(1),
      ),
    [trace],
  )
  const progress = x(index)
  const WatchIcon = confirming
    ? CircleAlert
    : phase === 'failed'
      ? WifiOff
      : phase === 'playing'
        ? Activity
        : phase === 'connected'
          ? Phone
          : phase === 'unanswered'
            ? Clock3
            : ShieldCheck
  return (
    <div className="safety">
      <div className="sf-heading">
        <h1>安全守护</h1>
        <span>模拟演练</span>
        <button className="sf-sos" disabled={!canSOS(phase)} onClick={() => send('sos')}>
          <Siren size={18} />
          模拟 SOS
        </button>
      </div>
      <div className="sf-note">
        <CircleAlert size={18} />
        <span>
          <b>仅限本机演练</b>
          　不会拨打电话、发送消息或读取联系人及位置。真实紧急情况请直接联系当地急救服务。
        </span>
      </div>
      <div className="sf-grid">
        <section className="sf-box sf-player">
          <h2>
            <Activity size={21} />
            腕部信号回放
          </h2>
          <div className="sf-switch">
            {traces.map((t, i) => (
              <button
                key={t.id}
                disabled={active}
                aria-pressed={choice === i}
                onClick={() => send({ kind: 'select', index: i })}
              >
                {t.title}
              </button>
            ))}
          </div>
          <div className="sf-caption">
            <span>合加速度 · {trace.unit}</span>
            <span>
              {trace.hz} Hz · {duration} 秒
            </span>
          </div>
          <div className="sf-graph">
            <div>
              {[60, 40, 20, 0].map((n) => (
                <span key={n}>{n}</span>
              ))}
            </div>
            <svg
              role="img"
              aria-label={trace.title + '的合加速度曲线'}
              viewBox="0 0 600 144"
              preserveAspectRatio="none"
            >
              {[0, 48, 96, 144].map((v) => (
                <line key={v} x1="0" x2="600" y1={v} y2={v} stroke="#e8e6f2" strokeDasharray="5 5" />
              ))}
              <polyline
                points={points.join(' ')}
                fill="none"
                stroke={sample === null ? '#956bf4' : '#ded8ec'}
                strokeWidth="2"
              />
              {sample !== null && (
                <>
                  <polyline
                    points={points.slice(0, index + 1).join(' ')}
                    fill="none"
                    stroke="#7949e9"
                    strokeWidth="2.2"
                  />
                  <line x1={progress} x2={progress} y1={0} y2={144} stroke="#7949e9" />
                  <circle cx={progress} cy={y(trace.values[index])} r="4" fill="#7949e9" />
                </>
              )}
            </svg>
          </div>
          <div className="sf-ticks">
            {Array.from({ length: duration + 1 }, (_, i) => (
              <span key={i}>{i}s</span>
            ))}
          </div>
          <p role="status" className="sf-description">
            {attempt && active
              ? '当前为模拟求助流程。可在下方查看送达情况或模拟联系人回应。'
              : description(state)}
          </p>
          <div className="sf-actions">
            {!active ? (
              <button className="sf-main" onClick={() => send('play')}>
                {phase === 'idle' ? <Play size={16} /> : <RotateCcw size={16} />}
                {phase === 'idle' ? '开始回放' : '重新回放'}
              </button>
            ) : (
              <>
                {(!paused || !attempt) && (
                  <button className="sf-main" onClick={() => send(paused ? 'resume' : 'pause')}>
                    {paused ? <Play size={16} /> : <Pause size={16} />}
                    {paused ? '继续演练' : '暂停演练'}
                  </button>
                )}
                {!attempt && (
                  <button className="sf-stop" onClick={() => send('stop')}>
                    <Square size={14} />
                    停止演练
                  </button>
                )}
                {attempt > 0 && (
                  <button
                    className="sf-stop"
                    onClick={() => flowRef.current?.scrollIntoView({ block: 'center' })}
                  >
                    查看求助进度
                    <ChevronDown size={16} />
                  </button>
                )}
              </>
            )}
            {!active && (
              <label>
                <input
                  type="checkbox"
                  checked={offline}
                  onChange={(e) => send({ kind: 'offline', value: e.target.checked })}
                />
                模拟接收端离线
              </label>
            )}
          </div>
        </section>
        <section ref={wristRef} className="sf-box sf-wrist">
          <h2>
            <Watch size={21} />
            手表模拟器
          </h2>
          <div className="sf-stage">
            <div className="sf-strap" />
            <div className="sf-frame">
              <div className={'sf-screen' + (confirming ? ' sf-alarm' : '')}>
                <small>知微 · 演练</small>
                <WatchIcon size={confirming ? 25 : 34} />
                <strong>{paused ? '已暂停' : labels[phase]}</strong>
                {paused ? (
                  <small>继续后可操作</small>
                ) : confirming ? (
                  <>
                    <small>{autoEscalate ? seconds + ' 秒后模拟求助' : '请手动选择'}</small>
                    <button onClick={() => send('safe')}>我没事</button>
                    <button onClick={() => send('sos')}>需要帮助</button>
                  </>
                ) : (
                  <>
                    {phase === 'playing' && <small>{(index / trace.hz).toFixed(1)} 秒</small>}
                    {canSOS(phase) ? (
                      <button onClick={() => send('sos')}>腕上模拟求助</button>
                    ) : (
                      <small>
                        {state.target} · 第 {attempt} 次
                      </small>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
          <p>
            {paused
              ? '演练已暂停，计时已停止。'
              : attempt
                ? '第 ' + attempt + ' 次模拟求助 · ' + state.target + ' · ' + labels[phase]
                : autoEscalate
                  ? '疑似跌倒后 10 秒未回应，将模拟求助。'
                  : '已关闭超时求助，等待手动确认。'}
          </p>
        </section>
      </div>
      <section className="sf-box sf-flow" ref={flowRef}>
        <Flow state={state} send={send} />
      </section>
      <section className="sf-box sf-history">
        <div className="sf-box-title">
          <h2>
            <Clock3 size={20} />
            演练记录
          </h2>
          {!!events.length && clearEvents && (
            <button className="sf-clear" disabled={active} onClick={clearEvents}>
              <Trash2 size={15} />
              清空记录
            </button>
          )}
        </div>
        {!events.length ? (
          <p>完成回放或模拟求助后，操作时间和每一步结果会显示在这里。</p>
        ) : (
          <>
            {(all ? events : events.slice(0, 6)).map(({ time, title }, i) => (
              <div key={time + i} className="sf-log">
                <time dateTime={time}>{new Date(time).toLocaleString('zh-CN', { hour12: false })}</time>
                <span>{title}</span>
              </div>
            ))}
            {events.length > 6 && (
              <button className="sf-more" onClick={() => showAll(!all)}>
                {all ? '收起记录' : '查看全部 ' + events.length + ' 条记录'}
              </button>
            )}
          </>
        )}
      </section>
      <p className="sf-sources">
        数据截取并重采样自{' '}
        <a href={trace.source} target="_blank" rel="noreferrer">
          WEDA-FALL
        </a>{' '}
        ·{' '}
        <a href="https://doi.org/10.3390/s23031146" target="_blank" rel="noreferrer">
          Marques &amp; Moreno, 2023
        </a>{' '}
        ·{' '}
        <a href="https://opendatacommons.org/licenses/by/1-0/" target="_blank" rel="noreferrer">
          ODC-By 1.0
        </a>
        。跌倒为软垫模拟，演示规则未经真实事故验证。
      </p>
    </div>
  )
}
