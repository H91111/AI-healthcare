import { useEffect, useState, useMemo, type ReactNode } from 'react'
import {
  Heart,
  Footprints,
  Wind,
  Play,
  Pause,
  RotateCcw,
  StepForward,
  Activity,
  Radio,
  Signal,
  SignalZero,
  ChevronDown,
} from 'lucide-react'
import { assess, type Report, type Period } from './insight'
import { frameCount, receive, sampleStream, type Frame, type Scenario } from './wearable'
import type { CheckIn } from './engine'

const modes = [
  ['calm', '日常静息', '在安静状态下观察心率与呼吸的自然波动。'],
  ['shift', '多项偏离', '前夜睡眠较短、HRV 较低，静息片段心率和呼吸同时上移。'],
  ['walk', '步行途中', '第 11 至 40 秒模拟步行。这段心率升高不会算入静息读数。'],
  ['poor', '佩戴松动', '第 11 秒起信号变差，24 秒起断流，41 秒重新接收。'],
] as const
const feelings: { label: string; state: CheckIn }[] = [
  { label: '精力充足', state: { energy: 5, mood: 4 } },
  { label: '感觉一般', state: { energy: 3, mood: 3 } },
  { label: '有点累', state: { energy: 2, mood: 3 } },
]
const qualityText = (f?: Frame) =>
  !f
    ? '等待接收'
    : f.quality === 'lost'
      ? '已断流'
      : f.quality === 'loose'
        ? '佩戴松动'
        : f.activity === 'walk'
          ? '步行中'
          : '静息中'
