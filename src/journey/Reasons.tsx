import { useMemo, useState } from 'react'
import {
  ChevronRight,
  ChevronDown,
  Sparkles,
  ArrowRight,
  CircleHelp,
  ClipboardPenLine,
  FlaskConical,
  CalendarRange,
  History,
  RefreshCcw,
  Check,
  Info,
} from 'lucide-react'
import { stamp } from '../model'
import { Learning } from './Learning'
import type { Episode, Journey, Reason } from './types'
import { reasons } from './types'
import {
  comparePeriod,
  confirmations,
  freeze,
  isChange,
  reportAgreement,
  review,
  questions,
} from './attribution'
import {
  personalModel,
  syntheticHistory,
  MIN_LABELS,
  MIN_PER_CLASS,
  CANDIDATE_CUTOFF,
} from './personalModel'
import { readNote } from './language'
import { worryExplanation } from './worry'
import { matches } from './logic'

const colors: Record<Reason, string> = {
  当时不适: '#222222',
  担心再痛: '#585858',
  时间冲突: '#373737',
  兴趣变化: '#737373',
  场地或同伴: '#888888',
  情绪或精力: '#4b4b4b',
  其他: '#9a9a9a',
}
const byTime = (a: Episode, b: Episode) =>
  (b.day + b.start).localeCompare(a.day + a.start) || b.createdAt.localeCompare(a.createdAt)
export function SnapshotCard({ row: e }: { row: Episode }) {
  const snap = e.snapshot
  if (!snap) return null
  return (
    <details className="ra-details">
      <summary>查看确认前的{snap.learned?.length ? '模型与规则' : '规则'}线索</summary>
      <p>
        {snap.hints.length
          ? '当时待核实的因素有' + snap.hints.join('、') + '。'
          : '没有足够的候选线索。'}
      </p>
      {snap.evidence?.map((s, i) => (
        <p key={i}>{s}</p>
      ))}
      <small>
        {stamp(snap.at)} ·{' '}
        {snap.policy === 'adaptive-v3'
          ? 'v0.9 持续学习'
          : snap.policy === 'precision-v2'
            ? 'v0.8 分组验证'
            : '旧版线索'}{' '}
        · {snap.first === false ? '编辑后复盘' : '历史快照'}
        。候选不计入就诊摘要。
      </small>
    </details>
  )
}

