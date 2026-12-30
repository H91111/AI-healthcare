import { useEffect, useState, type FormEvent } from 'react'
import {
  CalendarCheck2,
  Check,
  CirclePause,
  Clock3,
  FilePenLine,
  NotebookPen,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { Dialog } from '../Dialog'
import { applyCareAction, canChoose, canFinish, localMinute, type CareAction } from './careSchedule'
import type { CarePlan } from './types'
import './care.css'

type Props = {
  plan?: CarePlan
  save: (value: CarePlan | undefined, message: string) => Promise<boolean>
  demo: boolean
  today: string
}

function Transcribe({
  plan,
  today,
  save,
  close,
  demo,
  replace,
}: Props & { close: () => void; replace: boolean }) {
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = (field: string) => String(form.get(field) ?? '').trim()
    const task = value('task'),
      limits = value('limits'),
      stop = value('stop')
    const date = value('date')
    const slots = [value('first'), value('second')].filter(Boolean).sort()
    if (!task || !limits || !stop) return setError('请填写原任务、限制和停止条件。')
    if (slots.length === 2 && slots[0] === slots[1]) return setError('两个开始时间不能相同。')
    if (slots.every((t) => date + 'T' + t < localMinute()))
      return setError('当天的这些时段都已过，请核对原计划。')
    const busy = date === plan?.date ? plan.busy.filter((t) => slots.includes(t)) : []
    const paused = plan?.status === '已暂停'
    const saved = await save(
      {
        task,
        limits,
        stop,
        date,
        slots,
        busy,
        status: paused ? '已暂停' : '待安排',
        feedback: plan?.feedback ?? '',
        updatedAt: new Date().toISOString(),
      },
      '已保存转录内容',
    )
    if (saved) close()
  }
  return (
    <Dialog title={replace ? '替换本次任务' : plan ? '编辑转录内容' : '记录康复任务'} close={close}>
      <form className="jc-form" onSubmit={submit}>
        <p>
          {demo ? '仅供模拟演示，' : ''}
          按医生已确认的内容填写一次任务。缺少时段或停止条件时，请先向医生核实。
        </p>
        <label className="field">
          任务原文
          <textarea name="task" required maxLength={250} rows={2} defaultValue={plan?.task} />
        </label>
        <label className="field">
          活动限制
          <textarea name="limits" required maxLength={250} rows={2} defaultValue={plan?.limits} />
        </label>
        <label className="field">
          停止条件
          <textarea name="stop" required maxLength={250} rows={2} defaultValue={plan?.stop} />
        </label>
        <label className="field">
          适用日期
          <input
            type="date"
            name="date"
            required
            min={today}
            max="9999-12-31"
            defaultValue={plan?.date ?? today}
          />
        </label>
        <div className="jc-times">
          <label className="field">
            允许开始时间
            <input type="time" name="first" required defaultValue={plan?.slots[0]} />
          </label>
          <label className="field">
            备选时间（选填）
            <input type="time" name="second" defaultValue={plan?.slots[1]} />
          </label>
        </div>
        {plan?.selected && <p className="hint">保存修改会取消原来的时段选择。请重新核对安排。</p>}
        {replace && (
          <label className="jc-verify">
            <input type="checkbox" required />
            这里只保留一项任务。我确认用新任务替换当前任务及其反馈。
          </label>
        )}
        <label className="jc-verify">
          <input type="checkbox" required />
          {demo ? '我已核对模拟任务的内容和时段' : '我已按医生确认的计划核对以上内容'}
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="jc-btn jc-main" type="submit">
          {replace ? '确认替换' : '保存任务'}
        </button>
      </form>
    </Dialog>
  )
}

