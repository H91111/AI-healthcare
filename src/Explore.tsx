import { useState, useEffect } from 'react'
import { ArrowRight, Check, Clock3, Pause, Play, Sparkles } from 'lucide-react'
import { activities, type Feedback } from './engine'
import type { Suggestion } from './model'
import { Dialog } from './Dialog'
export const ratings = ['不太适合', '感觉一般', '还想再试']
function Cover({ id }: { id: string }) {
  const index = activities.findIndex((a) => a.id === id)
  return (
    <div className="cover">
      <div
        style={{
          backgroundPosition:
            (index % 2 ? '99.4%' : '0.6%') + ' ' + [0.5, 50, 99.5][Math.floor(index / 2)] + '%',
        }}
      />
    </div>
  )
}
export function ActivityList({ list, select }: { list: Suggestion[]; select: (a: Suggestion) => void }) {
  return (
    <div className="trio interests">
      {list.map((a) => (
        <button key={a.id} className="tile interest" onClick={() => select(a)}>
          <Cover id={a.id} />
          <div className="bar activityTitle">
            <div>
              <b>{a.title}</b>
              <small className="row">
                <Clock3 size={16} />
                {a.minutes} 分钟
              </small>
            </div>
            <span className="round">
              <ArrowRight size={20} />
            </span>
          </div>
        </button>
      ))}
    </div>
  )
}
export function ActivityFlow({
  item,
  close,
  rate,
}: {
  item: Suggestion
  close: () => void
  rate: (rating: Feedback['rating']) => void
}) {
  const [phase, setPhase] = useState<'intro' | 'doing' | 'finish'>('intro')
  const [deadline, setDeadline] = useState(0)
  const [left, setLeft] = useState(item.minutes * 60)
  useEffect(() => {
    if (!deadline) return
    const tick = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      setLeft(remaining)
      if (!remaining) {
        setDeadline(0)
        setPhase('finish')
      }
    }, 250)
    return () => window.clearInterval(tick)
  }, [deadline])
  function quit() {
    if (phase !== 'intro' && !confirm('结束本次活动且不保存反馈？')) return
    close()
  }
  return (
    <Dialog title={item.title} close={quit}>
      <Cover id={item.id} />
      {phase === 'finish' ? (
        <>
          <h3>这次体验怎么样？</h3>
          <p className="hint">你的选择会记录在「健康记录」里。</p>
          <div className="options ratings">
            {ratings.map((v, i) => (
              <button key={v} onClick={() => rate((i - 1) as Feedback['rating'])}>
                {v}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <p className="hint row">
            <Clock3 size={16} />
            {item.minutes} 分钟 · {item.category}
          </p>
          {phase === 'intro' ? (
            <p className="reason">
              <Sparkles size={18} />
              {item.reason}
            </p>
          ) : (
            <div className="timer">
              {String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}
            </div>
          )}
          <ol>
            {item.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {phase === 'intro' ? (
            <button
              className="primary full"
              onClick={() => {
                setDeadline(Date.now() + left * 1000)
                setPhase('doing')
              }}
            >
              <Play />
              开始活动
            </button>
          ) : (
            <div className="row two">
              <button
                className="secondary"
                onClick={() => setDeadline(deadline ? 0 : Date.now() + left * 1000)}
              >
                {deadline ? (
                  <>
                    <Pause />
                    暂停
                  </>
                ) : (
                  <>
                    <Play />
                    继续
                  </>
                )}
              </button>
              <button
                className="primary"
                onClick={() => {
                  setDeadline(0)
                  setPhase('finish')
                }}
              >
                <Check />
                完成并反馈
              </button>
            </div>
          )}
        </>
      )}
    </Dialog>
  )
}