function Factors({ row }: { row: Episode }) {
  const { factors } = review(row)
  return (
    <div className="ra-factors">
      {factors.map((f) => (
        <div key={f.reason} className="ra-factor">
          <div>
            <b>{f.reason}</b>
            <span data-state={f.state}>{f.state}</span>
          </div>
          {f.forIt.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
          {f.against.map((s, i) => (
            <p className="ra-against" key={i}>
              {s}
            </p>
          ))}
          {f.ambiguous && <p className="ra-against">线索不一致或表达不确定，以本人核对为准。</p>}
          {!f.forIt.length && !f.against.length && !f.ambiguous && <p>来自本人手动标记。</p>}
        </div>
      ))}
      {!factors.length && <p>还没有能区分原因的线索，暂时保留未知。</p>}
    </div>
  )
}

function ReadBack({
  item: e,
  rows,
  edit,
  open,
  personalize,
}: {
  item: Episode
  rows: Episode[]
  personalize: boolean
  edit: (v: Episode) => void
  open: (v: Episode) => void
}) {
  const pair = personalize ? matches(e, rows)[0] : null
  const { hints = [], learned = [] } = e.snapshot ?? {}
  const extra = e.reasons.filter((r) => !hints.includes(r))
  const recall = Object.entries(e.answers ?? {})
    .filter(([, v]) => !!v)
    .map(
      ([k, v]) =>
        (({
          onset: '不适出现时间',
          free: '能否腾出时间',
          worry: '有无顾虑（旧版）',
          impact: '顾虑对选择的影响',
          desire: '条件合适还想参加吗',
        })[k] ?? '') +
        ' · ' +
        v,
    )
  const ruledOut = hints.filter((r) => e.denied?.includes(r))
  return (
    <div className="ra-detail">
      <div className="ra-between">
        <strong>
          {e.activity} · {e.outcome}
        </strong>
        <small>
          {e.day}　{e.start}
        </small>
      </div>
      {e.note && <div className="jt-quote">“{e.note}”</div>}
      <div className="ra-phase">
        {personalize && (
          <div>
            <span>1</span>
            <div>
              <b>询问前的线索</b>
              <p>
                {!e.snapshot
                  ? '没有当时的快照，不补猜过去的判断。'
                  : hints.length
                    ? hints.join('、')
                    : '证据不足，先听本人描述。'}
              </p>
              {e.snapshot && (
                <small>
                  {learned.length ? '规则和个人模型参与判断' : '仅使用规则'} ·{' '}
                  {e.snapshot.first === false ? '编辑后复盘' : stamp(e.snapshot.at)}
                </small>
              )}
              {e.snapshot?.evidence?.map((line, i) => (
                <small key={i}>{line}</small>
              ))}
            </div>
          </div>
        )}
        {personalize && (
          <div>
            <span>2</span>
            <div>
              <b>结合描述核对</b>
              {recall.map((s) => (
                <small key={s}>{s}</small>
              ))}
              <Factors row={e} />
            </div>
          </div>
        )}
        <div>
          <span>
            <Check size={14} />
          </span>
          <div>
            <b>本人反馈</b>
            <p>{confirmations(e)}</p>
            {!!e.denied?.length && <small>你明确排除了{e.denied.join('、')}。</small>}
            {personalize && e.snapshot && extra.length > 0 && (
              <small>这次补充了系统没想到的因素 · {extra.join('、')}</small>
            )}
            {personalize && ruledOut.length > 0 && (
              <small>已纠正最初的猜测 · {ruledOut.join('、')}</small>
            )}
          </div>
        </div>
      </div>
      {pair && (
        <div className="ra-match">
          <History size={16} />
          <div>
            条件接近的一次的无不适记录在 {pair.episode.day}，
            {pair.episode.actual != null ? '参与了 ' + pair.episode.actual + ' 分钟' : '未填写时长'}
            。仅用来对照经历。
          </div>
        </div>
      )}
      <div className="jt-buttons">
        <button className="jt-btn jt-main" onClick={() => edit(e)}>
          <ClipboardPenLine />
          核对原因
        </button>
        <button className="jt-btn" onClick={() => open(e)}>
          查看手记
          <ChevronRight />
        </button>
      </div>
    </div>
  )
}

const scenarios = [
  ['混合因素', '赶实验，也确实膝盖不舒服，两个都影响了。'],
  ['担心再痛', '现在不疼，就是怕再疼，我还是想打球。'],
  ['有顾虑没影响', '我担心再疼，但这没影响我的决定。没去是因为考试。'],
  ['别人担心', '教练担心我再疼，我自己只是没时间。'],
  ['事后才疼', '决定不去之后才疼，之前要赶实验。'],
  ['兴趣变化', '我不再喜欢篮球了，最近更喜欢摄影。'],
  ['暂时未知', '我也说不清是为什么。'],
]
function Sandbox({ today }: { today: string }) {
  const [note, setNote] = useState(scenarios[0][1])
  const [conflict, setConflict] = useState(true)
  const [kind, setKind] = useState<Episode['outcome']>('没去')
  const [intent, choose] = useState<Episode['intent']>('想参加')
  const [trained, setTrained] = useState(false)
  const session = useMemo(() => {
    const rows = syntheticHistory(today)
    const row = rows.pop()!
    const sample: Episode = {
      ...row,
      activity: '篮球',
      intent,
      conflict,
      outcome: kind,
      actual: undefined,
      feeling: '未知',
      pain: undefined,
      note: '',
      reasons: [],
      denied: undefined,
      primary: undefined,
      joy: undefined,
      again: undefined,
      snapshot: undefined,
      answers: undefined,
    }
    const history = trained ? rows : []
    const at = row.snapshot!.at
    sample.snapshot = freeze(sample, history, at)
    return { sample, model: trained ? personalModel(sample, history, at) : null, count: history.length }
  }, [today, intent, kind, conflict, trained])
  const test = { ...session.sample, note }
  const { ask } = review(test)
  const words = readNote(note)
  const found = reasons.filter((r) => words.support[r])
  const denied = reasons.filter((r) => words.against[r])
  const hints = test.snapshot?.hints ?? []
  return (
    <div className="ra-layout ra-lab">
      <section className="jt-panel">
        <div className="ra-between">
          <h2>同一场球，换个说法</h2>
          <em>独立模拟</em>
        </div>
        <p className="ra-muted">修改输入后即时重算。这里不会读取或保存你的手记。</p>
        <div className="jt-form">
          <div className="jt-grid">
            <label>
              参与结果
              <select value={kind} onChange={(e) => setKind(e.target.value as Episode['outcome'])}>
                {['没去', '缩短', '换方式'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              原本意愿
              <select value={intent} onChange={(e) => choose(e.target.value as Episode['intent'])}>
                {['想参加', '不确定', '不想参加'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="jt-check">
            <input type="checkbox" checked={conflict} onChange={(e) => setConflict(e.target.checked)} />
            日程上有时间重叠
          </label>
          <label className="jt-check">
            <input type="checkbox" checked={trained} onChange={(e) => setTrained(e.target.checked)} />
            加入 95 条合成历史，试用个人模型
          </label>
          <div>
            <b>换一种描述</b>
            <div className="jt-picks">
              {scenarios.map(([title, t]) => (
                <button key={title} aria-pressed={note === t} onClick={() => setNote(t)}>
                  {title}
                </button>
              ))}
            </div>
          </div>
          <label>
            也可以自己写
            <textarea maxLength={250} rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="jt-tip">
            试着只修改这段话。询问前的候选应当保持不变，文字线索和要追问的问题会跟着变。
          </div>
        </div>
      </section>
      <section className="jt-panel ra-output">
        <h2>系统如何区分</h2>
        <div className="ra-box">
          <h3>确认前 · {trained ? '个人模型与规则' : '规则'}</h3>
          <p data-testid="prior">{hints.join('、') || '线索不足，不猜原因'}</p>
          <small>
            只看当前安排、参与结果和当时已有的历史记录。{trained ? '仅用于测试，不代表真人表现。' : ''}
          </small>
          {session.model && (
            <details className="ra-details">
              <summary>查看模型计算</summary>
              <small>
                以下为 v0.8 对照。顾虑按组验证，其他项以 {CANDIDATE_CUTOFF} 为追加阈值。v0.9
                再结合近期反馈调整。分数不代表真实概率。
              </small>
              {reasons.map((r) => {
                const v = session.model?.labels[r]
                return (
                  v && (
                    <div key={r} className="ra-score">
                      <b>{r}</b>
                      <small>
                        {v.positive} 正 / {v.negative} 负
                      </small>
                      <b>
                        {r === '担心再痛'
                          ? session.model?.worry?.suggest
                            ? '待核实'
                            : '未提示'
                          : v.score.toFixed(3)}
                      </b>
                    </div>
                  )
                )
              })}
              {session.model.worry && <p>{worryExplanation(session.model.worry)}</p>}
              <p>v0.9 更新后　{hints.join('、') || '未提示'}</p>
            </details>
          )}
        </div>
        <h3>读完描述后</h3>
        <p className="ra-signal" data-testid="parsed">
          {found.length ? '值得确认 · ' + found.join('、') : '未识别出明确的支持线索'}
        </p>
        {!!denied.length && <p className="ra-muted">反向线索 · {denied.join('、')}</p>}
        <Factors row={test} />
        <h3>接下来可以问</h3>
        <div className="ra-match">
          <CircleHelp size={17} />
          <div>
            {ask.length
              ? ask.map((k) => <p key={k}>{questions[k].text}</p>)
              : '这次有哪些事影响了你的安排？'}
          </div>
        </div>
        <small>没有本人确认，这些线索全部保留为待核实。</small>
      </section>
    </div>
  )
}

type Props = {
  data: Journey
  today: string
  demo: boolean
  personalize: boolean
  edit: (e: Episode) => void
  open: (e: Episode) => void
  save: (j: Journey, msg: string) => Promise<boolean>
  settings: () => void
}
export function Reasons({ data, today, demo, personalize, edit, open, settings, save }: Props) {
  const journal = data.episodes.filter((e) => !!e.demo === demo && e.day <= today)
  const initial = journal.find((e) => '#reasons/' + encodeURIComponent(e.id) === location.hash)
  const [id, setId] = useState(initial?.id)
  const [activity, filter] = useState(initial?.activity || '')
  const [days, period] = useState(initial ? 0 : 30)
  const [panel, show] = useState(location.hash === '#reasons/learning' ? 'learn' : 'review')
  const lab = panel === 'lab',
    learn = panel === 'learn'
  function switchPanel(next: string) {
    show(next)
    window.history.replaceState(null, '', next === 'learn' ? '#reasons/learning' : '#reasons')
  }
  const [factor, pick] = useState('')
  const [limit, setLimit] = useState(6)
  const all = journal.filter((e) => !activity || e.activity === activity)
  const overview = comparePeriod(all, today, days || 50000)
  const { prior, current, evidence } = overview
  const entries = evidence.changed
    .filter(
      (e) => !factor || (factor === '未知' ? !e.reasons.length : e.reasons.includes(factor as Reason)),
    )
    .sort(byTime)
  const selected = entries.find((e) => e.id === id) ?? entries[0]
  const position = entries.findIndex((e) => e === selected)
  const agreement = reportAgreement(overview.period)
  const rejected = agreement.falseAlarm
  const answered = agreement.hit + rejected
  const reset = () => {
    setLimit(6)
    pick('')
    setId(undefined)
  }
  return (
    <div className="ra-root">
      <div className="ra-bar">
        <div className="jt-page">
          <h1>原因分析</h1>
          {demo && <span>演示档案</span>}
        </div>
        <div className="ra-mode">
          <button aria-pressed={!lab && !learn} onClick={() => switchPanel('review')}>
            <History />
            我的回顾
          </button>
          <button aria-pressed={learn} onClick={() => switchPanel('learn')}>
            <RefreshCcw />
            持续学习
          </button>
          <button aria-pressed={lab} onClick={() => switchPanel('lab')}>
            <FlaskConical />
            模拟推演
          </button>
        </div>
        {!lab && !learn && (
          <div className="ra-selects">
            <select
              aria-label="分析活动"
              value={activity}
              onChange={(e) => {
                reset()
                filter(e.target.value)
              }}
            >
              <option value="">全部活动</option>
              {[
                ...new Set([...journal.map((t) => t.activity), ...data.interests.map((t) => t.name)]),
              ].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
            <select
              aria-label="回顾范围"
              value={days}
              onChange={(e) => {
                reset()
                period(+e.target.value)
              }}
            >
              {[7, 14, 30, 90, 0].map((d) => (
                <option key={d} value={d}>
                  {d ? '近 ' + d + ' 天' : '全部日期'}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {learn ? (
        <Learning {...{ data, edit, save, demo, personalize, settings, today }} />
      ) : lab ? (
        <Sandbox today={today} />
      ) : (
        <>
          {!personalize && (
            <div className="ra-match">
              <Info size={17} />
              已关闭个性化分析，仅汇总本人确认的结果。<button onClick={settings}>调整偏好</button>
            </div>
          )}
          <div className="ra-layout">
            <div className="ra-left">
              <section className="jt-panel ra-summary">
                <div className="ra-between">
                  <h2>哪些事改变了计划？</h2>
                  <em>{evidence.changed.length} 次变化</em>
                </div>
                <p>
                  {current.known} 次有反馈的活动里，{current.results.照常} 次照常，{current.changed}{' '}
                  次改变了计划{evidence.mixed > 0 ? '，其中 ' + evidence.mixed + ' 次有多个原因' : ''}。
                </p>
                {evidence.top.length > 0 && (
                  <div className="ra-breakdown">
                    {current.related > 0 ? (
                      <>
                        本人提到不适或担心再痛的有 <b>{current.related} 次</b>，其中{' '}
                        {
                          evidence.changed.filter(
                            (e) =>
                              (e.reasons.includes('当时不适') || e.reasons.includes('担心再痛')) &&
                              e.reasons.includes('时间冲突'),
                          ).length
                        }{' '}
                        次也有时间冲突。
                      </>
                    ) : (
                      '目前没有明确反馈将计划变化与不适或担忧联系起来。'
                    )}
                    {evidence.changed.some((e) => e.again === '还想参加') && (
                      <>
                        有 {evidence.changed.filter((e) => e.again === '还想参加').length}{' '}
                        次改变计划后仍想参加。
                      </>
                    )}
                  </div>
                )}
                <div className="ra-bars">
                  {evidence.top.map((r) => (
                    <button
                      key={r}
                      aria-pressed={factor === r}
                      onClick={() => {
                        pick(factor === r ? '' : r)
                        setId(undefined)
                        setLimit(6)
                      }}
                    >
                      <span>{r}</span>
                      <span className="ra-track">
                        <i
                          style={{
                            background: colors[r],
                            width: (100 * evidence.counts[r]) / evidence.changed.length + '%',
                          }}
                        />
                      </span>
                      <strong>{evidence.counts[r]} 次</strong>
                    </button>
                  ))}
                  {!evidence.top.length && (
                    <div className="ra-match">
                      还没有明确确认的原因。可从活动手记中补充，或先试试模拟推演。
                    </div>
                  )}
                </div>
                <small>
                  分母为 {current.changed} 次计划变化，每次可选多个原因。点击条形图查看对应记录。
                </small>
                <button
                  className="ra-unknown"
                  aria-pressed={factor === '未知'}
                  onClick={() => {
                    pick(factor === '未知' ? '' : '未知')
                    setId(undefined)
                  }}
                >
                  说不清 {evidence.uncertain} 次 · 待确认 {evidence.unanswered} 次{' '}
                  <ChevronRight size={15} />
                </button>
              </section>
              <section className="jt-panel ra-entries">
                <div className="ra-between">
                  <h2>{factor ? (factor === '未知' ? '未确认的变化' : factor) : '变化记录'}</h2>
                  {factor && <button onClick={reset}>清除筛选</button>}
                </div>
                {entries.slice(0, Math.max(limit, position + 1)).map((e) => (
                  <button
                    className="ra-item"
                    key={e.id}
                    aria-pressed={e.id === selected?.id}
                    onClick={() => {
                      setId(e.id)
                      if (innerWidth < 801)
                        requestAnimationFrame(() =>
                          document
                            .getElementById('ra-evidence')
                            ?.scrollIntoView({ behavior: 'smooth' }),
                        )
                    }}
                  >
                    <span>
                      {e.day.slice(5)}
                      <small>{e.start}</small>
                    </span>
                    <div>
                      <b>
                        {e.activity} · {e.outcome}
                      </b>
                      <small>{confirmations(e)}</small>
                    </div>
                    <ChevronRight size={18} />
                  </button>
                ))}
                {!entries.length && <p className="ra-muted">这个范围没有符合条件的变化记录。</p>}
                {entries.length > Math.max(limit, position + 1) && (
                  <button
                    className="jt-more"
                    onClick={() => setLimit(Math.max(limit, position + 1) + 10)}
                  >
                    更多记录
                    <ChevronDown size={15} />
                  </button>
                )}
              </section>
              <section className="jt-panel ra-opportunity">
                <h2>参与机会变少了吗？</h2>
                <p>{days ? overview.verdict : '已记录的活动机会'}</p>
                <div className="ra-period">
                  <span>范围</span>
                  <span>举行</span>
                  <span>照常</span>
                  <span>待反馈</span>
                </div>
                {[current, ...(days ? [prior] : [])].map((v, i) => (
                  <div key={i} className="ra-period">
                    <b>{days ? (i ? '此前 ' : '近 ') + days + ' 天' : '全部'}</b>
                    <b>{v.held}</b>
                    <b>{v.results.照常}</b>
                    <b>{v.results.未反馈}</b>
                  </div>
                ))}
                <small>
                  本期另有 {current.results.未举行} 次未举行，待参加的安排单列。
                  {days ? overview.detail : ''}
                </small>
                {all.length > 0 && current.total === 0 && (
                  <a className="jt-link" href="#interests">
                    最近没有计划，还想参与吗？
                    <ArrowRight size={15} />
                  </a>
                )}
              </section>
            </div>
            <div className="ra-right">
              <section className="jt-panel" id="ra-evidence">
                <div className="ra-between">
                  <h2>这次为什么改了计划？</h2>
                  <Sparkles size={21} color="#151515" />
                </div>
                {selected ? (
                  <ReadBack
                    item={selected}
                    rows={journal}
                    personalize={personalize}
                    edit={edit}
                    open={open}
                  />
                ) : (
                  <div className="jt-empty">
                    <CalendarRange />
                    <b>暂无可回看的变化</b>
                    <a className="jt-btn" href="#journey">
                      回到活动手记
                    </a>
                  </div>
                )}
              </section>
              {personalize && (
                <details className="jt-panel ra-audit">
                  <summary>个人模型和本次回顾的核对结果</summary>
                  <p>
                    每个原因独立学习。至少 {MIN_LABELS} 次有效回答，有影响、没影响各至少 {MIN_PER_CLASS}{' '}
                    次才学习新的正向提示。连续排除也能减少误报。过去有过不适不会直接触发担心再痛。未回答的因素不计为否定。
                  </p>
                  <p>
                    筛选范围内有 {agreement.n} 条新版首次快照。候选中得到明确答复的有 {answered}{' '}
                    项，其中确认 {agreement.hit} 项、排除 {rejected} 项。另有 {agreement.unknown}{' '}
                    项未得到明确答复。
                  </p>
                  <p>
                    本人另补充了 {agreement.miss}{' '}
                    项未被预先提到的因素。按原因逐项核对，包含规则和模型的共同输出，不能据此确定病因。
                  </p>
                  <small>
                    模型在本机按当前档案重算。删除历史记录后，不再用它训练后续模型。已保存的历史判断不会被改写。
                  </small>
                </details>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
