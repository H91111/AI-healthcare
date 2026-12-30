import { useState, useMemo, useEffect } from 'react'
import {
  ArrowRight,
  Bell,
  BellRing,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock3,
  Download,
  FileCheck2,
  History,
  Plus,
  ScanHeart,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import type { Entry, Profile } from './model'
import { dateKey, format } from './model'
import { metrics } from './Charts'
import { assess, names, type Period, type Report } from './insight'
import {
  compareTest,
  describe,
  orderedTests,
  originalLabel,
  progress,
  type FollowUp,
  type Retest,
} from './followup'
import { FinishForm, ReminderForm, RetestForm, SafetyNote } from './TrackForms'
import { Dialog } from './Dialog'
import { TrackingTrend } from './TrackingTrend'

type Props = {
  profile: Profile
  demo: boolean
  period: Period
  today: string
  selected?: string
  select: (id?: string) => void
  begin: (entry: Entry, report: Report) => void
  save: (all: FollowUp[], message: string) => Promise<boolean>
}
function when(utc: string) {
  return new Date(utc).toLocaleString('zh-CN', {
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}
function useClock() {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const update = () => tick(Date.now())
    const timer = setInterval(update, 10000)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return now
}
function byUrgency(items: FollowUp[], now: number) {
  return items
    .filter((t) => !t.closedAt)
    .sort((a, b) => {
      const rank = (f: FollowUp) =>
        f.dueAt && Date.parse(f.dueAt) <= now ? 0 : !f.retests.length ? 1 : 2
      return (
        rank(a) - rank(b) ||
        (a.dueAt ?? 'z').localeCompare(b.dueAt ?? 'z') ||
        b.startedAt.localeCompare(a.startedAt)
      )
    })
}

export function TrackingNotice({
  items,
  open,
  review,
}: {
  items: FollowUp[]
  open: (id?: string) => void
  review: boolean
}) {
  const now = useClock()
  const openItems = byUrgency(items, now)
  const first = openItems[0]
  if (!first && !review && !items.length) return null
  const due = openItems.filter((t) => progress(t, now) === '提醒到时').length
  const Icon = due ? BellRing : ClipboardList
  return (
    <button className={'ft-notice bar' + (due ? ' ft-due' : '')} onClick={() => open(first?.id)}>
      <Icon size={21} />
      <span>
        <b>
          {due
            ? due + ' 项复测提醒到时'
            : first
              ? '复测跟踪 · ' + openItems.length + ' 项进行中'
              : review
                ? '有读数值得复核'
                : '查看复测跟踪'}
        </b>
        <small>
          {first
            ? first.day +
              ' · ' +
              originalLabel(first) +
              (first.dueAt ? ' · 提醒 ' + when(first.dueAt) : '')
            : review
              ? '保存本次读数和基线，再对照复测结果。'
              : '已结束 ' + items.length + ' 项'}
        </small>
      </span>
      <ChevronRight size={18} />
    </button>
  )
}

function ObservationTable({ item, test }: { item: FollowUp; test?: Retest }) {
  return (
    <div className="ft-values">
      <div className="ft-valueRow ft-head">
        <span>指标</span>
        <span>首测</span>
        <span>本次复测</span>
        <span>提示线对照</span>
      </div>
      {compareTest(item, test).map((row) => {
        const { key, value, original, label, flagged, valueAfter } = row
        const { color, Icon } = metrics[key]
        return (
          <div className="ft-valueRow" key={key}>
            <strong>
              <i style={{ backgroundColor: color + '17', color }}>
                <Icon size={17} />
              </i>
              {key === 'resp' ? '静息呼吸' : key === 'hrv' ? 'HRV' : names[key]}
            </strong>
            <span className={original === 'low' || original === 'high' ? 'ft-warn' : ''}>
              {format(value, key)}
              {original === 'high' ? (
                <span aria-label="高于提示线"> ↑</span>
              ) : original === 'low' ? (
                <span aria-label="低于提示线"> ↓</span>
              ) : null}
            </span>
            <span className="ft-latest">{valueAfter == null ? '—' : format(valueAfter, key)}</span>
            <small className={flagged ? 'ft-flag' : ''}>{label}</small>
          </div>
        )
      })}
    </div>
  )
}
function DownloadNote({ item, demo, close }: { item: FollowUp; demo: boolean; close: () => void }) {
  function download() {
    const lines = [
      '知微守护 · ' + (demo ? '演示数据 · ' : '') + '复测跟踪摘要',
      '用途为个人记录回顾，不作医疗诊断。',
      '首测记录日 ' + item.day + '　基线窗口 ' + item.period + ' 天',
      '开始跟踪 ' + when(item.startedAt),
      '首测概况 ' + originalLabel(item) + (item.unusual ? '，含组合偏离提示' : ''),
      '',
    ]
    for (const r of item.initial) {
      lines.push(
        names[r.key] + '　' + format(r.value, r.key) + '　' + r.source + '录入 ' + when(r.recorded),
      )
      lines.push(
        '基线 ' +
          format(r.baseline, r.key) +
          '，有效 ' +
          r.count +
          ' 天。' +
          (r.low === null || r.high === null
            ? '无提示线'
            : '提示线约 ' + format(r.low, r.key) + ' 至 ' + format(r.high, r.key)),
      )
    }
    for (const t of orderedTests(item).reverse()) {
      lines.push(
        '',
        '复测 ' + when(t.measuredAt) + '　' + t.condition + '　自评 ' + t.feeling,
        '录入 ' + when(t.createdAt),
      )
      for (const row of compareTest(item, t))
        lines.push(names[row.key] + '　' + format(row.valueAfter, row.key) + '　' + row.label)
    }
    lines.push(
      '',
      item.closedAt ? '结束于 ' + when(item.closedAt) + '　' + item.outcome : '尚未结束',
      '复测读数没有计入原始日汇总。未记录不等于恢复，读数不能排除疾病。',
    )
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/plain;charset=utf-8' }),
    )
    a.download = '知微守护-' + (demo ? '演示-' : '') + '跟踪摘要-' + item.day + '.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1500)
    close()
  }
  return (
    <Dialog title="导出跟踪摘要" close={close}>
      <p>将下载此项跟踪的首测、基线、复测时间与数值、测量条件及感受。不会包含姓名、电话、病史或备注。</p>
      <p className="hint">文件没有加密，请妥善保管。恢复记录请使用完整 JSON 备份。</p>
      <button className="primary full" onClick={download}>
        下载 TXT 摘要
      </button>
    </Dialog>
  )
}
function CaseView({
  item,
  demo,
  replace,
  remove,
  now,
}: {
  item: FollowUp
  demo: boolean
  replace: (item: FollowUp, msg: string) => Promise<boolean>
  remove: () => void
  now: number
}) {
  const [form, show] = useState<'test' | 'due' | 'close' | 'download'>()
  const close = () => show(undefined)
  async function save(next: FollowUp, msg: string) {
    if (await replace(next, msg)) close()
  }
  const controls = { item, close, save }
  const tests = orderedTests(item)
  const latest = tests[0]
  const status = progress(item, now)
  return (
    <section className="ir-paper ft-case">
      <div className="bar ft-heading">
        <div>
          <small>首测记录日 · {item.day}</small>
          <h2>{originalLabel(item)}</h2>
        </div>
        <span className="ft-badge" data-due={status === '提醒到时'}>
          {status}
        </span>
      </div>
      <div className="ft-result">
        <div className="row">
          <ScanHeart size={19} />
          <b>{latest ? '最近复测 · ' + when(latest.measuredAt) : '已保留首测和当时的基线'}</b>
        </div>
        <p>{describe(item)}</p>
        {latest && (
          <small>
            {latest.condition} · {latest.feeling === '未填写' ? '未填写感受' : '感觉' + latest.feeling} ·
            本次为手动记录
          </small>
        )}
        {item.dueAt && (
          <span className="ft-reminder">
            <Bell size={15} />
            {status === '提醒到时' ? '提醒已到时' : '下次提醒'}　{when(item.dueAt)}
          </span>
        )}
        {item.closedAt && (
          <p>
            结束于 {when(item.closedAt)} · {item.outcome}
          </p>
        )}
      </div>
      {!item.closedAt && (
        <div className="ft-actions">
          <button className="primary" disabled={tests.length >= 100} onClick={() => show('test')}>
            <Plus size={17} />
            记录复测
          </button>
          <button className="secondary" onClick={() => show('due')}>
            <Bell size={16} />
            {item.dueAt ? '管理提醒' : '设置提醒'}
          </button>
          <button className="ft-end" onClick={() => show('close')}>
            <Check size={16} />
            结束跟踪
          </button>
        </div>
      )}
      {tests.length >= 100 && <p>本项已达 100 次复测上限。</p>}
      <ObservationTable item={item} test={latest} />
      <details className="ft-lines">
        <summary>
          首测基线与来源 · {item.period} 天窗口
          <ChevronDown size={16} />
        </summary>
        <p>
          跟踪开始于 {when(item.startedAt)}
          。首测信息独立保留，后续编辑或删除日记录不会更新这里的数值。提示线由个人历史记录计算，比较时使用未舍入的数值，不是医学参考范围。
        </p>
        {item.initial.map((r) => (
          <div key={r.key}>
            <b>{names[r.key]}</b>　
            {r.source === '演示' ? '演示数据' : r.source + '录入于 ' + when(r.recorded)}
            <small>
              有效 {r.count} 天 · 中位数 {format(r.baseline, r.key)} ·{' '}
              {r.low == null || r.high == null
                ? '无可用提示线'
                : '提示线约 ' + format(r.low, r.key) + ' 至 ' + format(r.high, r.key)}
            </small>
          </div>
        ))}
      </details>
      {tests.length >= 2 && <TrackingTrend item={item} />}
      <div className="bar ft-historyTitle">
        <h3 className="row">
          <History size={18} />
          跟踪时间线
        </h3>
        <small>{tests.length} 次复测</small>
      </div>
      <div className="ft-history">
        {item.closedAt && (
          <div>
            <b>{item.outcome}</b>
            <small>{when(item.closedAt)} · 已结束</small>
          </div>
        )}
        {tests.map((t, index) => (
          <details key={t.id}>
            <summary>
              <span>
                <b>第 {tests.length - index} 次复测</b>　{t.condition} ·{' '}
                {t.feeling === '未填写' ? '未填感受' : t.feeling}
                <small>{when(t.measuredAt)}</small>
              </span>
              <ChevronDown size={16} />
            </summary>
            <div className="ft-historyBody">
              <ObservationTable item={item} test={t} />
              {t.note && <p className="ft-note">{t.note}</p>}
              <div className="bar">
                <small>手动录入于 {when(t.createdAt)}</small>
                <button
                  className="ft-danger"
                  onClick={() => {
                    if (confirm('确认删除这次复测及备注？其他复测和首测会保留。'))
                      void save(
                        { ...item, retests: item.retests.filter((v) => v.id !== t.id) },
                        '已删除这次复测',
                      )
                  }}
                >
                  删除本次复测
                </button>
              </div>
            </div>
          </details>
        ))}
        <div>
          <b>开始跟踪</b>
          <small>
            {when(item.startedAt)} · {item.initial.length} 项首测指标{item.unusual ? ' · 组合偏离' : ''}
          </small>
        </div>
      </div>
      <div className="ft-footer bar">
        <button onClick={() => show('download')}>
          <Download size={16} />
          导出摘要
        </button>
        <button className="ft-danger" onClick={remove}>
          <Trash2 size={15} />
          删除跟踪
        </button>
      </div>
      {form === 'test' && <RetestForm {...controls} />}
      {form === 'due' && <ReminderForm {...controls} />}
      {form === 'close' && <FinishForm {...controls} />}
      {form === 'download' && <DownloadNote item={item} demo={demo} close={close} />}
    </section>
  )
}

export function Tracking({ profile, demo, period, today, selected, select, begin, save }: Props) {
  const items = profile.followUps ?? []
  const now = useClock()
  const open = byUrgency(items, now)
  const closed = items.filter((t) => t.closedAt).sort((a, b) => b.closedAt!.localeCompare(a.closedAt!))
  const [archivedTab, view] = useState(!open.length && !!closed.length)
  const chosen = items.find((t) => t.id === selected)
  const archive = chosen ? !!chosen.closedAt : archivedTab
  const active = archive ? closed : open
  const current = chosen ?? active[0]
  // Keep this case selected even when a different reminder becomes due during input.
  useEffect(() => {
    if (!chosen && current) select(current.id)
  }, [chosen, current, select])
  const candidates = useMemo(() => {
    const cutoff = dateKey(-27, new Date(today + 'T12:00:00'))
    const recent = profile.days.filter(
      (d) => d.date >= dateKey(-period - 29, new Date(today + 'T12:00:00')) && d.date <= today,
    )
    return recent
      .filter((e) => e.date >= cutoff && !profile.followUps?.some((f) => f.day === e.date))
      .reverse()
      .map((entry) => ({ entry, report: assess(recent, entry.date, period) }))
      .filter(({ report }) => report.flags.length || report.model?.unusual)
  }, [profile.days, profile.followUps, today, period])
  function choose(id?: string) {
    select(id)
    if (window.innerWidth < 821)
      requestAnimationFrame(() => document.querySelector('.ft-case')?.scrollIntoView({ block: 'start' }))
  }
  async function replace(next: FollowUp, message: string) {
    const ok = await save(
      items.map((t) => (t.id === next.id ? next : t)),
      message,
    )
    if (ok && next.closedAt) {
      view(true)
      select(next.id)
    }
    return ok
  }
  async function remove(item: FollowUp) {
    if (!confirm('确认删除此项跟踪、首测快照、全部复测和提醒？原日记录会保留。')) return
    if (
      await save(
        items.filter((v) => v.id !== item.id),
        '已删除跟踪',
      )
    ) {
      if (active.length === 1) view(!archive && closed.length > 0)
      select(undefined)
    }
  }
  return (
    <div className="ft">
      <div className="bar ft-lead">
        <span>
          {demo && <span className="ir-tag">演示档案</span>}复测与日汇总分开保存，提醒仅在程序内显示。
        </span>
        <a href="#safety">
          <ShieldCheck size={17} />
          进入安全演练
          <ChevronRight size={15} />
        </a>
      </div>
      <SafetyNote />
      <div className="ft-layout">
        <aside>
          <div className="ir-paper ft-list">
            <div className="ft-tabs">
              {['进行中', '已结束'].map((label, i) => (
                <button
                  key={label}
                  aria-pressed={Boolean(i) === archive}
                  onClick={() => {
                    view(!!i)
                    select(undefined)
                  }}
                >
                  {label} <b>{(i ? closed : open).length}</b>
                </button>
              ))}
            </div>
            <div className="ft-scroll">
              {active.map((item) => (
                <button
                  className="ft-choice"
                  key={item.id}
                  aria-pressed={current?.id === item.id}
                  onClick={() => choose(item.id)}
                >
                  <span>
                    <small>{item.day}</small>
                    <b>{originalLabel(item)}</b>
                  </span>
                  <span>
                    <em>{progress(item, now)}</em>
                    <small>{item.retests.length} 次复测</small>
                  </span>
                </button>
              ))}
              {!active.length && <p>{archive ? '还没有结束的跟踪。' : '暂无进行中的跟踪。'}</p>}
            </div>
          </div>
          <div className="ir-paper ft-candidates">
            <h2 className="row">
              <ClipboardList size={18} />
              近期偏离记录
            </h2>
            <p className="hint">最近 28 天 · 按各日此前 {period} 天比较</p>
            <div className="ft-scroll">
              {candidates.map(({ entry, report }) => (
                <button key={entry.date} onClick={() => begin(entry, report)}>
                  <span>
                    <b>{entry.date}</b>
                    <small>
                      {report.flags.length ? report.flags.map((k) => names[k]).join('、') : '组合偏离'}
                    </small>
                  </span>
                  <span>
                    开始跟踪
                    <Plus size={14} />
                  </span>
                </button>
              ))}
              {!candidates.length && <p>暂无新的偏离记录。也可在日常分析选择日期，自主发起跟踪。</p>}
            </div>
            <a href="#insights">
              查看日常分析
              <ArrowRight size={15} />
            </a>
          </div>
        </aside>
        {current ? (
          <CaseView
            key={current.id}
            item={current}
            demo={demo}
            now={now}
            replace={replace}
            remove={() => remove(current)}
          />
        ) : (
          <section className="ir-paper ft-empty">
            <span>
              <FileCheck2 size={34} />
            </span>
            <h2>{archive ? '结束的跟踪会保留在这里' : '从一条记录开始复测'}</h2>
            <p>
              {archive
                ? '可以查看历次读数、复测条件及结束原因。'
                : '在日常分析选好日期，或从近期偏离记录开始跟踪。首测与每次复测都能单独查看。'}
            </p>
            <div className="ft-route">
              <ClipboardList />
              保留首测
              <ChevronRight />
              <Clock3 />
              记录复测
              <ChevronRight />
              <History />
              对比变化
            </div>
            <a className="secondary" href="#insights">
              前往日常分析
              <ArrowRight size={16} />
            </a>
          </section>
        )}
      </div>
    </div>
  )
}
