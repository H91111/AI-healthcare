import { embedded, MotionOption, productTitle } from './Visuals'
import { useState } from 'react'
import { Check, FileDown, Frown, Laugh, Meh, Smile, Angry, Trash2, FileUp } from 'lucide-react'
import {
  dateKey,
  keepOrigins,
  now,
  scale,
  type Entry,
  type Mode,
  type MoodEntry,
  type Profile,
} from './model'
import { Dialog } from './Dialog'
import type { CheckIn } from './engine'

type Close = { close: () => void }
export function Feelings({
  previous,
  save,
  close,
}: { previous?: CheckIn; save: (v: MoodEntry) => void } & Close) {
  const [mood, setMood] = useState(previous?.mood ?? 3)
  const [energy, setEnergy] = useState(previous?.energy ?? 3)
  const [note, setNote] = useState('')
  return (
    <Dialog title="记录感受" close={close}>
      <h3>现在心情怎么样？</h3>
      <div className="options five">
        {[Angry, Frown, Meh, Smile, Laugh].map((Face, i) => (
          <button key={i} aria-pressed={mood === i + 1} onClick={() => setMood(i + 1)}>
            <Face size={26} />
            {scale.mood[i]}
          </button>
        ))}
      </div>
      <h3>还有多少精力？</h3>
      <div className="options five energy">
        {scale.energy.map((name, i) => (
          <button key={name} aria-pressed={energy === i + 1} onClick={() => setEnergy(i + 1)}>
            {name}
          </button>
        ))}
      </div>
      <label className="field">
        想记下什么？（选填）
        <textarea
          rows={3}
          value={note}
          maxLength={250}
          onChange={(e) => setNote(e.target.value)}
          placeholder="刚下课，想安静一会儿…"
        />
      </label>
      <button
        className="primary full"
        onClick={() => save({ day: dateKey(), time: now(), mood, energy, note: note.trim() })}
      >
        <Check />
        保存感受
      </button>
    </Dialog>
  )
}
export function DayForm({
  days,
  initial,
  save,
  close,
}: { days: Entry[]; initial: string; save: (entry: Entry) => void } & Close) {
  const [date, setDate] = useState(initial)
  const entry = days.find((d) => d.date === date)
  const [error, setError] = useState('')
  return (
    <Dialog title="录入身体数据" close={close}>
      <label className="field">
        记录日期
        <input
          type="date"
          min="2000-01-01"
          max={dateKey()}
          required
          value={date}
          onChange={(e) => {
            setDate(e.target.value)
            setError('')
          }}
        />
      </label>
      <form
        key={date}
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          const number = (key: string) => {
            const value = data.get(key)
            return value == null || value === '' ? null : Number(value)
          }
          const rhr = number('rhr'),
            h = number('hours'),
            m = number('minutes'),
            steps = number('steps'),
            hrv = number('hrv'),
            resp = number('resp')
          const sleep = h == null && m == null ? null : ((h ?? 0) * 60 + (m ?? 0)) / 60
          if (!date || date < '2000-01-01' || date > dateKey())
            return setError('请选择有效的记录日期。')
          if ([rhr, sleep, steps, hrv, resp].every((value) => value == null))
            return setError('至少填写一项数据。')
          if (sleep != null && sleep > 24) return setError('睡眠时长不能超过 24 小时。')
          const next: Entry = { date, source: '手动', recorded: now(), sleep, rhr, steps }
          if (hrv != null) next.hrv = hrv
          if (resp != null) next.resp = resp
          save(keepOrigins(next, entry))
        }}
      >
        <label className="field">
          静息心率（次/分）
          <input
            name="rhr"
            type="number"
            min="1"
            max="400"
            placeholder="未记录"
            defaultValue={entry?.rhr ?? ''}
          />
        </label>
        <div className="row two">
          <label className="field">
            睡眠（小时）
            <input
              type="number"
              name="hours"
              min="0"
              max="24"
              placeholder="时"
              defaultValue={entry?.sleep != null ? Math.floor(Math.round(entry.sleep * 60) / 60) : ''}
            />
          </label>
          <label className="field">
            分钟
            <input
              type="number"
              name="minutes"
              min="0"
              max="59"
              placeholder="分"
              defaultValue={entry?.sleep != null ? Math.round(entry.sleep * 60) % 60 : ''}
            />
          </label>
        </div>
        <label className="field">
          当天步数
          <input
            name="steps"
            type="number"
            min="0"
            max="500000"
            placeholder="未记录"
            defaultValue={entry?.steps ?? ''}
          />
        </label>
        <div className="row two" style={{ alignItems: 'flex-end' }}>
          <label className="field">
            HRV（毫秒）
            <input
              name="hrv"
              type="number"
              inputMode="decimal"
              min="0.1"
              max="1000"
              step="0.1"
              placeholder="未记录"
              defaultValue={entry?.hrv ?? ''}
            />
          </label>
          <label className="field">
            静息呼吸频率（次/分）
            <input
              name="resp"
              type="number"
              inputMode="decimal"
              min="0.1"
              max="150"
              step="0.1"
              placeholder="未记录"
              defaultValue={entry?.resp ?? ''}
            />
          </label>
        </div>
        <p className="hint">
          {entry ? '保存将更新当天记录，未改动的读数保留原来源。' : ''}
          HRV 只填 RMSSD 值，呼吸频率请填静息读数。两项最多保留 1 位小数。没有测量的项目请留空。
        </p>
        {error && <p role="alert">{error}</p>}
        <button className="primary full">保存数据</button>
      </form>
    </Dialog>
  )
}
export function Settings({
  mode,
  profile,
  close,
  save,
  reset,
  open,
  login,
}: {
  mode: Mode
  profile: Profile
  save: (v: Partial<Profile>) => void
  reset: () => void
  open: (v: 'import' | 'backup') => void
  login: () => void
} & Close) {
  const [name, setName] = useState(profile.name)
  const [auto, setAuto] = useState(profile.auto)
  const [personalize, setPersonalize] = useState(profile.personalize)
  return (
    <Dialog title="偏好与数据" close={close}>
      <p className="hint">{productTitle}</p>
      <label className="field">
        称呼
        <input value={name} maxLength={8} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="switch">
        <span>
          个性化推荐<small>用兴趣与反馈调整推荐，启用手记对照、规则追问和下一步建议</small>
        </span>
        <input
          type="checkbox"
          checked={personalize}
          onChange={(e) => setPersonalize(e.target.checked)}
        />
      </label>
      <label className="switch">
        <span>
          模拟超时求助<small>疑似跌倒后 10 秒未响应，模拟通知联系人</small>
        </span>
        <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
      </label>
      <button
        className="primary full"
        disabled={!name.trim()}
        onClick={() => save({ name: name.trim(), auto, personalize })}
      >
        保存设置
      </button>
      <MotionOption />
      <h3>{mode === 'personal' ? '个人数据' : '演示数据'}</h3>
      {embedded ? (
        <p className="hint">嵌入演示只在本页内存中运行，刷新即清空。</p>
      ) : mode === 'personal' ? (
        <>
          <p className="hint">登录档案保存在此电脑的数据库中。完整备份可在另一台电脑恢复。</p>
          <div className="row two">
            <button className="secondary" onClick={() => open('import')}>
              <FileUp />
              导入数据
            </button>
            <button className="secondary" onClick={() => open('backup')}>
              <FileDown />
              导出备份
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="hint">
            演示记录仅存在当前浏览器。登录后可以导入旧版个人记录，演示数据不会带入账户。
          </p>
          <button className="secondary full" onClick={login}>
            登录 / 注册
          </button>
        </>
      )}
      <button
        className="deleteAccount row"
        onClick={() => {
          if (
            confirm(
              mode === 'demo'
                ? '重新生成演示数据？'
                : '确定清空账户的资料、活动手记、兴趣、康复安排、偏好、身体记录和全部反馈？此操作无法撤销，账户仍保留。',
            )
          )
            reset()
        }}
      >
        <Trash2 size={16} />
        {mode === 'demo' ? '重置演示' : '清空个人档案'}
      </button>
    </Dialog>
  )
}
