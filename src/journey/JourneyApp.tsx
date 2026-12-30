import { useState } from 'react'
import {
  CalendarDays,
  Watch,
  Settings2,
  Plus,
  UserRound,
  ArrowUpRight,
  HeartPulse,
  ArrowRight,
  ChevronRight,
  Footprints,
  Camera,
  Music,
  BookOpen,
  ChevronDown,
  Leaf,
  Clock3,
  CalendarCheck2,
  Sparkles,
  NotebookPen,
  Filter,
} from 'lucide-react'
import { dateKey, now } from '../model'
import { Court } from './Court'
import type { Episode, Journey, Interest } from './types'
import { sampleJourney, summarize } from './logic'
import { Editor, fresh, WatchDemo, changed } from './Editor'
import { Detail, Interests, Visit } from './Panels'
import Care from './Care'
import './journey.css'
import { Reasons } from './Reasons'
import { freeze, isChange } from './attribution'
import './reasons.css'
import { Study } from './Study'
import './study.css'

function newSample(today: string) {
  const data = sampleJourney(today)
  const rows: Episode[] = []
  for (const e of data.episodes) {
    if (isChange(e)) {
      e.snapshot = freeze(e, rows, e.snapshot!.at)
      if (e.id === 'A3') {
        e.denied = ['当时不适']
        e.answers = { free: '不能' }
      }
      if (e.id === 'A4') e.answers = { onset: '之前或当时' }
      if (e.id === 'A5') {
        e.answers = { impact: '影响了选择', desire: '仍然想' }
        e.denied = ['当时不适']
      }
      if (e.id === 'A6') e.answers = { onset: '之前或当时' }
    }
    rows.push(e)
  }
  return data
}
export function initialJourney(demo: boolean, today: string): Journey {
  if (!demo) return { interests: [], episodes: [] }
  return {
    ...newSample(today),
    care: {
      task: '完成医生交代的康复任务',
      limits: '仅按已核对的计划执行，不自行加量或换动作',
      stop: '达到原计划的停止条件时暂停并联系医生核实',
      date: dateKey(1, new Date(today + 'T12:00')),
      slots: ['17:00', '20:00'],
      busy: ['17:00'],
      status: '待安排',
      feedback: '',
      updatedAt: now(),
    },
  }
}

type Props = {
  tab: number
  data: Journey
  name: string
  today: string
  demo: boolean
  personalize: boolean
  account: () => void
  settings: () => void
  save: (j: Journey, msg: string) => Promise<boolean>
}
const tabs = [
  ['journey', '活动手记'],
  ['interests', '兴趣档案'],
  ['care', '康复安排'],
  ['visit', '就诊摘要'],
  ['reasons', '原因分析'],
  ['study', '试用验证'],
]
const grades: Record<Episode['outcome'], [string, string]> = {
  照常: ['#277b65', '照常参与'],
  缩短: ['#d66441', '提前结束'],
  换方式: ['#7765ac', '换种方式'],
  没去: ['#b8771a', '没有参加'],
  待参加: ['#3675a0', '待参加'],
  未反馈: ['#788681', '待反馈'],
  未举行: ['#788681', '未举行'],
}
const fmt = (day: string) =>
  new Date(day + 'T12:00').toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })
function Mark() {
  return (
    <svg width="39" height="39" viewBox="0 0 42 42" aria-hidden="true">
      <rect width="42" height="42" rx="14" fill="#136657" />
      <path d="M18 31C6 29 5 13 10 12c8 0 12 9 8 19Z" fill="#cff0b5" />
      <path d="M21 31q10-2 13-13c-10-1-13 6-13 13" fill="#f9f9d8" />
      <circle cx="25" cy="11.5" r="5" fill="#ffb961" />
    </svg>
  )
}
export function Sport({ name }: { name: string }) {
  const Icon = /摄影|拍照/.test(name)
    ? Camera
    : /跑|步/.test(name)
      ? Footprints
      : /琴|音|歌/.test(name)
        ? Music
        : /阅读|书|写/.test(name)
          ? BookOpen
          : Leaf
  return (
    <span className={'jt-sport' + (name === '篮球' ? ' jt-ball' : '')}>
      {name === '篮球' ? (
        <svg viewBox="0 0 36 36" width="29" height="29" aria-hidden="true">
          <g transform="rotate(-25 18 18)" stroke="#a95429" strokeWidth="1.6" fill="none">
            <circle cx="18" cy="18" r="15" fill="#ffb463" />
            <path d="M3 18h30M18 3v30M8 7q12 12 0 22M28 7q-12 12 0 22" />
          </g>
        </svg>
      ) : (
        <Icon size={22} />
      )}
    </span>
  )
}

