import { useEffect, useState, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  House,
  ScanHeart,
  Watch,
  ChartNoAxesColumn,
  Compass,
  ShieldCheck,
  Settings2,
  Settings as Cog,
  UserRound,
  ChevronDown,
  CalendarDays,
  ChevronRight,
  Plus,
  Sparkle,
  NotebookPen,
  CheckCircle2,
} from 'lucide-react'
import { analyze } from './engine'
import { blank, dateKey, now, ranked, type Profile, type Suggestion } from './model'
import { keys, MetricCard, type Key } from './Charts'
import { Dialog } from './Dialog'
import { Settings, Feelings, DayForm } from './Forms'
import { ActivityFlow, ActivityList } from './Explore'
import { AnalysisInfo, Records } from './Records'
import Safety from './Safety'
import './style.css'
import {
  currentSession,
  announceSession,
  type Session,
  makeWriter,
  RequestError,
  request,
} from './session'
import { SignIn, AccountDialog, BackupDialog, backup } from './Accounts'
import ImportData from './Import'
import Health from './Health'
import './accounts.css'

import { Insights } from './Insights'
import { explain, type Period } from './insight'
import './insights.css'
import { Tracking, TrackingNotice } from './Tracking'
import { snapshot, type FollowUp } from './followup'
import type { Entry } from './model'
import type { Report } from './insight'
import './tracking.css'
import { Landscape } from './HealthArt'
import { Atmosphere, embedded, Mark, productTitle, VisualProvider } from './Visuals'
import { JourneyApp, initialJourney } from './journey/JourneyApp'
import './mono.css'

const pages = [
  '今日概览',
  '健康记录',
  '活动探索',
  '安全守护',
  '我的档案',
  '状态分析',
  '模拟手表',
  '复测跟踪',
  '活动手记',
  '兴趣档案',
  '康复安排',
  '就诊摘要',
  '原因分析',
  '试用验证',
]
const icons = [House, ChartNoAxesColumn, Compass, ShieldCheck, UserRound, ScanHeart]
const paths = [
  'today',
  'records',
  'explore',
  'safety',
  'profile',
  'insights',
  'watch',
  'tracking',
  'journey',
  'interests',
  'care',
  'visit',
  'reasons',
  'study',
]
const pageFromURL = () => {
  const index = paths.indexOf(location.hash.slice(1).split('/')[0])
  return index === -1 || (embedded && index === 4) ? 8 : index
}
function demoData(): Profile {
  if (embedded) return blank('demo')
  try {
    const raw = localStorage.getItem('zhiwei.v4.demo')
    if (raw) return JSON.parse(raw)
  } catch {
    /* Browsing without storage still permits viewing the sample. */
  }
  return blank('demo')
}
type Overlay =
  'account' | 'import' | 'backup' | 'settings' | 'check' | 'manual' | 'analysis' | Suggestion | null