function trace(frames: Frame[], key: 'hr' | 'resp', x: (i: number) => number, y: (v: number) => number) {
  return frames
    .map((f, i) =>
      f[key] === null
        ? ''
        : (i === 0 || frames[i - 1][key] === null ? 'M' : 'L') + x(i) + ' ' + y(f[key]!),
    )
    .join(' ')
}
function Strip({ frames, metric }: { frames: Frame[]; metric: 'hr' | 'resp' }) {
  const isPulse = metric === 'hr',
    color = isPulse ? '#fb647f' : '#13a999'
  const [low, high] = isPulse ? [50, 120] : [10, 26]
  const x = (i: number) => 8 + (584 * i) / (frameCount - 1)
  const y = (v: number) => 116 - ((v - low) * 108) / (high - low)
  const last = frames.at(-1)
  const path = trace(frames, metric, x, y)
  return (
    <div className="wr-graph" style={{ color }}>
      <div className="wr-axes">
        <span>{high}</span>
        <span>{(high + low) / 2}</span>
        <span>{low}</span>
      </div>
      <svg
        viewBox="0 0 600 124"
        preserveAspectRatio="none"
        role="img"
        aria-label={isPulse ? '已接收的模拟心率曲线' : '已接收的模拟呼吸频率曲线'}
      >
        {[8, 62, 116].map((v) => (
          <line key={v} x1="8" y1={v} x2="592" y2={v} stroke="#dddfe9" strokeDasharray="4 4" />
        ))}
        {frames.map((f, i) =>
          f.quality !== 'good' || f.activity === 'walk' ? (
            <rect
              key={i}
              x={x(i) - 5}
              y="8"
              width="10.1"
              height="108"
              fill={f.activity === 'walk' ? '#eeeaff' : f.quality === 'loose' ? '#fff2db' : '#e9eaf1'}
            />
          ) : null,
        )}
        {last && (
          <path d={'M' + x(frames.length - 1) + ' 6v112'} stroke="#9d99ba" strokeDasharray="3 3" />
        )}
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth="2.6"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {frames.map((f, i) =>
          f[metric] !== null && (i === frames.length - 1 || frames[i + 1]?.[metric] === null) ? (
            <circle key={i} cx={x(i)} cy={y(f[metric]!)} fill={color} r="4.2" />
          ) : null,
        )}
      </svg>
      <div className="wr-ticks">
        {['01', '10', '20', '30', '40', '50', '60 秒'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
    </div>
  )
}
function Face({ frames, steps }: { frames: Frame[]; steps?: number | null }) {
  const current = frames.at(-1)
  const SignalIcon = current && current.quality === 'good' ? Signal : SignalZero
  const tail = frames.slice(-25)
  return (
    <div className="wr-room">
      <div className="wr-watch">
        <div className="wr-face">
          <div className="bar">
            <span>{current?.at ?? '--:--:--'}</span>
            <SignalIcon size={16} />
          </div>
          <div className="wr-heart">
            <Heart size={20} fill="currentColor" />
            <strong>{current?.hr ?? '—'}</strong>次/分
          </div>
          <svg className="wr-mini" viewBox="0 0 144 32" aria-hidden="true">
            <path
              d={trace(
                tail,
                'hr',
                (i) => 3 + (i * 138) / Math.max(tail.length - 1, 1),
                (v) => 28 - (v - 60) * 0.49,
              )}
              fill="none"
              stroke="#ff6b8c"
              strokeWidth="2.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <div className="bar wr-read">
            <span>
              <Wind />
              {current?.resp ?? '—'}
            </span>
            <span>
              <Footprints />
              {current?.quality === 'lost' ? '—' : (steps ?? '—')}
            </span>
          </div>
          <div>{qualityText(current)}</div>
        </div>
      </div>
      <span>模拟手表 · 1 Hz</span>
    </div>
  )
}
export function Wearable({
  today,
  period,
  children,
}: {
  today: string
  period: Period
  children: (r: Report, s?: CheckIn) => ReactNode
}) {
  const [mode, setMode] = useState<Scenario>('calm')
  const [tick, setTick] = useState(8)
  const [play, run] = useState(false)
  const [preview, mark] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [metric, setMetric] = useState<'hr' | 'resp'>('hr')
  const [feeling, rate] = useState<number>()
  const stream = useMemo(() => sampleStream(mode, today), [mode, today])
  const frames = stream.frames.slice(0, tick)
  const packet = frames.at(-1)
  const reception = receive(frames, stream.summary)
  const { ready, day, windowCount, valid, loose, lost, moving } = reception
  const report = assess([...stream.history, day], today, period)
  const done = tick === frameCount
  useEffect(() => {
    if (!play || done) return
    const step = window.setInterval(() => setTick((i) => Math.min(i + 1, frameCount)), 1000 / speed)
    const stop = () => {
      if (document.hidden) run(false)
    }
    document.addEventListener('visibilitychange', stop)
    return () => {
      clearInterval(step)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [play, done, speed])
  function seek(frame: number) {
    mark(false)
    run(false)
    setTick(frame)
  }
  function choose(s: Scenario) {
    setMode(s)
    seek(8)
    mark(true)
    rate(undefined)
  }
  const status = done ? '已结束' : play ? '播放中' : preview ? '预览' : '已暂停'
  const message = ready
    ? '已用最近的静息读数更新下方分析。'
    : packet?.quality === 'lost'
      ? '接收中断，心率与呼吸留空。'
      : packet?.quality === 'loose'
        ? '信号质量低，已剔除本次读数。'
        : packet?.activity === 'walk'
          ? '走动时只显示即时读数，不参与静息比较。'
          : '静息样本不足，暂不分析心率和呼吸。'
  return (
    <div className="wr">
      <section className="ir-paper wr-board">
        <div className="wr-scenes">
          {modes.map(([id, label]) => (
            <button key={id} aria-pressed={mode === id} onClick={() => choose(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="wr-layout">
          <Face frames={frames} steps={day.steps} />
          <div className="wr-monitor">
            <div className="bar">
              <h2 className="row">
                <Radio size={18} />
                腕上数据流
              </h2>
              <small>
                {status} · {tick} / {frameCount} 秒
              </small>
            </div>
            <p>{modes.find((s) => s[0] === mode)![2]}</p>
            <div className="wr-picks">
              {(['hr', 'resp'] as const).map((k) => (
                <button key={k} onClick={() => setMetric(k)} aria-pressed={k === metric}>
                  {k === 'hr' ? <Heart size={16} /> : <Wind size={16} />}
                  {k === 'hr' ? '即时心率' : '呼吸频率'}
                  <strong>{packet?.[k] ?? '—'}</strong>
                  <small>次/分</small>
                </button>
              ))}
            </div>
            <Strip frames={frames} metric={metric} />
            <input
              aria-label="手表播放进度"
              className="wr-slider"
              type="range"
              min={0}
              max={frameCount}
              step={1}
              value={tick}
              onChange={(e) => seek(Number(e.target.value))}
            />
            <div className="bar wr-controls">
              <div className="row">
                <button
                  className="primary"
                  onClick={() => {
                    mark(false)
                    if (done) {
                      setTick(0)
                      run(true)
                    } else run(!play)
                  }}
                >
                  {play && !done ? <Pause size={17} /> : <Play size={17} />}
                  {done ? '再播一次' : play ? '暂停' : preview || !tick ? '开始播放' : '继续播放'}
                </button>
                <button
                  className="iconButton"
                  title="前进一秒"
                  aria-label="前进一秒"
                  disabled={done}
                  onClick={() => seek(tick + 1)}
                >
                  <StepForward size={19} />
                </button>
                <button
                  className="iconButton"
                  title="回到起点"
                  aria-label="回到起点"
                  onClick={() => seek(0)}
                >
                  <RotateCcw size={18} />
                </button>
              </div>
              <select
                aria-label="播放倍速"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
              >
                {[1, 2, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}× 速度
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div className="wr-status">
          <div className="row">
            <Activity size={17} />近 12 秒内有 {windowCount} 个有效样本。{message}
          </div>
          <div className="wr-counters">
            <span>静息 {valid}</span>
            <span>走动 {moving}</span>
            <span>松动 {loose}</span>
            <span>丢失 {lost}</span>
          </div>
        </div>
        <details className="wr-notes">
          <summary>
            查看最近数据包和过滤条件
            <ChevronDown size={16} />
          </summary>
          <p>
            从模拟时间 08:00:00 起，每秒一个时间点。最新帧必须有效，且最近 12 秒至少有 8
            个有效静息样本，才用中位数模拟静息读数。短时片段只用于演示。睡眠和 HRV
            独立生成，比较使用同场景口径的合成历史。切换页面会结束回放。
          </p>
          <table>
            <thead>
              <tr>
                {['序号', '模拟时刻', '心率', '呼吸', '累计步数', '状态'].map((l) => (
                  <th key={l}>{l}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {frames
                .slice(-6)
                .reverse()
                .map((f) => (
                  <tr key={f.seq}>
                    <td>{f.seq}</td>
                    <td>{f.at}</td>
                    <td>{f.hr ?? '—'}</td>
                    <td>{f.resp ?? '—'}</td>
                    <td>{f.quality === 'lost' ? '—' : f.steps}</td>
                    <td>{qualityText(f)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </details>
        <div className="wr-feel">
          模拟感受
          {feelings.map((f, i) => (
            <button
              key={i}
              aria-pressed={feeling === i}
              onClick={() => rate(feeling === i ? undefined : i)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>
      {children(report, feeling === undefined ? undefined : feelings[feeling].state)}
    </div>
  )
}