function Recap({ list, open }: { list: Episode[]; open: (item: Episode) => void }) {
  const { known, related, changed: n, results } = summarize(list)
  const sections: [string, number, string][] = [
    ['照常参与', results.照常, '#257b67'],
    ['提前结束', results.缩短, '#ef895d'],
    ['换种方式', results.换方式, '#9d90c7'],
    ['没有参加', results.没去, '#e7b557'],
  ]
  const pick = list.find((e) => e.pain && e.outcome === '缩短') ?? list.find((e) => changed(e.outcome))
  let angle = 0
  return (
    <section className="jt-panel jt-recap">
      <div className="jt-title">
        <h2>参与回顾</h2>
        <a href="#visit">
          就诊摘要
          <ArrowUpRight size={16} />
        </a>
      </div>
      <div className="jt-ringRow">
        <div className="jt-ring">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="50" stroke="#edf1ed" strokeWidth="13" fill="none" />
            {sections.map(([key, value, c]) => {
              const pos = angle,
                part = known ? (value / known) * 100 : 0
              angle += part
              return (
                <circle
                  key={key}
                  cx="60"
                  cy="60"
                  r="50"
                  fill="none"
                  stroke={c}
                  strokeWidth="13"
                  pathLength="100"
                  strokeDasharray={Math.max(0, part - (part < 100 ? 0.62 : 0)) + ' 100'}
                  strokeDashoffset={-pos}
                  transform="rotate(-90 60 60)"
                />
              )
            })}
          </svg>
          <div>
            <b>{known}</b>
            <span>已反馈</span>
          </div>
        </div>
        <div className="jt-legend">
          {sections.map(([text, n, c]) => (
            <div key={text}>
              <i style={{ background: c }} />
              {text}
              <strong>{n} 次</strong>
            </div>
          ))}
        </div>
      </div>
      <p className="jt-denom">
        另有 {results.未举行} 次未举行、{results.未反馈} 次待反馈、{results.待参加} 次待参加。
      </p>
      {pick ? (
        <button className="jt-insight" onClick={() => open(pick)}>
          <span>
            <Sparkles size={17} />
            回看计划变化
            <ChevronRight size={16} />
          </span>
          <div>
            {n} 次计划变化中，{related} 次提到不适或担心再痛。
            {pick.pain && '查看' + pick.pain.site + '不适时的记录。'}
          </div>
        </button>
      ) : (
        <div className="jt-tip">记录实际参与情况后，才能对比不同场次。未反馈不会算成缺席。</div>
      )}
    </section>
  )
}

