import { useState } from 'react'
import {
  Check,
  Download,
  Frown,
  Laugh,
  Meh,
  Smile,
  Angry,
  Trash2,
  Watch,
  NotebookPen,
} from 'lucide-react'
import { dateKey, now, scale, type Entry, type Mode, type MoodEntry, type Profile } from './model'
import { Dialog } from './Dialog'
import { keys, metrics } from './Charts'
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
          const number = (key: string) => (data.get(key) === '' ? null : Number(data.get(key)))
          const rhr = number('rhr'),
            h = number('hours'),
            m = number('minutes'),
            steps = number('steps')
          const sleep = h == null && m == null ? null : (h ?? 0) + (m ?? 0) / 60
          if (!date || date < '2000-01-01' || date > dateKey()) return setError('请选择有效的记录日期。')
          if (rhr == null && sleep == null && steps == null) return setError('至少填写一项数据。')
          if (sleep != null && sleep > 24) return setError('睡眠时长不能超过 24 小时。')
          save({ date, source: '手动', recorded: now(), sleep, rhr, steps })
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
        <p className="hint">
          {entry ? '保存将替换这一天的' + entry.source + '数据。' : ''}
          只填写已有的测量值，空白项记为缺失。
        </p>
        {error && <p role="alert">{error}</p>}
        <button className="primary full">保存数据</button>
      </form>
    </Dialog>
  )
}
export function Modes({
  mode,
  switchMode,
  close,
}: { mode: Mode; switchMode: (mode: Mode) => void } & Close) {
  return (
    <Dialog title="选择使用模式" close={close}>
      <p className="hint">两个档案在当前浏览器中独立保存，切换模式会结束正在进行的演练。</p>
      {(['demo', 'personal'] as const).map((item, i) => (
        <button
          key={item}
          className="modeOption"
          aria-pressed={mode === item}
          onClick={() => switchMode(item)}
        >
          {i ? <NotebookPen /> : <Watch />}
          <span>
            <b>{i ? '个人模式' : '演示模式'}</b>
            <small>
              {i ? '从空白档案开始，手动记录自己的数据。' : '体验 15 天模拟数据和一条示例感受。'}
            </small>
          </span>
          {mode === item && <Check />}
        </button>
      ))}
      <p className="hint">暂未连接穿戴设备。两种模式下的安全守护均为本地模拟，不会联系他人。</p>
    </Dialog>
  )
}
export function Settings({
  mode,
  profile,
  close,
  save,
  reset,
}: { mode: Mode; profile: Profile; save: (v: Partial<Profile>) => void; reset: () => void } & Close) {
  const [name, setName] = useState(profile.name)
  const [auto, setAuto] = useState(profile.auto)
  const [personalize, setPersonalize] = useState(profile.personalize)
  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify({ mode, ...profile }, null, 2)], { type: 'application/json' }),
    )
    link.download = '知微守护-' + mode + '-' + dateKey() + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1500)
  }
  return (
    <Dialog title="偏好与数据" close={close}>
      <label className="field">
        称呼
        <input value={name} maxLength={8} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="switch">
        <span>
          个性化推荐<small>用心情、精力和活动反馈调整排序</small>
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
      <h3>本机数据 · {mode === 'demo' ? '演示模式' : '个人模式'}</h3>
      <p className="hint">
        记录保存在当前浏览器中。清除浏览器存储可能导致记录丢失。导出文件含个人记录，请妥善保管。
      </p>
      <div className="row">
        <button className="secondary" onClick={download}>
          <Download />
          导出记录
        </button>
        <button
          className="secondary danger"
          onClick={() => {
            if (
              confirm(
                '确定清除当前档案的所有修改和记录？' + (mode === 'demo' ? '将重新生成演示样本。' : ''),
              )
            )
              reset()
          }}
        >
          <Trash2 />
          {mode === 'demo' ? '重置演示' : '清空档案'}
        </button>
      </div>
    </Dialog>
  )
}
