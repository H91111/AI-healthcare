import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  House,
  ChartNoAxesColumn,
  Compass,
  ShieldCheck,
  Settings2,
  Settings as Cog,
  Watch,
  ChevronDown,
  CalendarDays,
  ChevronRight,
  Plus,
  Sparkle,
  NotebookPen,
  CheckCircle2,
} from 'lucide-react'
import { analyze } from './engine'
import {
  blank,
  dateKey,
  load,
  now,
  ranked,
  storeKey,
  type Mode,
  type Profile,
  type Suggestion,
} from './model'
import { keys, MetricCard, type Key } from './Charts'
import { Dialog } from './Dialog'
import { Settings, Feelings, DayForm, Modes } from './Forms'
import { ActivityFlow, ActivityList } from './Explore'
import { AnalysisInfo, Records } from './Records'
import Safety from './Safety'
import './style.css'

const pages = ['今日概览', '健康记录', '活动探索', '安全守护']
const icons = [House, ChartNoAxesColumn, Compass, ShieldCheck]
const paths = ['today', 'records', 'explore', 'safety']
const pageFromURL = () => Math.max(0, paths.indexOf(location.hash.slice(1)))
const getMode = (): Mode => {
  try {
    return localStorage.getItem('zhiwei.mode') === 'personal' ? 'personal' : 'demo'
  } catch {
    return 'demo'
  }
}
type Overlay = 'modes' | 'settings' | 'check' | 'manual' | 'analysis' | Suggestion | null
function App() {
  const [mode, switchMode] = useState<Mode>(getMode)
  const [p, setProfile] = useState(() => load(mode))
  const [page, setPage] = useState(pageFromURL)
  const [metric, pick] = useState<Key>('rhr')
  const [date, setDate] = useState(dateKey())
  const [today, setToday] = useState(dateKey())
  const [minutes, setMinutes] = useState(10)
  const [overlay, show] = useState<Overlay>(null)
  const [message, notify] = useState('')
  const [ephemeral, setEphemeral] = useState(false)
  useEffect(() => {
    const sync = () => {
      setPage(pageFromURL())
      show(null)
      window.scrollTo(0, 0)
    }
    const tick = window.setInterval(() => setToday(dateKey()), 15000)
    window.addEventListener('hashchange', sync)
    return () => {
      clearInterval(tick)
      window.removeEventListener('hashchange', sync)
    }
  }, [])
  useEffect(() => {
    document.title = '知微守护 · ' + pages[page]
  }, [page])
  useEffect(() => {
    try {
      localStorage.setItem(storeKey(mode), JSON.stringify(p))
      localStorage.setItem('zhiwei.mode', mode)
    } catch {
      setEphemeral(true)
    }
  }, [p, mode])
  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => notify(''), 2600)
    return () => clearTimeout(t)
  }, [message])
  function close() {
    show(null)
  }
  function go(n: number) {
    close()
    if (page !== n) location.hash = paths[n]
    else window.scrollTo(0, 0)
  }
  function changeMode(m: Mode) {
    if (m !== mode) {
      switchMode(m)
      setProfile(load(m))
      setMinutes(10)
      notify(m === 'demo' ? '已切换到演示模式' : '已切换到个人模式')
    }
    close()
  }
  function edit(day: string) {
    setDate(day)
    show('manual')
  }
  function update(patch: Partial<Profile>, msg: string) {
    setProfile((old) => ({ ...old, ...patch }))
    close()
    notify(msg)
  }
  function remove(key: 'days' | 'moods' | 'feedback', index: number) {
    if (confirm('确认删除这条记录？相关分析和推荐将重新计算。'))
      update({ [key]: p[key].filter((_, i) => i !== index) }, '记录已删除')
  }
  const check = p.moods.findLast((item) => item.day === today)
  const state = check ? { mood: check.mood, energy: check.energy } : undefined
  const current = p.days.find((day) => day.date === today)
  const analysis = analyze([...p.days.filter((d) => d.date < today), current ?? { date: today }], state)
  const { options, learned } = ranked(
    p.personalize ? state : undefined,
    p.personalize ? p.feedback : [],
    page === 2 ? minutes : Infinity,
  )
  const todayLabel = new Date(today + 'T12:00:00')
    .toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })
    .replace('星期', '　星期')
  return (
    <>
      <header className="topbar">
        <div className="shell bar">
          <button className="brand row" onClick={() => go(0)}>
            <svg viewBox="0 0 46 42" width="40" aria-hidden="true">
              <defs>
                <linearGradient id="violet" x1="0" x2=".8" y1="0" y2="1">
                  <stop stopColor="#ae7dff" />
                  <stop offset="1" stopColor="#7141eb" />
                </linearGradient>
              </defs>
              <path d="M23 40 4 22C-9 7 12-8 23 6 35-8 55 7 42 22Z" fill="url(#violet)" />
              <path
                d="M1 20h12l4 5 5-15 5 20 4-10h14"
                fill="none"
                stroke="#fff"
                strokeWidth="2.35"
                strokeLinejoin="round"
              />
            </svg>
            知微守护
          </button>
          <nav aria-label="主导航">
            {pages.map((name, i) => {
              const Icon = icons[i]
              return (
                <a
                  key={name}
                  className="row"
                  href={'#' + paths[i]}
                  aria-current={page === i ? 'page' : undefined}
                >
                  <Icon size={20} />
                  {name}
                </a>
              )
            })}
          </nav>
          <div className="tools row">
            <button className="mode row" onClick={() => show('modes')}>
              {mode === 'demo' ? <Watch /> : <NotebookPen />}
              {mode === 'demo' ? '演示模式' : '个人模式'}
              <ChevronDown size={16} />
            </button>
            <button className="iconButton" onClick={() => show('settings')} aria-label="偏好与数据">
              <Cog size={23} />
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {ephemeral && <p role="alert">此浏览器无法持久保存记录。离开页面前可在设置中导出。</p>}
        {page === 0 && (
          <>
            <section className="hero">
              <div className="date row">
                <CalendarDays size={19} />
                {todayLabel}
              </div>
              <h1>
                你好，{p.name}
                <span className="star" aria-hidden="true">
                  <Sparkle size={18} />
                  <Sparkle size={24} />
                </span>
              </h1>
              <p>{analysis.changes.length ? '今天有数据变化，看看状态解读。' : analysis.title + '。'}</p>
              <div className="row heroButtons">
                <button className="primary" onClick={() => show('check')}>
                  <Plus />
                  记录感受
                </button>
                <button className="secondary" onClick={() => show('analysis')}>
                  <Sparkle />
                  状态解读
                </button>
              </div>
            </section>
            <div className="bar section">
              <h2>
                身体数据 <span>近 7 天</span>
              </h2>
              <button onClick={() => go(1)}>
                全部记录
                <ChevronRight />
              </button>
            </div>
            <div className="trio">
              {keys.map((k) => (
                <MetricCard
                  key={k}
                  k={k}
                  m={analysis.metrics[k]}
                  days={p.days}
                  onClick={() => {
                    pick(k)
                    if (analysis.metrics[k].value == null) edit(today)
                    else go(1)
                  }}
                />
              ))}
            </div>
            <div className="bar section">
              <h2>{p.personalize ? '为你推荐' : '兴趣活动'}</h2>
              <button
                onClick={() => {
                  setMinutes(10)
                  go(2)
                }}
              >
                探索全部
                <ChevronRight />
              </button>
            </div>
            <ActivityList list={options.slice(0, 3)} select={show} />
            <footer>
              {mode === 'demo'
                ? '演示档案含模拟数据，可切换至个人模式独立记录。'
                : '个人记录仅存储在本机浏览器中。'}{' '}
              暂未连接穿戴设备。
            </footer>
          </>
        )}
        {page === 1 && (
          <Records
            profile={p}
            an={analysis}
            metric={metric}
            pick={pick}
            edit={edit}
            feel={() => show('check')}
            remove={remove}
          />
        )}
        {page === 2 && (
          <>
            <div className="bar pageTitle">
              <h1>活动探索</h1>
              <button className="secondary" onClick={() => show('analysis')}>
                <Settings2 />
                推荐依据
              </button>
            </div>
            <p className="hint">
              {p.personalize
                ? learned
                  ? '已结合你在不同状态下的反馈调整顺序。'
                  : '选一件想做的小事，记录体验后再来看看推荐的变化。'
                : '个性化推荐已关闭。'}
            </p>
            <div className="row chips">
              {[10, 3, 5].map((n) => (
                <button key={n} aria-pressed={minutes === n} onClick={() => setMinutes(n)}>
                  {n === 10 ? '全部活动' : n + ' 分钟以内'}
                </button>
              ))}
            </div>
            <ActivityList list={options} select={show} />
          </>
        )}
        {page === 3 && (
          <Safety
            key={mode}
            events={p.events}
            autoEscalate={p.auto}
            onEvent={(title) =>
              setProfile((old) => ({
                ...old,
                events: [{ title, time: now() }, ...old.events].slice(0, 100),
              }))
            }
          />
        )}
      </main>
      {overlay === 'modes' && <Modes mode={mode} switchMode={changeMode} close={close} />}
      {overlay === 'settings' && (
        <Settings
          mode={mode}
          profile={p}
          close={close}
          save={(v) => update(v, '设置已保存')}
          reset={() => {
            update(blank(mode), '档案已重置')
            go(0)
          }}
        />
      )}
      {overlay === 'check' && (
        <Feelings
          close={close}
          previous={state}
          save={(entry) =>
            update(
              { moods: [...p.moods, entry] },
              p.personalize ? '感受已记录，推荐已更新' : '感受已记录',
            )
          }
        />
      )}
      {overlay === 'manual' && (
        <DayForm
          days={p.days}
          initial={date}
          close={close}
          save={(entry) =>
            update(
              {
                days: [...p.days.filter((d) => d.date !== entry.date), entry].sort((a, b) =>
                  a.date.localeCompare(b.date),
                ),
              },
              '身体数据已保存',
            )
          }
        />
      )}
      {overlay === 'analysis' && (
        <Dialog title="状态解读" close={close}>
          <AnalysisInfo
            p={p}
            an={analysis}
            learned={learned}
            go={() => go(1)}
            feel={() => show('check')}
          />
        </Dialog>
      )}
      {overlay && typeof overlay === 'object' && (
        <ActivityFlow
          item={overlay}
          close={close}
          rate={(rating) =>
            update(
              {
                feedback: [
                  ...p.feedback,
                  { rating, activityId: overlay.id, time: now(), context: state },
                ],
              },
              p.personalize ? '已记录反馈，推荐顺序已重新计算' : '已记录反馈',
            )
          }
        />
      )}
      {message && (
        <div className="toast row" role="status">
          <CheckCircle2 size={18} />
          {message}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
