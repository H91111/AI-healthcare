import { useState, useRef, type FormEvent } from 'react'
import { ChevronRight, ChevronLeft, Watch, CircleHelp } from 'lucide-react'
import { Dialog } from '../Dialog'
import { now } from '../model'
import { outcomes, wishes, type Episode, type Journey, type Outcome } from './types'
import { freeze, samePlan } from './attribution'
import { AnswerPanel } from './AnswerPanel'
import { reviseDraft, TrialCapture } from './TrialCapture'

export const clock = (d = new Date()) =>
  [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':')
export const known = (o: Outcome) => !['待参加', '未举行', '未反馈'].includes(o)
export const changed = (o: Outcome) => known(o) && o !== '照常'

export function fresh(day: string, activity: string, demo: boolean): Episode {
  return {
    id: crypto.randomUUID(),
    day,
    activity,
    start: clock(),
    minutes: 30,
    outcome: '待参加',
    intent: '不确定',
    conflict: false,
    feeling: '未知',
    reasons: [],
    note: '',
    createdAt: now(),
    updatedAt: now(),
    ...(demo ? { demo: true as const } : {}),
  }
}
type EditorProps = {
  item: Episode
  data: Journey
  close: () => void
  submit: (e: Episode) => Promise<boolean>
  today: string
  personalize: boolean
  demo: boolean
}

type Step = 1 | 'trial' | 2

