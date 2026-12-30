import { useState } from 'react'
import { ChevronRight, Pencil, Plus, Trash2, FileUp } from 'lucide-react'
import { keys, metrics, Trend, type Key } from './Charts'
import { activities, type Analysis } from './engine'
import { names, type Report } from './insight'
import { dateKey, format, scale, stamp, type Profile } from './model'
import { ratings } from './Explore'

type RecordsProps = {
  profile: Profile
  ingest?: () => void
  an: Analysis & { report: Report }
  metric: Key
  pick: (k: Key) => void
  edit: (d: string) => void
  feel: () => void
  remove: (key: 'days' | 'moods' | 'feedback', idx: number) => void
}
export function Records({ profile: p, an, metric, pick, edit, feel, remove, ingest }: RecordsProps) {
  const [limit, more] = useState(30)
  const [tab, changeTab] = useState(0)
  const [length, setLength] = useState(7)
  const m = an.metrics[metric]
  const rows = [p.days, p.moods, p.feedback][tab]
  return (
    <>
      <div className="bar pageTitle">
        <h1>健康记录</h1>
        {tab === 0 ? (
          <div className="row recordActions">
            {ingest && (
              <button className="secondary" onClick={ingest}>
                <FileUp />
                导入数据
              </button>
            )}
            <button className="primary" onClick={() => edit(dateKey())}>
              <Plus />
              录入数据
            </button>
          </div>
        ) : tab === 1 ? (
          <button className="primary" onClick={feel}>
            <Plus />
            记录感受
          </button>
        ) : null}
      </div>
      {!ingest && (
        <p className="hint">
          当前为演示档案。<a href="#profile">登录或注册</a>后即可导入个人记录。
        </p>
      )}
      <div className="row chips">
        {['身体数据', '心情与精力', '活动反馈'].map((name, i) => (
          <button key={name} aria-pressed={i === tab} onClick={() => changeTab(i)}>
            {name}
          </button>
        ))}
      </div>
      {tab === 0 && (
        <section className="panel trendPanel">
          <div className="bar">
            <div className="row tabs">
              {keys.map((k, i) => (
                <button key={k} title={names[k]} aria-pressed={k === metric} onClick={() => pick(k)}>
                  {['静息心率', '睡眠', '步数', 'HRV', '呼吸'][i]}
                </button>
              ))}
            </div>
            <select
              aria-label="趋势时间范围"
              value={length}
              onChange={(e) => setLength(Number(e.target.value))}
            >
              <option value={7}>近 7 天</option>
              <option value={14}>近 14 天</option>
              <option value={28}>近 28 天</option>
            </select>
          </div>
          <div className="metricSummary">
            <b>
              {metrics[metric].title}　{format(m.value, metric)}
            </b>
            <span>个人基线　{format(m.baseline, metric)}</span>
          </div>
          <Trend k={metric} big count={length} days={p.days} />
          <p className="hint">
            基线取今天之前 {an.report.period} 天内的中位数，当前有 {m.count} 天有效数据，至少需要 3
            天。缺失处留空。
            {metric === 'steps'
              ? '今日步数仍可能增加。'
              : metric === 'hrv'
                ? '仅比较同一口径的 RMSSD 记录。'
                : ''}{' '}
            <a href="#insights">查看多指标分析 →</a>
          </p>
        </section>
      )}
      <section className="panel logs">
        <h2>{['按日记录', '感受记录', '活动体验'][tab]}</h2>
        {!rows.length && (
          <p className="empty">
            {tab === 2 ? '完成活动并反馈后，体验会保存在这里。' : '暂时没有记录。'}
          </p>
        )}
        {tab === 0 &&
          p.days
            .slice(-limit)
            .map((row, pos) => {
              const i = Math.max(0, p.days.length - limit) + pos
              return (
                <div className="log" key={row.date + i}>
                  <div>
                    <b>{row.date}</b>
                    <small>
                      {row.origins
                        ? '分项记录'
                        : row.source === '演示'
                          ? '模拟日汇总'
                          : row.source + ' · ' + stamp(row.recorded)}
                    </small>
                  </div>
                  <div className="logDetails">
                    {keys.map((k, j) => (
                      <span key={k}>
                        {['心率', '睡眠', '步数', 'HRV', '呼吸'][j]} {format(row[k], k)}
                        {row.origins && row[k] != null && (
                          <small>
                            {(row.origins[k] ?? row).source} · {stamp((row.origins[k] ?? row).recorded)}
                          </small>
                        )}
                      </span>
                    ))}
                  </div>
                  <div className="row">
                    <button
                      className="iconButton"
                      aria-label={'编辑 ' + row.date}
                      onClick={() => edit(row.date)}
                    >
                      <Pencil size={17} />
                    </button>
                    <button
                      className="iconButton"
                      aria-label={'删除 ' + row.date}
                      onClick={() => remove('days', i)}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </div>
              )
            })
            .reverse()}
        {tab === 1 &&
          p.moods
            .slice(-limit)
            .map((row, pos) => {
              const i = Math.max(0, p.moods.length - limit) + pos
              return (
                <div className="log" key={row.time + i}>
                  <div>
                    <b>{stamp(row.time)}</b>
                    <small>{row.demo ? '演示感受' : '本人填写'}</small>
                  </div>
                  <div className="note">
                    心情{scale.mood[row.mood - 1]}　精力{scale.energy[row.energy - 1]}
                    {row.note && <small>{row.note}</small>}
                  </div>
                  <button
                    className="iconButton"
                    aria-label="删除感受"
                    onClick={() => remove('moods', i)}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              )
            })
            .reverse()}
        {tab === 2 &&
          p.feedback
            .slice(-limit)
            .map((row, pos) => {
              const i = Math.max(0, p.feedback.length - limit) + pos
              return (
                <div className="log" key={row.time + i}>
                  <div>
                    <b>{activities.find((a) => a.id === row.activityId)?.title}</b>
                    <small>{stamp(row.time)}</small>
                  </div>
                  <div className="note">
                    {ratings[row.rating + 1]}
                    {row.context && (
                      <small>
                        当时心情{scale.mood[row.context.mood - 1]}，精力
                        {scale.energy[row.context.energy - 1]}
                      </small>
                    )}
                  </div>
                  <button
                    className="iconButton"
                    aria-label="删除反馈"
                    onClick={() => remove('feedback', i)}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              )
            })
            .reverse()}
        {rows.length > limit && (
          <button className="secondary full" onClick={() => more(limit + 30)}>
            查看更多记录（还剩 {rows.length - limit} 条）
          </button>
        )}
      </section>
    </>
  )
}
export function AnalysisInfo({
  p,
  an,
  learned,
  go,
  feel,
}: {
  p: Profile
  an: Analysis & { report: Report }
  learned: boolean
  go: () => void
  feel: () => void
}) {
  const current = p.moods.findLast((item) => item.day === dateKey())
  return (
    <>
      <p className="reason">{an.title}。</p>
      {current && (
        <p>
          心情{scale.mood[current.mood - 1]}，精力{scale.energy[current.energy - 1]}。
          <span className="hint">{current.demo ? '来自演示档案' : '记录于 ' + stamp(current.time)}</span>
        </p>
      )}
      <h3>与平时相比</h3>
      <p>{an.summary}</p>
      {!!an.changes.length && (
        <div className="review">
          <b>{an.changes.join('、')}与平时差异较大</b>
          <p>先核对测量时间和数值。最近作息或活动有变化吗？你可以记下实际感受，留作回顾。</p>
          <button className="secondary" onClick={feel}>
            补充感受
          </button>
        </div>
      )}
      <details>
        <summary>怎样判断差异较大？</summary>
        <p className="hint">
          比较静息心率、睡眠、HRV 和静息呼吸频率。过去 {an.report.period} 天至少有 7
          天有效值且四分位距大于零时，当天数值低于下四分位数或高于上四分位数超过 1.5
          个四分位距才提示。这是统计标记，没有提示也不能排除健康问题。
        </p>
      </details>
      <p className="hint">
        基线按此前 {an.report.period} 天内各项有效记录的中位数计算，至少需 3
        天。今日步数可能还在增长。数据变化仅供回顾，无法判断疾病。
      </p>
      <h3>活动怎样排序？</h3>
      <p>
        {!p.personalize
          ? '你已关闭个性化推荐，目前展示默认活动。'
          : learned
            ? '本地岭回归模型已根据带有心情和精力的活动反馈学习偏好，结合近期评价调整顺序。'
            : '当前优先参考自评精力、心情和最近的活动评价。积累 3 条带有状态的反馈后，会用本地模型学习偏好。'}
      </p>
      {p.personalize && !!p.health?.interests?.length && (
        <p className="hint">
          优先展示你在健康档案中选择的兴趣方向（{p.health.interests.join('、')}），每个方向额外增加 2.5
          分排序权重。
        </p>
      )}
      <button className="secondary full" onClick={go}>
        查看健康记录
        <ChevronRight />
      </button>
    </>
  )
}