export default function Care({ plan, save, demo, today }: Props) {
  const [panel, setPanel] = useState<'edit' | 'replace' | 'pause' | 'complete' | 'remove' | 'resume'>()
  const [now, setNow] = useState(() => localMinute())
  const [error, setError] = useState('')
  useEffect(() => {
    const timer = setInterval(() => setNow(localMinute()), 10000)
    return () => clearInterval(timer)
  }, [])
  function close() {
    setPanel(undefined)
    setError('')
  }
  async function apply(action: CareAction, message: string) {
    if (!plan) return
    try {
      const next = applyCareAction(plan, action)
      if (await save(next, message)) close()
    } catch (e) {
      setError((e as Error).message)
      setNow(localMinute())
    }
  }
  const editor = (panel === 'edit' || panel === 'replace') && (
    <Transcribe
      plan={panel === 'edit' ? plan : undefined}
      save={save}
      today={today}
      demo={demo}
      close={close}
      replace={panel === 'replace'}
    />
  )
  if (!plan)
    return (
      <section className="jc-page">
        <div className="jc-card jc-blank">
          <NotebookPen size={32} aria-hidden="true" />
          <h2>记录一次康复任务</h2>
          <p>
            把医生确认的任务和允许时段记在这里，核对日程冲突，完成后记下感受。系统仅整理本人转录的医嘱，不会开具处方。
          </p>
          <button className="jc-btn jc-main" onClick={() => setPanel('edit')}>
            <Plus size={17} />
            录入已有计划
          </button>
        </div>
        {editor}
      </section>
    )
  const active = plan.status === '待安排' || plan.status === '已安排'
  const elapsed = plan.slots.every((t) => plan.date + 'T' + t < now)
  const blocked = active && !plan.selected && !plan.slots.some((t) => canChoose(plan, t, now))
  const finished = plan.status === '已完成'
  return (
    <section className="jc-page">
      <article className="jc-card">
        <div className="jc-head">
          <h2>
            <CalendarCheck2 size={21} />
            本次康复任务
          </h2>
          <span className="jc-status">{plan.status}</span>
        </div>
        <p className="jc-sub">
          {demo ? '模拟计划' : '本人转录'} · {plan.date} · 仅整理既有医嘱，不提供处方
        </p>
        <p className="jc-task">{plan.task}</p>
        <dl className="jc-notes">
          <dt>活动限制</dt>
          <dd>{plan.limits}</dd>
          <dt>停止条件</dt>
          <dd>{plan.stop}</dd>
          {plan.feedback && (
            <>
              <dt>我的反馈</dt>
              <dd>{plan.feedback}</dd>
            </>
          )}
        </dl>
        <div className="jc-actions jc-actions-end">
          {finished || elapsed ? (
            <button className="jc-btn" onClick={() => setPanel('replace')}>
              <Plus size={15} />
              替换任务
            </button>
          ) : (
            <button className="jc-btn" onClick={() => setPanel('edit')}>
              <Pencil size={15} />
              编辑计划
            </button>
          )}
          <button className="jc-btn jc-remove" onClick={() => setPanel('remove')}>
            <Trash2 size={15} />
            删除任务
          </button>
        </div>
      </article>
      <article className="jc-card">
        <h2>
          <Clock3 size={20} />
          {active ? '选择一个时段' : '时段记录'}
        </h2>
        <p className="jc-sub">
          {active
            ? '标记当天的课程或其他冲突，系统不会自动改期。'
            : '以下保留原计划中的时段和冲突情况。'}
        </p>
        <div className="jc-list">
          {plan.slots.map((time) => {
            const passed = plan.date + 'T' + time < now
            const chosen = plan.selected === time
            const busy = plan.busy.includes(time)
            return (
              <div key={time} className={'jc-slot' + (chosen ? ' jc-chosen' : '')}>
                <strong>{time}</strong>
                <label>
                  <input
                    type="checkbox"
                    checked={busy}
                    disabled={!active || passed}
                    onChange={() => {
                      if (chosen && !confirm('标记冲突会取消这个时段的安排，确认继续？')) return
                      void apply(
                        { kind: 'conflict', slot: time },
                        busy ? '已解除冲突标记' : '已标记冲突',
                      )
                    }}
                  />
                  日程冲突
                </label>
                <button
                  className="jc-btn"
                  aria-label={'选择 ' + time}
                  aria-pressed={chosen}
                  disabled={chosen || !canChoose(plan, time, now)}
                  onClick={() => void apply({ kind: 'choose', slot: time }, '已选择 ' + time)}
                >
                  {chosen ? (
                    <>
                      <Check size={15} />
                      已选
                    </>
                  ) : busy ? (
                    '冲突'
                  ) : passed ? (
                    '已过'
                  ) : active ? (
                    '选择'
                  ) : (
                    '未选'
                  )}
                </button>
              </div>
            )
          })}
        </div>
        {blocked && (
          <p className="jc-callout">
            {elapsed ? '原时段都已结束。' : '剩余时段均有冲突。'}
            请与医生核对安排，系统不会另选时段或补做。
          </p>
        )}
        {plan.status === '已暂停' && (
          <p className="jc-callout">已暂停。请先核对停止条件与医生意见，再决定后续安排。</p>
        )}
        {active && plan.selected && !canFinish(plan, now) && (
          <p className="jc-sub">到所选时间后即可记录完成情况。</p>
        )}
        {active && (
          <div className="jc-actions">
            <button className="jc-btn" onClick={() => setPanel('pause')}>
              <CirclePause size={16} />
              暂停并反馈
            </button>
            {plan.selected && (
              <button
                className="jc-btn jc-main"
                disabled={!canFinish(plan, now)}
                onClick={() => setPanel('complete')}
              >
                <FilePenLine size={16} />
                记录完成
              </button>
            )}
          </div>
        )}
        {plan.status === '已暂停' && !elapsed && (
          <button className="jc-btn" onClick={() => setPanel('resume')}>
            <ShieldCheck size={16} />
            核对后重新安排
          </button>
        )}
        {finished && <p className="jc-callout">你已记录本次任务完成情况。不会自动新增下一次任务。</p>}
        {error && !panel && <p role="alert">{error}</p>}
      </article>
      {editor}

      {(panel === 'pause' || panel === 'complete') && (
        <Dialog title={panel === 'pause' ? '暂停并反馈' : '记录完成情况'} close={close}>
          <form
            className="jc-form"
            onSubmit={(event) => {
              event.preventDefault()
              const feedback = String(new FormData(event.currentTarget).get('feedback') || '')
              void apply({ kind: panel, feedback }, panel === 'pause' ? '任务已暂停' : '已记录完成情况')
            }}
          >
            <p>
              {panel === 'pause'
                ? '暂停后不会自动恢复。如涉及停止条件，请核对原医嘱。'
                : '请确认这次任务已完成。'}
            </p>
            <label className="field">
              {panel === 'pause' ? '遇到的困难（选填）' : '本次感受（选填）'}
              <textarea name="feedback" rows={3} maxLength={250} defaultValue={plan.feedback} />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="jc-btn jc-main" type="submit">
              {panel === 'pause' ? '确认暂停' : '确认完成'}
            </button>
          </form>
        </Dialog>
      )}
      {panel === 'resume' && (
        <Dialog title="重新核对原计划" close={close}>
          <form
            className="jc-form"
            onSubmit={(event) => {
              event.preventDefault()
              void apply({ kind: 'resume' }, '请重新选择时段')
            }}
          >
            <p>{plan.limits}</p>
            <p>{plan.stop}</p>
            <label className="jc-verify">
              <input type="checkbox" required />
              {demo ? '我已核对模拟计划' : '我已和医生确认可按原计划重新安排'}
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="jc-btn jc-main" type="submit">
              返回待安排
            </button>
          </form>
        </Dialog>
      )}
      {panel === 'remove' && (
        <Dialog title="删除本次任务？" close={close}>
          <p>本次任务、时段选择和反馈将一并删除。日常活动记录不受影响。</p>
          <div className="jc-actions">
            <button className="jc-btn" onClick={close}>
              取消
            </button>
            <button
              className="jc-btn jc-remove"
              onClick={async () => {
                if (await save(undefined, '已删除康复任务')) close()
              }}
            >
              确认删除
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