type Accepted = (s: Session | null, message: string) => void
function App({
  session,
  accepted,
  welcome,
}: {
  session: Session | null
  accepted: Accepted
  welcome: string
}) {
  const mode = session ? 'personal' : 'demo'
  const [p, setProfile] = useState(() => session?.profile ?? demoData())
  const [write] = useState(() => makeWriter(session, p, embedded))
  const initial = useMemo(() => initialJourney(!session, dateKey()), [session])
  const [page, setPage] = useState(pageFromURL)
  const [period, setPeriod] = useState<Period>(14)
  const [trackId, selectTrack] = useState<string>()
  const [metric, pick] = useState<Key>('rhr')
  const [date, setDate] = useState(dateKey())
  const [today, setToday] = useState(dateKey())
  const [minutes, setMinutes] = useState(10)
  const [overlay, show] = useState<Overlay>(null)
  const [message, notify] = useState(welcome)
  const [failure, fail] = useState<{ detail: string; draft?: Profile; stale: boolean } | null>(null)
  const pending = useRef(0)
  const [busy, setBusy] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  // Keep an inactive tab from showing a revoked account after password changes.
  useEffect(() => {
    if (!session) return
    let live = true
    async function checkUser() {
      if (document.hidden || pending.current) return
      try {
        const data = await request<{ userId: string | null }>('identity')
        if (live && data.userId !== session!.user.id) location.reload()
      } catch {
        // Temporary connection failures are handled on the next save.
      }
    }
    document.addEventListener('visibilitychange', checkUser)
    const timer = window.setInterval(checkUser, 60000)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', checkUser)
      clearInterval(timer)
    }
  }, [session])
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
    document.title = productTitle + ' · ' + pages[page]
  }, [page])
  useEffect(() => {
    const leaving = (e: BeforeUnloadEvent) => {
      if (pending.current) {
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('beforeunload', leaving)
    return () => window.removeEventListener('beforeunload', leaving)
  }, [])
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
  function edit(day: string) {
    setDate(day)
    show('manual')
  }
  async function persist(change: (v: Profile) => Profile, msg?: string) {
    let draft: Profile | undefined
    pending.current++
    setBusy(true)
    try {
      const result = await write((old) => {
        draft = change(old)
        return draft
      })
      setProfile(result)
      if (msg) {
        close()
        notify(msg)
      }
      return true
    } catch (e) {
      const err = e as Error
      if (e instanceof RequestError && (e.status === 401 || e.message.includes('登录账户已更改'))) {
        accepted(null, '登录状态已变化，请重新登录')
        return false
      }
      fail({
        detail: session ? err.message : '此浏览器无法保存演示记录，请检查存储设置。',
        draft,
        stale: e instanceof RequestError && e.status === 409,
      })
      return false
    } finally {
      pending.current--
      if (!pending.current) setBusy(false)
    }
  }
  async function update(patch: Partial<Profile>, msg: string) {
    return persist((old) => ({ ...old, ...patch }), msg)
  }
  function restore(value: Profile, msg: string) {
    void persist(() => value, msg)
  }
  function whileSaving(event: React.SyntheticEvent) {
    if (!pending.current || (event.target instanceof Element && event.target.closest('.safety'))) return
    event.preventDefault()
    event.stopPropagation()
  }
  function remove(key: 'days' | 'moods' | 'feedback', index: number) {
    const hasCopy = key === 'days' && p.followUps?.some((item) => item.day === p.days[index]?.date)
    if (
      confirm(
        hasCopy
          ? '确认删除当天的身体记录？复测跟踪中另存的首测快照仍会保留，可在跟踪页单独删除。'
          : '确认删除这条记录？相关分析和推荐将重新计算。',
      )
    )
      update({ [key]: p[key].filter((_, i) => i !== index) }, '记录已删除')
  }
  const tracking = p.followUps ?? []
  function openTrack(id?: string) {
    selectTrack(id)
    go(7)
  }
  async function begin(entry: Entry, report: Report) {
    const active = tracking.find((t) => t.day === entry.date && !t.closedAt)
    if (active) return openTrack(active.id)
    if (tracking.length >= 200) {
      notify('已达 200 项，请先备份并整理跟踪记录')
      return
    }
    const first = snapshot(entry, report)
    if (await update({ followUps: [first, ...tracking] }, '已保留首测记录和当时的基线'))
      openTrack(first.id)
  }
  const check = p.moods.findLast((item) => item.day === today)
  const state = check ? { mood: check.mood, energy: check.energy } : undefined
  const analysis = useMemo(() => analyze(p.days, check, period, today), [p.days, check, period, today])
  const overview = explain(analysis.report, state)
  const { options, learned } = ranked(
    p.personalize ? state : undefined,
    p.personalize ? p.feedback : [],
    page === 2 ? minutes : Infinity,
    p.personalize ? p.health?.interests : [],
  )
  const todayLabel = new Date(today + 'T12:00:00')
    .toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })
    .replace('星期', '　星期')
  return (
    <div
      className="appRoot"
      aria-busy={busy}
      onSubmitCapture={whileSaving}
      onClickCapture={whileSaving}
    >
      {page >= 8 ? (
        <JourneyApp
          key={page}
          tab={page - 8}
          data={p.journey ?? initial}
          name={p.name}
          today={today}
          demo={!session}
          personalize={p.personalize}
          account={() => (session ? show('account') : go(4))}
          settings={() => show('settings')}
          save={(journey, msg) => update({ journey }, msg)}
        />
      ) : (
        <>
          <header className="topbar" inert={signingIn}>
            <div className="shell bar">
              <button className="brand row" onClick={() => go(0)}>
                <Mark />
                奶蛙
              </button>
              <nav aria-label="主导航">
                {[0, 5, 1, 2, 3, 4]
                  .filter((i) => !embedded || i !== 4)
                  .map((i) => {
                    const name = pages[i]
                    const Icon = icons[i]
                    return (
                      <a
                        key={name}
                        className="row"
                        href={'#' + paths[i]}
                        aria-current={page === i || (i === 5 && page >= 5) ? 'page' : undefined}
                        aria-label={name}
                      >
                        <Icon size={20} />
                        <span>{name}</span>
                        <span className="navShort">
                          {['首页', '记录', '探索', '守护', '档案', '分析'][i]}
                        </span>
                      </a>
                    )
                  })}
              </nav>
              <div className="tools row">
                {!embedded && (
                  <button
                    disabled={busy}
                    className="mode row"
                    onClick={() => (session ? show('account') : go(4))}
                  >
                    {session ? <NotebookPen /> : <UserRound />}
                    {session ? (
                      <>
                        <span className="userLabel">{session.user.username}</span>
                        <ChevronDown size={16} />
                      </>
                    ) : (
                      '登录 / 注册'
                    )}
                  </button>
                )}
                <button className="iconButton" onClick={() => show('settings')} aria-label="偏好与数据">
                  <Cog size={23} />
                </button>
              </div>
            </div>
          </header>
          <div className="jt-return" inert={signingIn}>
            <div className="shell">
              <a href="#journey">‹　返回活动手记</a>
              <span>健康中心</span>
            </div>
          </div>
          <main className="shell">
            {session && (
              <div className="srOnly" role="status">
                {busy ? '保存中' : ''}
              </div>
            )}
            {page === 0 && (
              <>
                <section className="hero">
                  <Landscape />
                  <div className="date row">
                    <CalendarDays size={19} />
                    {todayLabel}
                    {!session && <span className="demoTag">演示数据</span>}
                  </div>
                  <h1>
                    你好，{p.name}
                    <span className="star" aria-hidden="true">
                      <Sparkle size={18} />
                      <Sparkle size={24} />
                    </span>
                  </h1>
                  <p>{overview.review ? overview.title + '。' : analysis.title + '。'}</p>
                  <div className="row heroButtons">
                    <button className="primary" onClick={() => show('check')}>
                      <Plus />
                      记录感受
                    </button>
                    <button className="secondary" onClick={() => go(5)}>
                      <Sparkle />
                      状态分析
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
                  {keys.slice(0, 3).map((k) => (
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
                <div className="insHome">
                  <button onClick={() => go(5)}>
                    <ScanHeart size={22} />
                    <span>
                      <b>{overview.title}</b>
                      <small>
                        个人基线 · 过去 {period} 天 · 已比较 {analysis.report.tested.length} 项
                      </small>
                    </span>
                    <ChevronRight size={17} />
                  </button>
                  <button onClick={() => go(6)}>
                    <Watch size={22} />
                    <span>
                      <b>模拟手表</b>
                      <small>体验 4 种实时数据流</small>
                    </span>
                    <ChevronRight size={17} />
                  </button>
                </div>
                <TrackingNotice items={tracking} open={openTrack} review={overview.review} />
                {session && !p.days.length && (
                  <div className="firstImport bar">
                    <div>
                      <b>从第一条记录开始</b>
                      <p>可以手动录入，也可导入 CSV 或恢复旧版个人备份。</p>
                    </div>
                    <button className="secondary" onClick={() => show('import')}>
                      导入数据
                      <ChevronRight />
                    </button>
                  </div>
                )}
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
                  {embedded
                    ? '独立演示，刷新后清空。'
                    : mode === 'demo'
                      ? '当前为演示档案，登录后可使用独立的个人档案。'
                      : '个人记录保存于本机数据库。'}{' '}
                  暂未连接穿戴设备。
                </footer>
              </>
            )}
            {page >= 5 && (
              <Insights
                begin={begin}
                tracking={
                  page === 7 ? (
                    <Tracking
                      profile={p}
                      demo={!session}
                      period={period}
                      today={today}
                      selected={trackId}
                      select={selectTrack}
                      begin={begin}
                      save={(items, msg) => update({ followUps: items }, msg)}
                    />
                  ) : undefined
                }
                watch={page === 6}
                profile={p}
                demo={!session}
                today={today}
                period={period}
                setPeriod={setPeriod}
                edit={edit}
                feel={() => show('check')}
                explore={() => {
                  setMinutes(5)
                  go(2)
                }}
              />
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
                ingest={session ? () => show('import') : undefined}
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
                clearEvents={() => {
                  if (confirm('清空此档案的所有演练记录？复测记录不受影响。'))
                    void update({ events: [] }, '演练记录已清空')
                }}
                onEvent={(title) => {
                  const time = now()
                  void persist((old) => ({
                    ...old,
                    events: [{ title, time }, ...old.events].slice(0, 100),
                  }))
                }}
              />
            )}
            {page === 4 &&
              (session ? (
                <Health profile={p} username={session.user.username} save={update} open={show} />
              ) : (
                <SignIn accepted={accepted} pending={signingIn} wait={setSigningIn} />
              ))}
          </main>
        </>
      )}
      {session && overlay === 'account' && (
        <AccountDialog session={session} accepted={accepted} close={close} />
      )}
      {session && overlay === 'import' && <ImportData profile={p} close={close} save={restore} />}
      {session && overlay === 'backup' && <BackupDialog profile={p} close={close} />}
      {failure && (
        <Dialog title="本次修改未保存" close={() => fail(null)}>
          <p>{failure.detail}</p>
          {session && failure.draft && (
            <button className="secondary full" onClick={() => backup(failure.draft!)}>
              导出本次修改的副本
            </button>
          )}
          {failure.stale ? (
            <button className="primary full" onClick={() => location.reload()}>
              刷新并读取最新档案
            </button>
          ) : (
            <button className="primary full" onClick={() => fail(null)}>
              知道了
            </button>
          )}
        </Dialog>
      )}
      {overlay === 'settings' && (
        <Settings
          mode={mode}
          profile={p}
          close={close}
          save={(v) => update(v, '设置已保存')}
          reset={() => restore(blank(mode), '档案已重置')}
          open={show}
          login={() => go(4)}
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
    </div>
  )
}
function Root() {
  const [current, setCurrent] = useState<{
    session: Session | null
    message: string
    version: number
  }>()
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    const changed = (e: StorageEvent) => {
      if (!embedded && e.key === 'zhiwei.sessionChanged') location.reload()
    }
    const showPage = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload()
    }
    window.addEventListener('storage', changed)
    window.addEventListener('pageshow', showPage)
    if (embedded) setCurrent({ session: null, message: '', version: 0 })
    else if (location.protocol === 'file:')
      setError('此版本需要本机数据库。请回到解压后的目录，双击「启动奶蛙.cmd」。')
    else
      currentSession()
        .then((session) => {
          if (alive) setCurrent({ session, message: '', version: 0 })
        })
        .catch((e) => setError(e.message))
    return () => {
      alive = false
      window.removeEventListener('storage', changed)
      window.removeEventListener('pageshow', showPage)
    }
  }, [])
  if (!current)
    return (
      <main className="shell loader">
        <h1>奶蛙</h1>
        <p>{error || '正在读取本机档案…'}</p>
        {error && location.protocol !== 'file:' && (
          <button className="primary" onClick={() => location.reload()}>
            重试
          </button>
        )}
      </main>
    )
  function accepted(session: Session | null, message: string) {
    announceSession()
    if (!session) location.hash = 'journey'
    setCurrent((old) => ({ session, message, version: (old?.version ?? 0) + 1 }))
    window.scrollTo(0, 0)
  }
  return (
    <App
      key={current.version}
      session={current.session}
      accepted={accepted}
      welcome={current.message}
    />
  )
}
createRoot(document.getElementById('root')!).render(
  <VisualProvider>
    <Atmosphere />
    <Root />
  </VisualProvider>,
)