export function Editor({ item, data, close, submit, today, personalize, demo }: EditorProps) {
  const [draft, set] = useState(item)
  const [err, warn] = useState('')
  const [step, go] = useState<Step>(1)
  const previous = data.episodes.find((v) => v.id === item.id)
  const top = useRef<HTMLFormElement>(null)
  const priorDraft = useRef<Episode | undefined>(undefined)
  const seenFeedback = useRef(false)
  const study = !demo && !item.demo && personalize && !data.study?.paused ? data.study : undefined
  const patch = (changes: Partial<Episode>) => {
    set((s) => reviseDraft(s, changes))
    warn('')
  }
  const { outcome: o, pain, feeling, reasons: chosen } = draft
  function to(n: Step) {
    if (n === 2) seenFeedback.current = true
    go(n)
    warn('')
    top.current?.closest('dialog')?.scrollTo(0, 0)
  }
  const updatePain = (changes: Partial<NonNullable<Episode['pain']>>) => {
    if (pain) patch({ pain: { ...pain, ...changes } })
  }
  async function send(event: FormEvent) {
    event.preventDefault()
    if (step === 'trial') return
    const activity = draft.activity.trim()
    if (!activity) return warn('请填写一项活动。')
    if (!previous && data.episodes.length >= 1000)
      return warn('已有 1000 条手记，请先导出备份并整理记录。')
    if (!Number.isFinite(Date.parse(draft.day + 'T' + draft.start)) || draft.day < '2000-01-01')
      return warn('请检查活动日期和开始时间。')
    if (
      !['待参加', '没去', '未举行'].includes(o) &&
      Date.parse(draft.day + 'T' + draft.start) > Date.now()
    )
      return warn('活动尚未开始，请选择“待参加”或更正时间。')
    const base = { ...draft, activity }
    if (step === 1 && known(o)) {
      // Pausing suggestions must not destroy an existing prediction on a note edit.
      const snapshot =
        personalize && changed(o)
          ? freeze(base, data.episodes, now(), priorDraft.current)
          : previous && samePlan(previous, base)
            ? previous.snapshot
            : undefined
      if (snapshot) priorDraft.current = { ...base, snapshot }
      patch({ ...base, snapshot })
      const independent =
        study &&
        snapshot?.first &&
        !seenFeedback.current &&
        !base.skipLearning &&
        !base.trial &&
        (!previous || previous.outcome === '待参加') &&
        Date.parse(base.createdAt) >= Date.parse(study.startedAt)
      to(independent ? 'trial' : 2)
      return
    }
    if (
      known(o) &&
      feeling === '不适' &&
      (!pain?.site.trim() || new Date(draft.day + 'T' + pain.at).getTime() > Date.now())
    )
      return warn('请填写不适部位，并检查发生时刻不能晚于现在。')
    if (o === '缩短' && draft.actual != null && draft.actual >= draft.minutes)
      return warn('缩短后的时长应少于计划时长。')
    const saved: Episode = {
      ...base,
      ...(!changed(o)
        ? {
            denied: undefined,
            primary: undefined,
            unsure: undefined,
            answers: undefined,
            snapshot: undefined,
          }
        : {}),
      updatedAt: now(),
      note: draft.note.trim(),
      actual: o === '没去' ? 0 : known(o) ? draft.actual : undefined,
      ...(!known(o)
        ? {
            feeling: '未知' as const,
            pain: undefined,
            reasons: [],
            joy: undefined,
            again: undefined,
            snapshot: undefined,
          }
        : {
            pain: pain && { ...pain, site: pain.site.trim(), detail: pain.detail.trim() },
            reasons: changed(o) ? chosen : [],
          }),
    }
    if (await submit(saved)) close()
  }
  return (
    <Dialog
      title={
        step === 'trial'
          ? '试用反馈 · 先听你说'
          : (previous ? '编辑活动' : '记录活动') + (step === 2 ? ' · 感受与反馈' : '')
      }
      close={close}
    >
      <form ref={top} className="jt-form" onSubmit={send}>
        {step === 'trial' ? (
          <TrialCapture
            activity={draft.activity}
            outcome={o}
            finish={(yes, no) => {
              if (study) {
                patch({
                  trial: { studyId: study.id, yes, no, at: now() },
                  reasons: yes,
                  denied: no,
                })
              }
              to(2)
            }}
          />
        ) : step === 1 ? (
          <>
            <label>
              活动名称
              <input
                name="activity"
                required
                maxLength={18}
                value={draft.activity}
                placeholder="例如篮球、弹吉他、摄影"
                onChange={(e) => patch({ activity: e.target.value })}
              />
            </label>
            {!!data.interests.length && (
              <div className="jt-picks">
                {data.interests.map((i) => (
                  <button
                    type="button"
                    key={i.name}
                    aria-pressed={draft.activity === i.name}
                    onClick={() => patch({ activity: i.name })}
                  >
                    {i.name}
                  </button>
                ))}
              </div>
            )}
            <div className="jt-grid">
              <label>
                活动日期
                <input
                  name="day"
                  type="date"
                  required
                  value={draft.day}
                  min="2000-01-01"
                  max="2099-12-31"
                  onChange={(e) => patch({ day: e.target.value })}
                />
              </label>
              <label>
                开始时间
                <input
                  name="start"
                  type="time"
                  required
                  value={draft.start}
                  onChange={(e) => patch({ start: e.target.value })}
                />
              </label>
            </div>
            <div className="jt-grid">
              <label>
                计划时长（分钟）
                <input
                  required
                  key={draft.id}
                  defaultValue={draft.minutes}
                  type="number"
                  name="minutes"
                  min="1"
                  max="1440"
                  onChange={(e) => patch({ minutes: Number(e.target.value) })}
                />
              </label>
              <label>
                原本想参加吗
                <select
                  name="intent"
                  value={draft.intent}
                  onChange={(e) => patch({ intent: e.target.value as Episode['intent'] })}
                >
                  {['想参加', '不确定', '不想参加'].map((i) => (
                    <option key={i}>{i}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="jt-check">
              <input
                type="checkbox"
                name="conflict"
                checked={draft.conflict}
                onChange={(e) => patch({ conflict: e.target.checked })}
              />
              已知与课程或其他日程冲突
            </label>
            <div>
              <strong>这次的参与情况</strong>
              <div className="jt-picks jt-outcomes">
                {outcomes.map((out) => (
                  <button
                    type="button"
                    key={out}
                    aria-pressed={o === out}
                    onClick={() =>
                      patch({ outcome: out, actual: out === o ? draft.actual : undefined })
                    }
                  >
                    {out}
                  </button>
                ))}
              </div>
            </div>
            {!known(o) && (
              <label>
                备注（选填）
                <textarea
                  maxLength={250}
                  rows={2}
                  placeholder={o === '待参加' ? '想做什么？希望和谁一起？' : '例如活动因场馆关闭而取消'}
                  value={draft.note}
                  onChange={(e) => patch({ note: e.target.value })}
                />
              </label>
            )}
            {previous && known(previous.outcome) && !known(o) && (
              <small>改为此状态后，原来的身体感受、原因与体验评分会清除。</small>
            )}
          </>
        ) : (
          <>
            <div className="jt-editMeta">
              <b>
                {draft.activity} · {o}
              </b>
              <span>
                {draft.day}　{draft.start}
              </span>
            </div>
            {o !== '没去' && (
              <label>
                实际参与时长（分钟）
                <input
                  name="actual"
                  type="number"
                  placeholder="不清楚可以留空"
                  min={0}
                  max={o === '缩短' ? draft.minutes - 1 : 1440}
                  defaultValue={draft.actual}
                  onChange={(e) =>
                    patch({ actual: e.target.value === '' ? undefined : +e.target.value })
                  }
                />
              </label>
            )}
            <div>
              <strong>当时身体感觉如何？</strong>
              <div className="jt-picks">
                {(['未知', '无不适', '不适'] as const).map((f) => (
                  <button
                    type="button"
                    key={f}
                    aria-pressed={feeling === f}
                    onClick={() =>
                      patch({
                        feeling: f,
                        primary:
                          f === '无不适' && draft.primary === '当时不适' ? undefined : draft.primary,
                        answers:
                          f === '无不适' && draft.answers?.onset === '之前或当时'
                            ? { ...draft.answers, onset: undefined }
                            : draft.answers,
                        pain:
                          f === '不适'
                            ? (pain ?? { site: '', at: draft.start, detail: '', source: '手动' })
                            : undefined,
                        reasons: f === '无不适' ? chosen.filter((r) => r !== '当时不适') : chosen,
                      })
                    }
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            {pain && (
              <div className="jt-inset">
                <div className="jt-grid">
                  <label>
                    部位
                    <input
                      name="site"
                      required
                      maxLength={24}
                      value={pain.site}
                      placeholder="如右膝"
                      onChange={(e) => updatePain({ site: e.target.value })}
                    />
                  </label>
                  <label>
                    不适时间
                    <input
                      type="time"
                      name="painAt"
                      required
                      value={pain.at}
                      max={draft.day === today ? clock() : undefined}
                      onChange={(e) => updatePain({ at: e.target.value, source: '手动' })}
                    />
                  </label>
                </div>
                <label>
                  疼痛程度（0 无痛，10 最痛）
                  <input
                    name="intensity"
                    type="number"
                    min={0}
                    max={10}
                    placeholder="选填"
                    value={pain.intensity ?? ''}
                    onChange={(e) =>
                      updatePain({ intensity: e.target.value === '' ? undefined : +e.target.value })
                    }
                  />
                </label>
                <label>
                  不适详情（选填）
                  <textarea
                    rows={2}
                    value={pain.detail}
                    maxLength={250}
                    onChange={(e) => updatePain({ detail: e.target.value })}
                    placeholder="持续多久、当时在做什么、伴随症状及如何缓解"
                  />
                </label>
              </div>
            )}
            <label>
              {changed(o) ? '当时发生了什么？' : '这次的感受'}
              <textarea
                name="note"
                rows={2}
                maxLength={250}
                value={draft.note}
                placeholder="可以用自己的话说，也可跳过"
                onChange={(e) => patch({ note: e.target.value })}
              />
            </label>
            {changed(o) && <AnswerPanel row={draft} patch={patch} personalize={personalize} />}
            <div className="jt-grid">
              <label>
                快乐程度
                <select
                  name="joy"
                  value={draft.joy ?? ''}
                  onChange={(e) => patch({ joy: e.target.value ? +e.target.value : undefined })}
                >
                  <option value="">跳过</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} 分{n === 1 ? ' · 很低' : n === 5 ? ' · 很高' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                下次还想参加吗
                <select
                  name="again"
                  value={draft.again ?? ''}
                  onChange={(e) => patch({ again: (e.target.value || undefined) as Episode['again'] })}
                >
                  <option value="">跳过</option>
                  {wishes.map((w) => (
                    <option key={w}>{w}</option>
                  ))}
                </select>
              </label>
            </div>
            <small>单次意愿只作为反馈，不会自动改写长期兴趣。</small>
          </>
        )}
        {step === 2 && personalize && changed(o) && (
          <label className="jt-check">
            <input
              type="checkbox"
              checked={!!draft.skipLearning}
              onChange={(e) => patch({ skipLearning: e.target.checked ? true : undefined })}
            />
            仅留作手记，不用于后续原因学习和试用导出
          </label>
        )}
        {draft.trial && !draft.skipLearning && (
          <small role="status">
            {draft.trial.invalid
              ? '计划或原因已更正，本次独立反馈已排除，手记仍可保存。'
              : draft.trial.yes.length + draft.trial.no.length
                ? '已保留独立反馈。可以更正计划和原因，更正后本次将退出试用验证。'
                : '这次没有独立答案，仅保存手记，不计入试用验证。'}
          </small>
        )}
        {err && <div role="alert">{err}</div>}
        {step !== 'trial' && (
          <div className="jt-buttons">
            {step === 2 && (
              <button type="button" className="jt-btn" onClick={() => to(1)}>
                <ChevronLeft />
                上一步
              </button>
            )}
            <button className="jt-btn jt-main" type="submit">
              {step === 1 && known(o) ? (
                <>
                  下一步
                  <ChevronRight />
                </>
              ) : o === '待参加' ? (
                '保存计划'
              ) : (
                '保存记录'
              )}
            </button>
          </div>
        )}
      </form>
    </Dialog>
  )
}

export function WatchDemo({
  today,
  close,
  select,
  personal,
  draft,
}: {
  today: string
  close: () => void
  select: (e: Episode) => void
  personal: boolean
  draft: Episode
}) {
  const [mark, stamp] = useState('')
  return (
    <Dialog title="模拟手表" close={close}>
      <div className="jt-form">
        <div className="jt-watch">
          <Watch size={23} />
          <strong>{draft.activity} · 体验中</strong>
          <b>{mark || clock()}</b>
          {mark ? (
            <>
              <span>已标记不适时间</span>
              <button onClick={() => stamp('')}>撤销标记</button>
            </>
          ) : (
            <button onClick={() => stamp(clock())}>记不适</button>
          )}
        </div>
        <div className="jt-help">
          <CircleHelp size={17} />
          {personal
            ? '仅体验腕上打点。模拟数据不会写入个人档案。'
            : '模拟操作只写入演示档案。标记后可在手机上补充部位和感受。'}
        </div>
        {!personal && (
          <button
            className="jt-btn jt-main"
            disabled={!mark}
            onClick={() => {
              const start = new Date(
                Math.max(Date.parse(today + 'T00:00'), Date.parse(today + 'T' + mark) - 20 * 60000),
              )
              const elapsed = Math.round((Date.parse(today + 'T' + mark) - start.getTime()) / 60000)
              select({
                ...draft,
                day: today,
                start: clock(start),
                minutes: 50,
                actual: elapsed,
                outcome: '缩短',
                feeling: '不适',
                pain: { at: mark, site: '', detail: '', source: '模拟手表' },
              })
            }}
          >
            模拟提前结束，补充记录
          </button>
        )}
      </div>
    </Dialog>
  )
}
