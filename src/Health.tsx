import { useState, type FormEvent } from 'react'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  ChevronRight,
  ClipboardList,
  ContactRound,
  Footprints,
  HeartPulse,
  Moon,
  Pencil,
  Settings,
  ShieldCheck,
  Target,
  UserRound,
} from 'lucide-react'
import { Dialog } from './Dialog'
import { dateKey, sleepText, type Profile } from './model'
import './health.css'

type HealthInfo = NonNullable<Profile['health']>
type Panel = 'account' | 'import' | 'settings' | 'backup'
type Props = {
  profile: Profile
  username: string
  save: (p: Partial<Profile>, msg: string) => Promise<boolean>
  open: (panel: Panel) => void
}
const sections = {
  basic: '基础资料',
  notes: '健康备注',
  contact: '紧急联系人',
  goals: '目标与兴趣',
}
type Section = keyof typeof sections
const notes = [
  ['conditions', '既往病史'],
  ['allergies', '过敏史'],
  ['medications', '用药记录'],
] as const
const categories = ['自然', '音乐', '创作', '摄影']

function age(birth: string, today: string) {
  return Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - Number(today.slice(5) < birth.slice(5))
}

function Editor({
  section,
  profile,
  save,
  close,
}: Pick<Props, 'profile' | 'save'> & {
  section: Section
  close: () => void
}) {
  const info = profile.health ?? {}
  const [error, setError] = useState('')
  const [weight, setWeight] = useState(String(info.weight ?? ''))
  const [interests, setInterests] = useState(info.interests ?? [])
  const today = dateKey()
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const value = (key: string) => String(data.get(key) ?? '').trim() || undefined
    const numeric = (key: string) => (value(key) ? Number(value(key)) : undefined)
    const health: HealthInfo = { ...info }
    let name = profile.name
    if (section === 'basic') {
      const nickname = value('name')
      if (!nickname) return setError('请输入称呼。')
      name = nickname
      health.birthDate = value('birthDate')
      health.sex = value('sex') as HealthInfo['sex']
      health.bloodType = value('bloodType') as HealthInfo['bloodType']
      health.height = numeric('height')
      health.weight = numeric('weight')
      health.measuredOn = health.weight ? value('measuredOn') : undefined
      if (health.measuredOn && health.birthDate && health.measuredOn < health.birthDate)
        return setError('体重测量日期不能早于出生日期。')
    } else if (section === 'notes') {
      for (const [key] of notes) health[key] = value(key)
    } else if (section === 'contact') {
      health.contactName = value('contactName')
      health.contactPhone = value('contactPhone')
      if (!!health.contactName !== !!health.contactPhone)
        return setError('请同时填写姓名和电话，或留空两项以移除联系人。')
      if (
        health.contactPhone &&
        (!/^[0-9 +()\-]{5,30}$/.test(health.contactPhone) ||
          health.contactPhone.replace(/\D/g, '').length < 5)
      )
        return setError('请输入至少 5 位数字，可包含空格、加号、括号和短横线。')
    } else {
      health.stepGoal = numeric('stepGoal')
      health.sleepGoal = numeric('sleepGoal')
      health.interests = interests.length ? interests : undefined
    }
    if (await save({ name, health }, sections[section] + '已保存')) close()
  }
  return (
    <Dialog title={'编辑' + sections[section]} close={close}>
      <form className="hp-editor" onSubmit={submit} onInput={() => setError('')}>
        {section === 'basic' && (
          <>
            <label className="field">
              称呼
              <input name="name" defaultValue={profile.name} required maxLength={8} />
            </label>
            <label className="field">
              出生日期
              <input
                type="date"
                name="birthDate"
                min="1900-01-01"
                max={today}
                defaultValue={info.birthDate}
              />
            </label>
            <div className="row two">
              <label className="field">
                性别
                <select name="sex" defaultValue={info.sex ?? ''}>
                  <option value="">暂不填写</option>
                  {['男', '女', '其他'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                血型
                <select name="bloodType" defaultValue={info.bloodType ?? ''}>
                  <option value="">暂不填写</option>
                  {['A', 'B', 'AB', 'O', '未知'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="row two">
              <label className="field">
                身高（厘米）
                <input
                  type="number"
                  inputMode="decimal"
                  min="30"
                  max="280"
                  step="0.1"
                  name="height"
                  defaultValue={info.height}
                />
              </label>
              <label className="field">
                体重（千克）
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  max="500"
                  step="0.1"
                  name="weight"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                />
              </label>
            </div>
            {weight && (
              <label className="field">
                体重测量日期
                <input
                  type="date"
                  name="measuredOn"
                  required
                  min="2000-01-01"
                  max={today}
                  defaultValue={info.measuredOn}
                />
              </label>
            )}
            <p className="hint">除称呼外均可选填。填写体重时，请同时注明实际测量日期。</p>
          </>
        )}
        {section === 'notes' && (
          <>
            <p className="hint">按需补充个人记录，每项最多 500 字。清空内容即可移除。</p>
            {notes.map(([key, label]) => (
              <label key={key} className="field">
                {label}
                <textarea maxLength={500} name={key} rows={3} defaultValue={info[key]} />
              </label>
            ))}
          </>
        )}
        {section === 'contact' && (
          <>
            <p className="hint">仅用于个人备查。安全演练不会发送消息或拨打电话。</p>
            <label className="field">
              联系人姓名
              <input
                name="contactName"
                maxLength={40}
                autoComplete="off"
                defaultValue={info.contactName}
              />
            </label>
            <label className="field">
              联系电话
              <input
                type="tel"
                name="contactPhone"
                maxLength={30}
                autoComplete="off"
                defaultValue={info.contactPhone}
              />
            </label>
            <p className="hint">清空姓名和电话后保存，即可移除联系人。</p>
          </>
        )}
        {section === 'goals' && (
          <>
            <p className="hint">按自己的节奏设定目标，留空表示暂不设置。</p>
            <label className="field">
              每日步数目标（步）
              <input
                type="number"
                inputMode="numeric"
                min={100}
                max={100000}
                step={1}
                name="stepGoal"
                defaultValue={info.stepGoal}
              />
            </label>
            <label className="field">
              每晚睡眠目标（小时）
              <input
                type="number"
                inputMode="decimal"
                min={1}
                max={24}
                step={0.1}
                name="sleepGoal"
                defaultValue={info.sleepGoal}
              />
            </label>
            <h3>感兴趣的活动</h3>
            <div className="hp-chips">
              {categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={interests.includes(c)}
                  onClick={() => {
                    setInterests((values) =>
                      values.includes(c) ? values.filter((v) => v !== c) : [...values, c],
                    )
                  }}
                >
                  {interests.includes(c) && <Check size={15} />}
                  {c}
                </button>
              ))}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="primary full" type="submit">
          <Check size={18} />
          保存修改
        </button>
      </form>
    </Dialog>
  )
}

function Goal({ kind, value, goal }: { kind: 'sleep' | 'steps'; value?: number | null; goal?: number }) {
  const sleep = kind === 'sleep'
  const label = sleep ? '昨夜睡眠' : '今日步数'
  const Icon = sleep ? Moon : Footprints
  return (
    <div className={'hp-goal hp-' + kind}>
      <div className="bar">
        <span className="row">
          <Icon size={17} />
          {label}
        </span>
        <span>
          {value == null ? '未记录' : sleep ? sleepText(value) : value.toLocaleString() + ' 步'}
        </span>
      </div>
      <progress
        max={goal ?? 1}
        value={goal && value != null ? Math.min(goal, value) : 0}
        aria-label={label + '进度'}
      />
      <small>
        {goal ? '目标 ' + goal.toLocaleString() + (sleep ? ' 小时' : ' 步') : '暂未设置目标'}
      </small>
    </div>
  )
}

export default function Health({ profile, username, save, open }: Props) {
  const [section, setSection] = useState<Section | null>(null)
  const info = profile.health ?? {}
  const today = dateKey()
  const current = profile.days.find((row) => row.date === today)
  const bmi =
    info.height && info.weight ? (info.weight / (info.height / 100) ** 2).toFixed(1) : undefined
  const heading = (part: Section, Icon: typeof HeartPulse) => (
    <div className="bar hp-heading">
      <h2 className="row">
        <Icon size={21} />
        {sections[part]}
      </h2>
      <button className="row" onClick={() => setSection(part)} aria-label={'编辑' + sections[part]}>
        <Pencil size={15} />
        编辑
      </button>
    </div>
  )
  return (
    <div className="hp">
      <div className="bar pageTitle">
        <h1>健康档案</h1>
        <div className="row hp-actions">
          <button className="secondary" onClick={() => open('backup')}>
            <ArrowDownToLine />
            导出备份
          </button>
          <button className="primary" onClick={() => open('import')}>
            <ArrowUpFromLine />
            导入数据
          </button>
        </div>
      </div>
      <div className="bar hp-identity">
        <div className="row">
          <span className="hp-avatar">
            <HeartPulse size={32} />
          </span>
          <div>
            <strong>{profile.name}</strong>
            <small>@{username}</small>
          </div>
        </div>
        <div className="row hp-links">
          <button className="row" onClick={() => open('settings')}>
            <Settings size={18} />
            偏好设置
            <ChevronRight size={15} />
          </button>
          <button className="row" onClick={() => open('account')}>
            <ShieldCheck size={18} />
            账户与安全
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
      <div className="hp-grid">
        <section className="panel">
          {heading('basic', UserRound)}
          <dl className="hp-details">
            {[
              ['年龄', info.birthDate ? age(info.birthDate, today) + ' 岁' : null],
              ['性别', info.sex],
              ['血型', info.bloodType],
              ['身高', info.height ? info.height + ' cm' : null],
              ['体重', info.weight ? info.weight + ' kg' : null],
              ['BMI', bmi],
            ].map(([label, v]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{v ?? '—'}</dd>
              </div>
            ))}
          </dl>
          <p className="hint">
            {info.measuredOn
              ? '体重由本人提供，测量于 ' + info.measuredOn + '。'
              : '填写身高、体重和测量日期后可查看 BMI。'}
          </p>
        </section>
        <section className="panel">
          {heading('goals', Target)}
          <Goal kind="steps" value={current?.steps} goal={info.stepGoal} />
          <Goal kind="sleep" value={current?.sleep} goal={info.sleepGoal} />
          <div className="hp-interests">
            <small>兴趣</small>
            {info.interests?.length ? (
              info.interests.map((tag) => <span key={tag}>{tag}</span>)
            ) : (
              <small>选择想尝试的活动类型</small>
            )}
          </div>
        </section>
        <section className="panel">
          {heading('notes', ClipboardList)}
          <dl className="hp-notes">
            {notes.map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{info[key] ?? <small>未填写</small>}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="panel">
          {heading('contact', ContactRound)}
          {info.contactName ? (
            <div className="hp-person">
              <strong>{info.contactName}</strong>
              <span>{info.contactPhone}</span>
            </div>
          ) : (
            <button className="hp-add row" onClick={() => setSection('contact')}>
              添加紧急联系人
              <ChevronRight size={16} />
            </button>
          )}
          <p className="hint">联系人仅供本人查阅，安全演练不会实际通知对方。</p>
        </section>
      </div>
      {section && (
        <Editor section={section} profile={profile} save={save} close={() => setSection(null)} />
      )}
    </div>
  )
}