function Journal({
  data,
  today,
  name,
  demo,
  edit,
  watch,
  detail,
  reset,
}: Props & {
  edit: (e: Episode) => void
  watch: () => void
  detail: (e: Episode) => void
  reset: () => void
}) {
  const [filter, choose] = useState('全部')
  const [sport, pick] = useState('')
  const [limit, expand] = useState(10)
  const all = [...data.episodes].sort(
    (a, b) =>
      (b.day + b.start).localeCompare(a.day + a.start) || b.createdAt.localeCompare(a.createdAt),
  )
  const list = all.filter((e) => !sport || e.activity === sport)
  const rows = list.filter(
    (e) =>
      filter === '全部' ||
      (filter === '计划变化'
        ? changed(e.outcome)
        : filter === '有不适'
          ? e.feeling === '不适'
          : filter === '待反馈'
            ? e.outcome === '未反馈'
            : e.outcome === '待参加'),
  )
  const stats = summarize(all)
  const focus = data.interests.find((i) => i.wish === '还想参加')
  const hour = new Date().getHours()
  const greeting = hour < 6 ? '夜深了' : hour < 12 ? '上午好' : hour < 18 ? '下午好' : '晚上好'
  const plan = data.care
  const make = () => edit(fresh(today, sport || focus?.name || '', demo))
  return (
    <>
      <div className="jt-banner">
        <Court />
        <div className="jt-copy">
          <div>
            <CalendarDays size={16} />
            {fmt(today).replace('星期', ' 星期')}
            {demo && <span>演示档案</span>}
          </div>
          <h1>
            {greeting}，{name}
          </h1>
          <p>
            {stats.total
              ? '共记录 ' + stats.total + ' 次活动安排，' + stats.known + ' 次已有反馈。'
              : '从一件你想做的事开始，记下计划和真实感受。'}
          </p>
          <div className="jt-buttons">
            <button className="jt-btn jt-main" onClick={make}>
              <Plus />
              记录活动
            </button>
            <a href="#reasons" className="jt-btn jt-analysis">
              <Sparkles />
              原因分析
            </a>
            <button className="jt-btn" onClick={watch}>
              <Watch />
              模拟手表
            </button>
          </div>
        </div>
      </div>
      <div className="jt-layout">
        <section className="jt-panel jt-list">
          <div className="jt-title">
            <h2>
              活动手记 <span>{rows.length}</span>
            </h2>
            <label className="jt-filter">
              <Filter size={15} />
              <select
                value={sport}
                aria-label="按活动筛选"
                onChange={(e) => {
                  pick(e.target.value)
                  choose('全部')
                  expand(10)
                }}
              >
                <option value="">全部活动</option>
                {[...new Set(all.map((e) => e.activity))].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
          </div>
          <div className="jt-tabs">
            {['全部', '计划变化', '有不适', '待反馈', '待参加'].map((f) => (
              <button
                key={f}
                aria-pressed={filter === f}
                onClick={() => {
                  choose(f)
                  expand(10)
                }}
              >
                {f}
              </button>
            ))}
          </div>
          {rows.slice(0, limit).map((e) => {
            const [color, title] = grades[e.outcome]
            const [date, week] = fmt(e.day).split('星期')
            return (
              <button key={e.id} className="jt-row" onClick={() => detail(e)}>
                <span className="jt-day">
                  <b>{date}</b>
                  <small>
                    周{week} · {e.start}
                  </small>
                </span>
                <Sport name={e.activity} />
                <span className="jt-desc">
                  <strong>
                    {e.activity}
                    <span style={{ color, background: color + '12' }}>{title}</span>
                  </strong>
                  <small>
                    {e.reasons.length
                      ? e.reasons.join(' · ')
                      : e.outcome === '未反馈'
                        ? '活动已举行，等你补充感受'
                        : e.note || '计划 ' + e.minutes + ' 分钟'}
                  </small>
                </span>
                <span className="jt-end">
                  {e.outcome === '待参加' || e.outcome === '未反馈' ? (
                    <em>{e.outcome === '待参加' ? '更新进展' : '补反馈'}</em>
                  ) : e.actual != null && e.actual > 0 ? (
                    <>
                      <Clock3 size={15} />
                      {e.actual} 分钟
                    </>
                  ) : null}
                  <ChevronRight size={17} />
                </span>
              </button>
            )
          })}
          {rows.length > limit && (
            <button className="jt-more" onClick={() => expand(limit + 10)}>
              查看更多 <ChevronDown size={16} />
            </button>
          )}
          {!rows.length && (
            <div className="jt-empty">
              <NotebookPen />
              <b>{all.length ? '暂时没有符合筛选条件的手记' : '还没有活动手记'}</b>
              <button className="jt-btn" onClick={make}>
                <Plus />
                记录活动
              </button>
            </div>
          )}
        </section>
        <aside>
          <Recap list={list} open={detail} />
          <section className="jt-panel jt-side">
            <div className="jt-title">
              <h2>我的下一步</h2>
            </div>
            <a href="#interests">
              <span>
                <Leaf />
              </span>
              <div>
                <b>{focus ? focus.name + ' · 还想参加' : '探索我的兴趣'}</b>
                <small>{focus?.goal || '说说你最想保留的体验'}</small>
              </div>
              <ChevronRight />
            </a>
            <a href="#care">
              <span>
                <CalendarCheck2 />
              </span>
              <div>
                <b>康复安排{plan ? ' · ' + plan.status : ''}</b>
                <small>
                  {plan ? plan.date + '　' + (plan.selected ?? '查看时段') : '转录已和医生核对的任务'}
                </small>
              </div>
              <ChevronRight />
            </a>
          </section>
          {demo && (
            <div className="jt-sample">
              当前为模拟数据，仅保存在此浏览器。<button onClick={reset}>重置示例</button>
            </div>
          )}
        </aside>
      </div>
    </>
  )
}

export function JourneyApp(props: Props) {
  const { tab, save, data, demo, account, settings, name, today, personalize } = props
  const [editing, edit] = useState<Episode>()
  const [selected, detail] = useState<Episode>()
  const [wrist, watch] = useState(false)
  const [creating, create] = useState<Interest>()
  const close = () => {
    edit(undefined)
    detail(undefined)
    watch(false)
    create(undefined)
  }
  async function store(item: Episode) {
    const prev = data.episodes.some((e) => e.id === item.id)
    const episodes = prev
      ? data.episodes.map((e) => (e.id === item.id ? item : e))
      : [item, ...data.episodes]
    return save(
      { ...data, episodes },
      item.outcome === '待参加' ? '计划已保存' : '手记已保存，回顾已更新',
    )
  }
  async function remove(item: Episode) {
    if (!confirm('删除本次活动及其不适和反馈记录？参与回顾会重新统计。')) return
    if (await save({ ...data, episodes: data.episodes.filter((e) => e.id !== item.id) }, '手记已删除'))
      close()
  }
  return (
    <div className="jt">
      <header className="jt-header">
        <div className="jt-shell">
          <a href="#journey" className="jt-brand">
            <Mark />
            知痛<span>·</span>拾趣
          </a>
          <div role="navigation" aria-label="活动导航" className="jt-nav">
            {[0, 4, 1, 2, 3, 5].map((i) => {
              const [path, text] = tabs[i]
              return (
                <a key={path} href={'#' + path} aria-current={tab === i ? 'page' : undefined}>
                  {text}
                </a>
              )
            })}
          </div>
          <div className="jt-tools">
            <a href="#today" aria-label="健康中心">
              <HeartPulse />
              <span>健康中心</span>
            </a>
            <button onClick={settings} aria-label="偏好与数据">
              <Settings2 />
            </button>
            <button onClick={account}>
              <UserRound />
              <span>{demo ? '登录 / 注册' : name}</span>
            </button>
          </div>
        </div>
      </header>
      <main className="jt-shell">
        {tab === 0 ? (
          <Journal
            {...props}
            edit={edit}
            watch={() => watch(true)}
            detail={detail}
            reset={() => {
              if (confirm('恢复七次篮球安排、兴趣档案和康复示例？只替换本模块的演示内容。'))
                void save(initialJourney(true, today), '演示案例已恢复')
            }}
          />
        ) : (
          <>
            <div className="jt-page">
              <h1>{tabs[tab][1]}</h1>
              {demo && <span>演示档案</span>}
            </div>
            {tab === 5 ? (
              <Study {...props} />
            ) : tab === 4 ? (
              <Reasons {...props} edit={edit} open={detail} />
            ) : tab === 1 ? (
              <Interests {...props} edit={edit} creating={creating} create={create} />
            ) : tab === 2 ? (
              <Care
                plan={data.care}
                today={today}
                demo={demo}
                save={(care, msg) => save({ ...data, care }, msg)}
              />
            ) : (
              <Visit data={data} demo={demo} today={today} />
            )}
          </>
        )}
        <div className="jt-foot">
          {demo ? '演示模式 · 登录后可建立独立档案' : '个人档案 · 保存在本机'}
          　/　手表为模拟操作　/　仅供记录和沟通，不作诊断
        </div>
      </main>
      {selected && (
        <Detail
          item={selected}
          data={data}
          close={close}
          personalize={personalize}
          edit={(e) => {
            detail(undefined)
            edit(e)
          }}
          remove={remove}
        />
      )}
      {editing && (
        <Editor
          item={editing}
          demo={demo}
          data={data}
          today={today}
          personalize={personalize}
          submit={store}
          close={close}
        />
      )}
      {wrist && (
        <WatchDemo
          today={today}
          personal={!demo}
          close={close}
          draft={fresh(today, data.interests[0]?.name || '篮球', true)}
          select={(e) => {
            watch(false)
            edit(e)
          }}
        />
      )}
    </div>
  )
}
