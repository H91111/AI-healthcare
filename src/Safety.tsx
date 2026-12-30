import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  Check,
  CircleAlert,
  Clock3,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Watch,
  WifiOff,
} from 'lucide-react'
import { traces } from './replay'
import './safety.css'

type Phase =
  'idle' | 'playing' | 'confirm' | 'safe' | 'done' | 'sending' | 'sent' | 'received' | 'failed'
type Props = {
  onEvent: (event: string) => void
  events: { time: string; title: string }[]
  autoEscalate: boolean
}
const descriptions: Record<Phase, string> = {
  idle: '播放一段腕部记录，观察手表如何响应。',
  playing: '正在回放腕部加速度，等待低值、冲击与回稳信号。',
  confirm: '发现一次疑似跌倒，请在手表模拟器上确认。',
  safe: '已确认安全。本次演练已结束。',
  done: '这段样本没有触发提醒，回放结束。',
  sending: '正在将演练请求发送到本地模拟接收端。',
  sent: '模拟接收端已收到请求。点击下方按钮，扮演联系人确认收到。',
  received: '模拟联系人已确认收到求助，演练结束。',
  failed: '接收端离线，演练请求未送达。可恢复连接后重试。',
}

export default function Safety({ onEvent, events, autoEscalate }: Props) {
  const [choice, choose] = useState(0)
  const [phase, setPhase] = useState<Phase>('idle')
  const [index, setIndex] = useState(0)
  const [offline, setOffline] = useState(false)
  const [seconds, setSeconds] = useState(10)
  const watchRef = useRef<HTMLElement>(null)
  const eventRef = useRef(onEvent)
  useEffect(() => {
    eventRef.current = onEvent
  }, [onEvent])
  const trace = traces[choice]
  const busy = ['playing', 'confirm', 'sending', 'sent'].includes(phase)
  const canStart = !busy && phase !== 'failed'
  const duration = trace.values.length / trace.hz

  function reset(next = choice) {
    choose(next)
    setPhase('idle')
    setIndex(0)
    setSeconds(10)
  }
  function start() {
    reset()
    setPhase('playing')
  }
  function send() {
    setPhase('sending')
    onEvent(phase === 'failed' ? '重新发送模拟求助' : '手动发起模拟求助')
  }
  useEffect(() => {
    const notify = (title: string) => eventRef.current(title)
    const startAt = performance.now()
    if (phase === 'playing') {
      const timer = window.setInterval(() => {
        const i = Math.floor(((performance.now() - startAt) * trace.hz) / 1000)
        if (trace.triggerIndex !== null && i >= trace.triggerIndex) {
          window.clearInterval(timer)
          setIndex(trace.triggerIndex)
          setPhase('confirm')
          notify('腕部样本触发疑似跌倒提醒')
        } else if (i >= trace.values.length) {
          window.clearInterval(timer)
          setIndex(trace.values.length - 1)
          setPhase('done')
          notify('步行样本回放结束，未触发提醒')
        } else setIndex(i)
      }, 30)
      return () => window.clearInterval(timer)
    }
    if (phase === 'confirm' && window.matchMedia('(max-width: 820px)').matches) {
      watchRef.current?.scrollIntoView({ block: 'center' })
    }
    if (phase === 'confirm' && autoEscalate) {
      const timer = window.setInterval(() => {
        const left = 10 - Math.floor((performance.now() - startAt) / 1000)
        setSeconds(Math.max(left, 0))
        if (left <= 0) {
          window.clearInterval(timer)
          setPhase('sending')
          notify('确认超时，自动发起模拟求助')
        }
      }, 100)
      return () => window.clearInterval(timer)
    }
    if (phase === 'sending') {
      const timer = window.setTimeout(() => {
        setPhase(offline ? 'failed' : 'sent')
        notify(offline ? '模拟求助未送达' : '模拟求助已送达，等待确认')
      }, 900)
      return () => window.clearTimeout(timer)
    }
  }, [phase, trace, offline, autoEscalate])

  const x = (i: number) => (i / (trace.values.length - 1)) * 600
  const y = (a: number) => 144 - a * 2.4
  const path = trace.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const progress = x(index)
  const confirming = phase === 'confirm'
  const watchLabel = {
    idle: '等待演练',
    playing: '回放中',
    confirm: '你还好吗？',
    safe: '已确认安全',
    done: '回放结束',
    sending: '发送中…',
    sent: '等待对方确认',
    received: '已收到回执',
    failed: '未送达',
  }[phase]
  const WatchIcon = confirming
    ? CircleAlert
    : phase === 'failed'
      ? WifiOff
      : phase === 'playing'
        ? Activity
        : ShieldCheck
  return (
    <div className="safety">
      <div className="sf-heading">
        <h1>安全守护</h1>
        <span>模拟演练</span>
      </div>
      <p className="sf-note">
        使用公开腕部样本演练求助流程。所有操作仅在本机模拟，不会联系他人或拨打急救电话。
      </p>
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
                disabled={busy || phase === 'failed'}
                aria-pressed={choice === i}
                onClick={() => reset(i)}
              >
                {t.title}
              </button>
            ))}
          </div>
          <div className="sf-caption">
            <span>合加速度 · {trace.unit}</span>
            <span>50 Hz · {duration} 秒</span>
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
                points={path}
                fill="none"
                stroke={phase === 'idle' ? '#956bf4' : '#ded8ec'}
                strokeWidth="2"
              />
              {phase !== 'idle' && (
                <>
                  <polyline
                    points={path
                      .split(' ')
                      .slice(0, index + 1)
                      .join(' ')}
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
            {descriptions[phase]}
          </p>
          <div className="sf-actions">
            {canStart ? (
              <button className="sf-main" onClick={start}>
                {phase === 'idle' ? <Play size={16} /> : <RotateCcw size={16} />}
                {phase === 'idle' ? '开始回放' : '重新回放'}
              </button>
            ) : (
              <button
                className="sf-stop"
                onClick={() => {
                  reset()
                  onEvent('已停止本次演练')
                }}
              >
                <Square size={14} />
                停止演练
              </button>
            )}
            {phase === 'sent' && (
              <button
                className="sf-main"
                onClick={() => {
                  setPhase('received')
                  onEvent('模拟联系人已确认')
                }}
              >
                <Check size={16} />
                模拟联系人确认
              </button>
            )}
            {phase === 'failed' && (
              <button
                className="sf-main"
                onClick={() => {
                  setOffline(false)
                  send()
                }}
              >
                恢复连接并重试
              </button>
            )}
            {(canStart || phase === 'failed') && (
              <label>
                <input
                  type="checkbox"
                  checked={offline}
                  onChange={(e) => setOffline(e.target.checked)}
                />
                模拟接收端离线
              </label>
            )}
          </div>
        </section>
        <section ref={watchRef} className="sf-box sf-wrist">
          <h2>
            <Watch size={21} />
            手表模拟器
          </h2>
          <div className="sf-stage">
            <div className="sf-strap" />
            <div className="sf-frame">
              <div className={'sf-screen' + (confirming ? ' sf-alarm' : '')}>
                <small>知微 · 演练</small>
                <WatchIcon size={confirming ? 25 : 36} />
                <strong>{watchLabel}</strong>
                {confirming ? (
                  <>
                    <small>{autoEscalate ? `${seconds} 秒后模拟求助` : '请手动选择'}</small>
                    <button
                      onClick={() => {
                        setPhase('safe')
                        onEvent('用户已确认安全，取消演练求助')
                      }}
                    >
                      我没事
                    </button>
                    <button onClick={send}>需要帮助</button>
                  </>
                ) : phase === 'playing' ? (
                  <small>{(index / trace.hz).toFixed(1)} 秒</small>
                ) : (
                  canStart && <button onClick={send}>模拟 SOS</button>
                )}
              </div>
            </div>
          </div>
          <p>
            {autoEscalate ? '疑似跌倒后 10 秒未回应，将模拟求助。' : '已关闭超时求助，等待手动确认。'}
          </p>
        </section>
      </div>
      <section className="sf-box sf-history">
        <h2>
          <Clock3 size={20} />
          演练记录
        </h2>
        {!events.length ? (
          <p>还没有演练记录，回放样本后可以在这里查看响应过程。</p>
        ) : (
          events.map(({ time, title }, i) => (
            <div key={time + i}>
              <time>{new Date(time).toLocaleString('zh-CN', { hour12: false })}</time>
              <span>{title}</span>
            </div>
          ))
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
