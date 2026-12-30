import { useState, type FormEvent } from 'react'
import { Check, Bell, Clock3, ShieldAlert } from 'lucide-react'
import { Dialog } from './Dialog'
import { format } from './model'
import { names } from './insight'
import { addRetest, finish, type FollowUp, type Retest } from './followup'

type Props = { item: FollowUp; close: () => void; save: (item: FollowUp, message: string) => void }
const pad = (n: number) => String(n).padStart(2, '0')
const localTime = (d: Date) =>
  [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-') +
  'T' +
  [pad(d.getHours()), pad(d.getMinutes()), pad(d.getSeconds())].join(':')

export function SafetyNote() {
  return (
    <div className="ft-safety">
      <ShieldAlert size={17} />
      <span>
        若突发胸痛、呼吸困难或意识不清，请立即联系当地急救服务（中国大陆 120），不要等待复测。
        <a
          href="https://www.beijing.gov.cn/fuwu/bmfw/sy/jrts/202607/t20260713_4759730.html"
          target="_blank"
          rel="noreferrer"
        >
          急救说明
        </a>
      </span>
    </div>
  )
}

export function RetestForm({ item, close, save }: Props) {
  const [manual, setManual] = useState(false)
  const [error, fail] = useState('')
  const [feeling, feel] = useState<Retest['feeling']>('未填写')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const createdAt = new Date().toISOString()
    const chosen = manual ? new Date(String(data.get('measuredAt'))) : new Date(createdAt)
    if (!Number.isFinite(chosen.getTime())) return fail('请选择有效的测量时间。')
    const measuredAt = chosen.toISOString()
    const values: Retest['values'] = {}
    for (const { key } of item.initial) {
      const input = data.get(key)
      if (input !== null && input !== '')
        values[key] = key === 'sleep' ? Number(input) / 60 : Number(input)
    }
    const test: Retest = {
      id: crypto.randomUUID(),
      createdAt,
      measuredAt,
      values,
      feeling,
      condition: data.get('condition') as Retest['condition'],
      note: String(data.get('note') ?? '').trim(),
    }
    try {
      save(addRetest(item, test), '复测已保存，原始记录未改动')
    } catch (err) {
      fail((err as Error).message)
    }
  }
  return (
    <Dialog title="记录复测" close={close}>
      <form className="ft-form" onSubmit={submit} onInput={() => fail('')}>
        <SafetyNote />
        <p className="hint">
          跟踪 {item.day} 的读数。至少填写一项，留空表示未复测。复测不会改写日汇总。
        </p>
        <div className="ft-inputs">
          {item.initial.map((row) => {
            const key = row.key,
              unit = key === 'sleep' ? '分钟' : key === 'hrv' ? '毫秒' : '次/分'
            return (
              <label key={key} className="field">
                {key === 'hrv' ? 'HRV（RMSSD）' : names[key]}
                <span className="ft-input">
                  <input
                    name={key}
                    inputMode={key === 'hrv' || key === 'resp' ? 'decimal' : 'numeric'}
                    type="number"
                    min={key === 'sleep' ? 0 : key === 'rhr' ? 1 : 0.1}
                    max={{ rhr: 400, hrv: 1000, resp: 150, sleep: 1440 }[key]}
                    step={key === 'hrv' || key === 'resp' ? 0.1 : 1}
                    placeholder="未复测"
                  />
                  <em>{unit}</em>
                </span>
                <small>
                  首测 {format(row.value, key)}
                  {key === 'sleep' ? ' · 核对同一晚' : ''}
                </small>
              </label>
            )
          })}
        </div>
        <label className="field">
          测量条件
          <select name="condition" defaultValue="不确定">
            <option>不确定</option>
            <option>相近条件</option>
            <option>条件不同</option>
          </select>
        </label>
        <p className="hint">请对照原设备、时段和活动状态。只有选择「相近条件」才对照首测提示线。</p>
        <label className="field">
          和首测时相比，感觉怎么样？
          <select value={feeling} onChange={(e) => feel(e.target.value as Retest['feeling'])}>
            {['未填写', '好一些', '差不多', '更不舒服'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {feeling === '更不舒服' && (
          <p className="ft-caution">请及时寻求专业帮助，不要等程序判断或下一次提醒。</p>
        )}
        <label className="field">
          备注（选填）
          <textarea rows={2} name="note" maxLength={200} placeholder="例如，刚从教室走回宿舍" />
        </label>
        <label className="ft-toggle">
          <input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} />
          <Clock3 size={15} />
          补填较早的复测时间
        </label>
        {manual ? (
          <label className="field">
            实际测量时间
            <input
              required
              name="measuredAt"
              type="datetime-local"
              step={1}
              min={localTime(new Date(item.startedAt))}
            />
            <small>请填写本次跟踪开始后的时间，精确到秒。</small>
          </label>
        ) : (
          <p className="hint">保存时使用当前时间作为测量时间。</p>
        )}
        {item.dueAt && <p className="hint">保存复测后会取消这次提醒，之后可以重新设置。</p>}
        {error && <p role="alert">{error}</p>}
        <button className="primary full" type="submit">
          <Check size={17} />
          保存复测
        </button>
      </form>
    </Dialog>
  )
}

export function ReminderForm({ item, save, close }: Props) {
  const [offset, choose] = useState(30)
  const [error, fail] = useState('')
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const due = offset
      ? new Date(Date.now() + offset * 60000)
      : new Date(String(new FormData(e.currentTarget).get('due')))
    if (!(due.getTime() > Date.now())) return fail('请选择未来的提醒时间。')
    save({ ...item, dueAt: due.toISOString() }, '已设置一次页面内提醒')
  }
  return (
    <Dialog title="复测提醒" close={close}>
      <form onSubmit={submit} className="ft-form">
        <p className="hint">
          按需设置一次提醒。只在程序打开时于首页和跟踪页显示，关闭程序后不会收到系统通知。时间选项仅用于安排记录。
        </p>
        {item.dueAt && <p>已设为 {new Date(item.dueAt).toLocaleString('zh-CN', { hour12: false })}</p>}
        <div className="ft-choices">
          {(
            [
              ['30 分钟后', 30],
              ['1 小时后', 60],
              ['24 小时后', 1440],
              ['自选时间', 0],
            ] as const
          ).map(([text, n]) => (
            <button
              type="button"
              key={n}
              aria-pressed={n === offset}
              onClick={() => {
                choose(n)
                fail('')
              }}
            >
              {text}
            </button>
          ))}
        </div>
        {!offset && (
          <label className="field">
            提醒时间
            <input name="due" type="datetime-local" required />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary full">
          <Bell size={16} />
          保存提醒
        </button>
        {item.dueAt && (
          <button
            className="secondary full"
            type="button"
            onClick={() => {
              const { dueAt, ...rest } = item
              save(rest, '提醒已取消')
            }}
          >
            取消提醒
          </button>
        )}
      </form>
    </Dialog>
  )
}

export function FinishForm({ item, close, save }: Props) {
  return (
    <Dialog title="结束跟踪" close={close}>
      <form
        className="ft-form"
        onSubmit={(e) => {
          e.preventDefault()
          const outcome = new FormData(e.currentTarget).get('outcome') as NonNullable<
            FollowUp['outcome']
          >
          save(finish(item, outcome), '跟踪记录已归档')
        }}
      >
        <p className="hint">结束后保留首测与历次复测，取消本次提醒。这个操作不代表健康风险已经解除。</p>
        <label className="field">
          结束原因
          <select name="outcome" required defaultValue="">
            <option value="" disabled>
              请选择
            </option>
            <option>已完成核对</option>
            <option>已寻求专业帮助</option>
            <option>暂停跟踪</option>
          </select>
        </label>
        <button className="primary full" type="submit">
          确认结束
        </button>
      </form>
    </Dialog>
  )
}
