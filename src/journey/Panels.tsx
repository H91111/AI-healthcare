import { useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Plus,
  Pencil,
  Printer,
  Trash2,
  Sparkles,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react'
import { Dialog } from '../Dialog'
import { dateKey, stamp } from '../model'
import { wishes, type Interest, type Episode, type Journey } from './types'
import { matches, summarize } from './logic'
import { fresh, changed, known } from './Editor'
import { compareWindows, nextChoices } from './choices'

type View = { data: Journey; personalize: boolean; edit: (item: Episode) => void }
export function Detail({
  item: e,
  data,
  personalize,
  edit,
  remove,
  close,
}: View & { item: Episode; close: () => void; remove: (item: Episode) => void }) {
  const pairs = matches(e, data.episodes)
  const options = nextChoices(
    e,
    data.interests.find((i) => i.name === e.activity),
  )
  function newPlan(social: boolean) {
    const plan = fresh(dateKey(1), social ? '摄影' : e.activity, !!e.demo)
    edit({
      ...plan,
      start: social ? '19:00' : e.start,
      minutes: social ? 10 : e.minutes,
      intent: '想参加',
      note: social ? '和队友在线选三张喜欢的比赛照片。' : '换个合适的时间，保存前请核对日程。',
    })
  }
  const noResult = !known(e.outcome)
  const [index, set] = useState(0)
  const other = pairs[index]
  return (
    <Dialog title={e.activity + ' · ' + e.outcome} close={close}>
      <div className="jt-form">
        <div className="jt-editMeta">
          <b>
            {e.day}　{e.start}
          </b>
          <span>
            {e.demo ? '演示 · ' : ''}
            {e.pain?.source ?? '手动'}
          </span>
        </div>
        <div className="jt-facts">
          <span>
            事前意愿<b>{e.intent}</b>
          </span>
          <span>
            计划<b>{e.minutes} 分钟</b>
          </span>
          <span>
            实际<b>{e.actual == null ? '未记录' : e.actual + ' 分钟'}</b>
          </span>
        </div>
        {noResult ? (
          <div className="jt-tip">
            {e.outcome === '待参加'
              ? '活动结束后，可在这里更新结果。'
              : e.outcome === '未反馈'
                ? '活动已举行，还没有收到你的反馈。'
                : '没有活动机会，已从参与统计中排除。'}
          </div>
        ) : (
          <>
            <div>
              <strong>身体感受</strong>　{e.feeling === '未知' ? '未记录' : e.feeling}
              {e.pain && (
                <>
                  {' '}
                  · {e.pain.site} · {e.pain.at}
                  {e.pain.intensity != null ? ' · ' + e.pain.intensity + '/10' : ''}
                  <p>{e.pain.detail}</p>
                </>
              )}
            </div>
            {changed(e.outcome) && (
              <div>
                <strong>本人确认</strong>　{e.reasons.join('、') || '原因待确认'}
              </div>
            )}
            {e.joy != null || e.again ? (
              <div>
                <strong>体验反馈</strong>　{e.joy ? '快乐程度 ' + e.joy + '/5　' : ''}
                {e.again}
              </div>
            ) : null}
          </>
        )}
        {e.note && <div className="jt-quote">{e.note}</div>}
        {personalize && e.pain && (
          <div className="jt-inset">
            <strong>
              <Sparkles size={17} />
              相似的无不适场次
            </strong>
            {other ? (
              <>
                <div className="jt-picks">
                  {pairs.map(({ episode: t }, i) => (
                    <button key={t.id} aria-pressed={index === i} onClick={() => set(i)}>
                      {t.day}
                    </button>
                  ))}
                </div>
                <div className="jt-compare">
                  {[other.episode, e].map((row) => (
                    <div key={row.id}>
                      <small>
                        {row.day.slice(5)} · {row.start}
                      </small>
                      <b>{row.actual != null ? row.actual + ' 分钟' : row.outcome}</b>
                      <span>{row.pain?.site ? row.pain.site + '不适' : row.feeling}</span>
                    </div>
                  ))}
                </div>
                <small>
                  按计划时长、时段和工作日类型检索，差异值 {other.distance.toFixed(2)}
                  （越小越接近）。只供回忆，不能确定诱因。
                </small>
              </>
            ) : (
              <small>暂无此前明确无不适的同类参与记录。未填写的感受不会被当作无痛。</small>
            )}
          </div>
        )}
        {personalize && e.snapshot && (
          <details className="jt-rules">
            <summary>查看确认前的规则线索</summary>
            <p>
              {e.snapshot.hints.length
                ? '当时待核实的因素有' + e.snapshot.hints.join('、') + '。'
                : '当时没有足够线索。'}
              只参考已填的日程冲突、原本意愿及早期同类不适，不计入就诊摘要。
            </p>
            <small>
              生成于 {stamp(e.snapshot.at)} · {e.snapshot.version}
              {Date.parse(e.createdAt) > Date.parse(e.day + 'T' + e.start) ? ' · 补录计划' : ''}
            </small>
          </details>
        )}
        {personalize && changed(e.outcome) && options.length > 0 && (
          <div className="jt-next">
            <strong>下一步，由你选</strong>
            {options.includes('visit') && (
              <a href="#visit">
                整理就诊时想说的情况
                <ChevronRight size={16} />
              </a>
            )}
            {options.includes('connection') && (
              <button onClick={() => newPlan(true)}>
                试试和队友在线挑照片
                <ChevronRight size={16} />
              </button>
            )}
            {options.includes('schedule') && (
              <button onClick={() => newPlan(false)}>
                换个时间，另建一条计划
                <ChevronRight size={16} />
              </button>
            )}
            {options.includes('interest') && (
              <a href="#interests">
                回顾兴趣或试点新鲜事
                <ChevronRight size={16} />
              </a>
            )}
            <small>仅供生活安排参考，可直接关闭。有活动限制时请遵照医嘱。</small>
          </div>
        )}
        <small>
          录入于 {stamp(e.createdAt)}　更新于 {stamp(e.updatedAt)}
        </small>
        <div className="jt-buttons">
          <button className="jt-danger" onClick={() => remove(e)}>
            <Trash2 size={16} />
            删除
          </button>
          <button className="jt-btn jt-main" onClick={() => edit(e)}>
            <Pencil />
            {e.outcome === '未反馈' ? '补充反馈' : e.outcome === '待参加' ? '更新进展' : '编辑记录'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

type InterestProps = View & {
  today: string
  demo: boolean
  save: (data: Journey, msg: string) => Promise<boolean>
  creating?: Interest
  create: (item?: Interest) => void
}
export function Interests({
  data,
  today,
  demo,
  save,
  edit,
  creating,
  create,
  personalize,
}: InterestProps) {
  const [error, setError] = useState('')
  const [preset, setPreset] = useState('')
  const all = data.interests
  async function store(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const f = new FormData(event.currentTarget)
    const i = {
      name: String(f.get('name')).trim(),
      goal: String(f.get('goal')).trim(),
      wish: String(f.get('wish')) as Interest['wish'],
    }
    if (!i.name) return setError('请填写兴趣名称。')
    const exists = !!creating?.name
    if (!exists && all.some((t) => t.name.toLowerCase() === i.name.toLowerCase()))
      return setError('已有同名兴趣，可以直接编辑。')
    if (!exists && all.length >= 20) return setError('每人最多保留 20 项兴趣。')
    if (
      await save(
        { ...data, interests: exists ? all.map((v) => (v.name === i.name ? i : v)) : [...all, i] },
        '兴趣档案已更新',
      )
    )
      create()
  }
  const newItem = (i?: Interest) => {
    setError('')
    setPreset('')
    create(i ?? { name: '', goal: '', wish: '还想参加' })
  }
  const suggestions = ['篮球', '摄影', '吉他', '绘画', '读书', '观鸟', '手工'].filter(
    (name) => !all.some((i) => i.name === name),
  )
  const [rotation, rotate] = useState(0)
  return (
    <>
      <div className="jt-intro jt-title">
        <p>想不想继续，由你决定。缺席、缩短或换种方式都不会改变你的兴趣。</p>
        <button className="jt-btn jt-main" onClick={() => newItem()}>
          <Plus />
          添加兴趣
        </button>
      </div>
      <div className="jt-interestGrid">
        {all.map((i) => {
          const list = data.episodes
            .filter((e) => e.activity === i.name)
            .sort((a, b) => (b.day + b.start).localeCompare(a.day + a.start))
          const facts = summarize(list)
          const trend = compareWindows(list, today)
          const last = list.find((e) => e.again)
          const favorite = personalize
            ? list
                .filter((e) => e.joy && known(e.outcome))
                .sort((a, b) => (b.joy ?? 0) - (a.joy ?? 0))[0]
            : null
          return (
            <section className="jt-panel" key={i.name}>
              <div className="jt-title">
                <h2>{i.name}</h2>
                <button onClick={() => newItem(i)}>
                  <Pencil size={15} />
                  编辑
                </button>
              </div>
              <p className="jt-quote">{i.goal || '尚未填写想保留的体验'}</p>
              <p>
                长期意愿　<b>{i.wish}</b>
              </p>
              <p>
                已反馈 {facts.known} 次，计划改变 {facts.changed} 次
              </p>
              {personalize && list.length > 0 && (
                <details className="jt-baseline">
                  <summary>个人参与基线</summary>
                  <p>按原计划参与的场次占已反馈场次的比例</p>
                  <p>
                    近 7 天　{trend.recent.results.照常} / {trend.recent.known}　　此前 28 天　
                    {trend.previous.results.照常} / {trend.previous.known}
                  </p>
                  <small>
                    {!trend.enough
                      ? '两个时段各需至少 3 条有效反馈，目前只展示场次。'
                      : trend.lower
                        ? '近期照常参与的比例较低。可以回看改动过的安排，不据此判断原因。'
                        : '近期照常参与的比例未降低。'}{' '}
                    未反馈、未举行及待参加不计入分母。
                  </small>
                </details>
              )}
              {last && (
                <p>
                  上次反馈　{last.again} · {last.day}
                </p>
              )}
              {favorite && i.wish === '还想参加' && (
                <div className="jt-tip">
                  {favorite.day} 的快乐程度是 {favorite.joy}/5。
                  {favorite.note
                    ? '那次你写下了“' + favorite.note + '”'
                    : '可以想想那次最喜欢哪个环节。'}
                </div>
              )}
              {i.wish !== '暂停提醒' && (
                <button
                  className="jt-link"
                  onClick={() =>
                    edit({
                      ...fresh(today, i.name, demo),
                      intent: i.wish === '还想参加' ? '想参加' : '不确定',
                    })
                  }
                >
                  记录一次安排
                  <ArrowRight size={16} />
                </button>
              )}
            </section>
          )
        })}
      </div>
      {suggestions.length > 0 && (
        <section className="jt-panel jt-explore">
          <div className="jt-title">
            <h2>试试新兴趣</h2>
            {suggestions.length > 3 && (
              <button onClick={() => rotate((rotation + 3) % suggestions.length)}>换一组</button>
            )}
          </div>
          <p>挑一项感兴趣的体验，修改后再加入档案。活动安排需符合你的身体情况与医生要求。</p>
          {[...suggestions.slice(rotation), ...suggestions.slice(0, rotation)]
            .slice(0, 3)
            .map((name) => {
              const goal = (
                {
                  篮球: '和队友分享一个喜欢的比赛瞬间',
                  摄影: '选出今天最喜欢的一张照片',
                  吉他: '听一段喜欢的吉他演奏',
                  绘画: '用三种颜色画今天的心情',
                  读书: '读一页一直想看的书',
                  观鸟: '从窗边找一种鸟，记下它的颜色',
                  手工: '挑一个想尝试的折纸图案',
                } as Record<string, string>
              )[name]
              return (
                <button
                  key={name}
                  onClick={() => {
                    setError('')
                    create({ name: '', goal, wish: '还想参加' })
                    setPreset(name)
                  }}
                >
                  <b>{name}</b>
                  <span>{goal}</span>
                  <ChevronRight size={17} />
                </button>
              )
            })}
        </section>
      )}
      {creating && (
        <Dialog title={creating.name ? '编辑兴趣' : '添加兴趣'} close={() => create()}>
          <form className="jt-form" onSubmit={store}>
            <label>
              兴趣名称
              <input
                required
                name="name"
                readOnly={!!creating.name}
                maxLength={18}
                defaultValue={creating.name || preset}
              />
            </label>
            <label>
              我想保留的体验
              <textarea maxLength={100} name="goal" rows={3} defaultValue={creating.goal} />
            </label>
            <label>
              长期意愿
              <select name="wish" defaultValue={creating.wish}>
                {wishes.map((w) => (
                  <option key={w}>{w}</option>
                ))}
              </select>
            </label>
            {error && <div role="alert">{error}</div>}
            <div className="jt-buttons">
              {creating.name && (
                <button
                  type="button"
                  className="jt-danger"
                  onClick={async () => {
                    if (
                      confirm('删除这项兴趣？保留过去的活动手记。') &&
                      (await save(
                        { ...data, interests: all.filter((i) => i.name !== creating.name) },
                        '已删除兴趣',
                      ))
                    )
                      create()
                  }}
                >
                  删除兴趣
                </button>
              )}
              <button className="jt-btn jt-main">保存兴趣</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}

export function Visit({ data, demo, today }: { data: Journey; demo: boolean; today: string }) {
  const [days, change] = useState(30)
  const [activity, filter] = useState('')
  const [hide, omit] = useState<string[]>(['detail', 'goals', 'care'])
  const first = dateKey(1 - days, new Date(today + 'T12:00'))
  const list = data.episodes
    .filter(
      (e) =>
        e.outcome !== '待参加' &&
        e.day >= first &&
        e.day <= today &&
        (!activity || e.activity === activity),
    )
    .sort((a, b) => (a.day + a.start).localeCompare(b.day + b.start))
  const stats = summarize(list)
  const fields = [
    ['pain', '不适记录'],
    ['detail', '不适详情原文'],
    ['counts', '活动变化'],
    ['reasons', '确认原因'],
    ['goals', '当前兴趣目标'],
    ['care', '当前任务反馈'],
  ]
  const visible = (k: string) => !hide.includes(k)
  const symptoms = list.filter((e) => e.feeling === '不适')
  const goals = data.interests.filter((i) => !activity || i.name === activity)
  const canPrint =
    visible('pain') || visible('counts') || visible('reasons') || visible('goals') || visible('care')
  return (
    <div className="jt-visit">
      <section className="jt-panel jt-form jt-controls">
        <h2>预览与分享</h2>
        <label>
          记录范围
          <select value={days} onChange={(e) => change(+e.target.value)}>
            {[7, 14, 30, 90].map((n) => (
              <option key={n} value={n}>
                近 {n} 天
              </option>
            ))}
          </select>
        </label>
        <label>
          活动
          <select value={activity} onChange={(e) => filter(e.target.value)}>
            <option value="">全部活动</option>
            {[...new Set(data.episodes.map((e) => e.activity))].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        {fields.map(([key, label]) => (
          <label key={key} className="jt-check">
            <input
              type="checkbox"
              disabled={key === 'detail' && !visible('pain')}
              checked={visible(key) && (key !== 'detail' || visible('pain'))}
              onChange={() => omit(visible(key) ? [...hide, key] : hide.filter((h) => h !== key))}
            />
            {label}
          </label>
        ))}
        <small>只打印预览内勾选的内容。请核对自由填写的文字，确认不含姓名等隐私信息。</small>
        <button className="jt-btn jt-main" disabled={!canPrint} onClick={() => window.print()}>
          <Printer />
          打印 / 保存 PDF
        </button>
      </section>
      <article className="jt-panel jt-paper">
        <span>{demo ? '演示数据 · 不用于诊疗' : '本人填写 · 就诊沟通用'}</span>
        <h2>{activity || '日常活动'}与不适记录</h2>
        <p>
          {first} 至 {today}　共 {list.length} 次安排
        </p>
        {visible('pain') && (
          <>
            <h3>本人记录的不适</h3>
            {!symptoms.length && <p>此范围内无明确不适记录，不代表没有症状。</p>}
            {symptoms.map((e) => (
              <div key={e.id}>
                <b>
                  {e.day} {e.pain?.at}　{e.activity} · {e.pain?.site || '部位未填'}
                  {e.pain?.intensity != null ? ' ' + e.pain.intensity + '/10' : ''}
                </b>
                <p>
                  {e.pain?.source ?? '手动'} · {e.outcome}，计划 {e.minutes} 分钟
                  {e.actual != null ? '，实际 ' + e.actual + ' 分钟' : ''}。
                </p>
                {visible('detail') && e.pain?.detail && <p>{e.pain.detail}</p>}
              </div>
            ))}
          </>
        )}
        {visible('counts') && (
          <>
            <h3>实际参与情况</h3>
            <p>
              已举行 {stats.held} 次，未举行 {stats.results.未举行} 次。已举行的活动中有{' '}
              {stats.results.未反馈} 次未反馈。
            </p>
            <p>
              已反馈的 {stats.known} 次中，照常 {stats.results.照常} 次、缩短 {stats.results.缩短}{' '}
              次、换方式 {stats.results.换方式} 次、没去 {stats.results.没去} 次。
            </p>
          </>
        )}
        {visible('reasons') && (
          <>
            <h3>计划变化与本人确认的原因</h3>
            <p>
              {stats.changed} 次变化中，有 {stats.related}{' '}
              次提到不适或担心再痛（按活动去重）。各项原因允许重叠。
            </p>
            {list
              .filter((e) => changed(e.outcome))
              .map((e) => (
                <p key={e.id}>
                  {e.day} {e.start}　{e.activity} · {e.outcome}　{e.reasons.join('、') || '未确认'}
                </p>
              ))}
          </>
        )}
        {visible('goals') && (
          <>
            <h3>当前兴趣目标</h3>
            {goals.length
              ? goals.map((i) => (
                  <p key={i.name}>
                    {i.name} · {i.wish}　{i.goal}
                  </p>
                ))
              : '暂无兴趣档案'}
          </>
        )}
        {visible('care') && (
          <>
            <h3>当前任务反馈（独立于活动筛选）</h3>
            <p>
              {data.care
                ? data.care.date + ' · ' + data.care.status + '　' + data.care.feedback
                : '暂未记录'}
            </p>
          </>
        )}
        <div className="jt-printNote">
          <ShieldCheck size={17} />
          仅汇总本人记录，未反馈不计为缺席。内容不构成诊断。
        </div>
      </article>
    </div>
  )
}
