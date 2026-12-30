import { useMemo, useState } from 'react'
import { ArrowRight, RotateCcw, History, ArrowUpRight, Info, Undo2, BookOpenCheck } from 'lucide-react'
import { dateKey } from '../model'
import type { Episode, Journey, Reason } from './types'
import { independentTrial } from './trialData'
import { adjust, eligible, explicit, feedbackReport, observations, targets } from './adaptive'
import { freeze, isChange } from './attribution'
import './learning.css'

type Props = {
  data: Journey
  today: string
  demo: boolean
  personalize: boolean
  edit: (row: Episode) => void
  settings: () => void
  save: (j: Journey, message: string) => Promise<boolean>
}
const focus: Reason = '担心再痛'
type Reply = '有影响' | '没影响' | '不确定'
const options: Reply[] = ['有影响', '没影响', '不确定']
const percent = (num: number, den: number) => (den ? ((100 * num) / den).toFixed(1) + '%' : '—')

// An isolated feedback exercise, not an evaluation set. Make the prediction
// with the regular journal path before putting each answer into the history.
function exercise(today: string, answers: Reply[]) {
  const rows: Episode[] = []
  const initial = 20
  for (let i = 0; i <= initial + answers.length; i++) {
    const day = dateKey(i - 50, new Date(today + 'T12:00'))
    const stamp = (s: string) => new Date(day + 'T' + s).toISOString()
    const row: Episode = {
      id: 'practice-' + i,
      demo: true,
      day,
      start: '14:00',
      minutes: 40,
      activity: i < initial && i % 2 === 0 ? '摄影' : '篮球',
      outcome: '换方式',
      intent: '想参加',
      conflict: false,
      feeling: '未知',
      note: '',
      reasons: [],
      createdAt: stamp('09:00'),
      updatedAt: stamp('15:00'),
    }
    row.snapshot = freeze(row, rows, stamp('14:40'))
    if (i < initial + answers.length) {
      const reply = i < initial ? (i % 2 ? '有影响' : '没影响') : answers[i - initial]
      if (reply === '有影响') row.reasons = [focus]
      if (reply === '没影响') row.denied = [focus]
    }
    rows.push(row)
  }
  const next = rows.at(-1)!
  const snap = next.snapshot!
  const update = adjust(
    focus,
    observations(rows.slice(0, -1), focus),
    next.activity,
    snap.features!,
    snap.reference!.includes(focus),
  )
  return {
    update,
    next,
    last: rows.at(-2)!,
    past: rows.slice(0, -1).filter((r) => r.activity === '篮球'),
  }
}

function Practice({ today }: { today: string }) {
  const [answers, reply] = useState<Reply[]>([])
  const { next, last, past, update } = useMemo(() => exercise(today, answers), [today, answers])
  const was = !!last.snapshot?.hints.includes(focus)
  const suggest = !!next.snapshot?.hints.includes(focus)
  const answer = answers.at(-1)
  const result =
    answer === '不确定'
      ? '没有明确答案，不更新这项判断'
      : answer === '没影响'
        ? was
          ? '上次误报'
          : '上次正确未提示'
        : was
          ? '上次命中'
          : '上次漏报'
  return (
    <div className="cl-practice">
      <div className="cl-top">
        <h2>同一场景，反馈会怎样改变提示？</h2>
        <span>独立模拟</span>
      </div>
      <p>
        每次篮球都换了参与方式。模拟用户之前 10 次篮球都确认顾虑有影响，10
        次摄影都明确排除。试着连续三次选择“没影响”，观察下一次提示。
      </p>
      <div className="cl-board">
        <div className="cl-answers">
          <b>这次换方式，担心再痛有影响吗？</b>
          <div className="cl-opts">
            {options.map((o) => (
              <button
                key={o}
                className="jt-btn"
                disabled={answers.length >= 20}
                onClick={() => reply([...answers, o])}
              >
                {o}
              </button>
            ))}
          </div>
          <div className="cl-timeline" aria-label="最近十次篮球反馈">
            {past.slice(-10).map((e, i) => {
              const value = explicit(e, focus)
              return (
                <span
                  data-value={String(value)}
                  key={i}
                  title={value === undefined ? '不确定' : value ? '有影响' : '没影响'}
                >
                  {value === undefined ? '?' : value ? '有' : '无'}
                </span>
              )
            })}
          </div>
          <div className="cl-actions">
            <span>{answers.length} / 20 次模拟</span>
            <button disabled={!answers.length} onClick={() => reply(answers.slice(0, -1))}>
              <Undo2 size={15} />
              撤销一次
            </button>
            <button disabled={!answers.length} onClick={() => reply([])}>
              <RotateCcw size={15} />
              重置
            </button>
          </div>
        </div>
        <div className="cl-next" aria-live="polite">
          <small>{answer ? result : '篮球 · 换方式'}</small>
          <h3>{suggest ? '下次提示核对“担心再痛”' : '下次不主动提示“担心再痛”'}</h3>
          <p>
            {update.scope}中，{update.yes} 次有影响、{update.no} 次没影响。
            {update.rule === '近期变化'
              ? '这次优先参考连续一致的近期回答。'
              : suggest
                ? '仍需本人核实。'
                : '你仍可以主动补充这项原因。'}
          </p>
          <small>每次只模拟一次新活动，不会写入任何档案。</small>
        </div>
      </div>
    </div>
  )
}

export function Learning({ data, today, demo, personalize, edit, settings, save }: Props) {
  const [reason, select] = useState<Reason>(focus)
  const [limit, expand] = useState(6)
  const [busy, lock] = useState(false)
  const [independent, filter] = useState(false)
  const visible = data.episodes
    .filter((e) => !!e.demo === demo && e.day <= today && isChange(e))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const known = observations(visible, reason)
  const yes = known.filter((r) => r.positive).length
  const counts = feedbackReport(
    independent ? visible.filter((e) => independentTrial(e, data.study)) : visible,
    reason,
  )
  const { previous: a, current: b } = counts
  async function toggle(e: Episode) {
    lock(true)
    try {
      await save(
        {
          ...data,
          episodes: data.episodes.map((r) =>
            r.id === e.id ? { ...r, skipLearning: r.skipLearning ? undefined : true } : r,
          ),
        },
        e.skipLearning ? '已恢复这条手记的学习资格' : '已排除这条手记，原始内容保留',
      )
    } finally {
      lock(false)
    }
  }
  return (
    <div className="cl-page">
      {demo && <Practice today={today} />}
      <div className="cl-heading">
        <h2>
          <BookOpenCheck size={21} />
          {demo ? '演示手记' : '我的反馈'} · 持续学习
        </h2>
        <button className="jt-btn" onClick={settings}>
          {personalize ? '调整偏好' : '开启个性化'}
        </button>
      </div>
      {!personalize ? (
        <section className="jt-panel">
          <h2>已关闭个性化推荐</h2>
          <p>暂停新预测，不展示个人学习结果。仍可继续记录和更正手记。</p>
        </section>
      ) : (
        <>
          <div className="cl-items">
            {targets.map((t) => (
              <button
                key={t}
                aria-pressed={reason === t}
                onClick={() => {
                  select(t)
                  expand(6)
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="cl-columns">
            <section className="jt-panel">
              <div className="jt-title">
                <h2>{reason}</h2>
                <span>明确反馈 {known.length} 次</span>
              </div>
              <div className="cl-counts">
                <span>
                  确认有影响<b>{yes}</b>
                </span>
                <span>
                  明确排除<b>{known.length - yes}</b>
                </span>
              </div>
              <p>
                优先参考最近的反馈。相同活动和相似场景下多次确认会增加提示，多次排除则减少。没勾选的因素保持未知。
              </p>
              <div className="cl-metrics">
                <div className="jt-title">
                  <h2>同一记录，两版对照</h2>
                  <span>{counts.n} 次</span>
                </div>
                {!demo && (
                  <label className="jt-check">
                    <input
                      type="checkbox"
                      checked={independent}
                      onChange={(e) => filter(e.target.checked)}
                    />
                    只看提示前的独立试用反馈
                  </label>
                )}
                {counts.n ? (
                  <table>
                    <thead>
                      <tr>
                        <th>核对项</th>
                        <th>v0.8</th>
                        <th>v0.9</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th>误报 / 已排除</th>
                        {[a, b].map((m, i) => (
                          <td key={i}>
                            {m.fp} / {m.fp + m.tn}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <th>误报率</th>
                        {[a, b].map((m, i) => (
                          <td key={i}>{percent(m.fp, m.fp + m.tn)}</td>
                        ))}
                      </tr>
                      <tr>
                        <th>漏报 / 已确认</th>
                        {[a, b].map((m, i) => (
                          <td key={i}>
                            {m.fn} / {m.fn + m.tp}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <th>漏报率</th>
                        {[a, b].map((m, i) => (
                          <td key={i}>{percent(m.fn, m.fn + m.tp)}</td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                ) : (
                  <p>
                    还没有可对照的明确回答。新建活动并确认变化后，这里会比较两个版本在你回答前的提示。
                  </p>
                )}
                <small>
                  只统计在 v0.9
                  保存的首次候选，横线表示没有相应样本。更正答案只更新统计，原始预测不变。若只看独立试用反馈，改过答案的记录会退出对照。普通回答可能受到提示影响。
                </small>
              </div>
            </section>
            <section className="jt-panel">
              <div className="jt-title">
                <h2>
                  <History size={19} />
                  反馈记录
                </h2>
                <a href="#journey">
                  去记活动
                  <ArrowUpRight size={16} />
                </a>
              </div>
              <p>
                可补充遗漏的原因，也可排除整条记录。排除后不再用于后续原因判断与试用导出，仍保留在回顾和就诊摘要中。
              </p>
              {visible.slice(0, limit).map((e) => {
                const known = explicit(e, reason)
                const hinted = e.snapshot?.hints.includes(reason)
                const feedback = known === undefined ? '未回答' : known ? '有影响' : '没影响'
                const status = e.skipLearning
                  ? '已排除整条'
                  : !eligible(e)
                    ? '无首次预测'
                    : known === undefined
                      ? '不计分'
                      : known
                        ? hinted
                          ? '命中'
                          : '漏报'
                        : hinted
                          ? '误报'
                          : '正确未提示'
                return (
                  <div className="cl-entry" key={e.id}>
                    <div>
                      <b>
                        {e.activity} · {e.outcome}
                      </b>
                      <small>
                        {e.day}　{e.start}
                      </small>
                    </div>
                    <div>
                      <b data-miss={status === '误报' || status === '漏报'}>{status}</b>
                      <small>{feedback}</small>
                    </div>
                    <div>
                      <button onClick={() => edit(e)}>{known === undefined ? '补充' : '更正'}</button>
                      <button disabled={busy} onClick={() => void toggle(e)}>
                        {e.skipLearning ? '恢复学习' : '排除整条'}
                      </button>
                    </div>
                  </div>
                )
              })}
              {!visible.length && (
                <a href="#journey" className="jt-btn jt-main">
                  记录第一次活动变化
                  <ArrowRight size={16} />
                </a>
              )}
              {visible.length > limit && (
                <button className="jt-more" onClick={() => expand(limit + 8)}>
                  查看更多
                </button>
              )}
            </section>
          </div>
          <details className="jt-panel cl-help">
            <summary>
              <Info size={17} />
              哪些记录会影响下一次提示？
            </summary>
            <p>
              学习只使用当前档案。先冻结本次计划、参与变化和可用历史，再让你回答。已排除、重写计划、缺少首次快照或晚于预测时点更新的手记不进入本次训练。旧版有效反馈可以帮助学习，缺少同场对照时不参与版本比较。
            </p>
            <p>
              每项因素单独更新。每隔 12
              条明确回答，较早回答的权重减半。反馈很少时以原有提示为起点，重复明确否定可以抑制提示。只有本人最终勾选的原因进入摘要。建议和未选择的原因都不会自动写成答案。
            </p>
          </details>
        </>
      )}
      {!demo && (
        <details className="jt-panel cl-help">
          <summary>试试独立模拟</summary>
          <Practice today={today} />
        </details>
      )}
    </div>
  )
}
