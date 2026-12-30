import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  CheckCircle2,
  FlaskConical,
  LockKeyhole,
  Download,
  Upload,
  ClipboardCheck,
  Users,
  ChartNoAxesCombined,
} from 'lucide-react'
import { now } from '../model'
import type { Journey } from './types'
import { collectTrial, readTrial, combineTrials, withdraw, type TrialFile } from './trialData'
import { evaluateTrial, syntheticTrial, type TrialRow } from './trialModel'

type StudyProps = {
  data: Journey
  demo: boolean
  personalize: boolean
  account: () => void
  settings: () => void
  save: (data: Journey, msg: string) => Promise<boolean>
}
const metric = (v?: number | null) => (v == null ? '—' : v.toFixed(3))
const tabs = ['我的试用', '模拟评测', '团队验证'] as const

function Report({ rows, simulated = false }: { rows: TrialRow[]; simulated?: boolean }) {
  const report = useMemo(() => evaluateTrial(rows), [rows])
  const { participants: n, split, labels, macroF1, compared } = report
  const [index, select] = useState(labels.findIndex((l) => l.reason === '担心再痛'))
  const worry = labels.find((l) => l.reason === '担心再痛')!
  const l = labels[index]
  return (
    <div className="st-report">
      <section className="jt-panel st-stats">
        <div className="jt-title">
          <h2>
            {simulated ? '合成样本' : '独立反馈'} · {rows.length} 条
          </h2>
          <span>
            {n} 个{simulated ? '模拟' : ''}编号
          </span>
        </div>
        <div className="st-split" aria-label="数据划分">
          {(
            [
              ['训练', split.train],
              ['验证', split.validation],
              ['测试', split.test],
            ] as const
          ).map(([title, count]) => (
            <div key={title}>
              <span>{title}集</span>
              <strong>{count}</strong>
            </div>
          ))}
        </div>
        <p>
          {n < 2
            ? '按首次记录顺序划分。'
            : n === 2
              ? '一个编号按时间训练和验证，另一个用于测试。'
              : '按试用编号分组，三组人员编号互不重叠。'}
          仅在验证集选阈值，留出测试集比较结果。
        </p>
        <div className="jt-title">
          <h2>宏 F1</h2>
          <span>{compared} / 6 项可比</span>
        </div>
        {(
          [
            ['原有提示', macroF1.rules],
            ['v0.7', macroF1.tuned],
            ['v0.8', report.optimizedMacro],
          ] as const
        ).map(([title, value]) => (
          <div key={title} className="st-bar">
            <span>{title}</span>
            <div>
              <i style={{ width: 100 * (value ?? 0) + '%' }} />
            </div>
            <b>{metric(value)}</b>
          </div>
        ))}
        <p>
          {compared
            ? '只平均有足够训练样本且测试正负例都存在的因素。F1 综合查准率与召回率，越高越好。'
            : '暂无可比较的因素。横线表示数据不足，不能视为 0 分。'}
        </p>
        {worry.optimized && worry.tuned && (
          <div className="st-worry">
            <b>担心再痛 · 测试集</b>
            <span>v0.7 → v0.8</span>
            <div>
              误报
              <strong>
                {worry.tuned.fp} → {worry.optimized.fp}
              </strong>
            </div>
            <div>
              漏报
              <strong>
                {worry.tuned.fn} → {worry.optimized.fn}
              </strong>
            </div>
            <small>
              {worry.testYes + worry.testNo} 条有明确回答，另有{' '}
              {split.test - worry.testYes - worry.testNo} 条未明确回答。未提示但本人确认的记录计为漏报。
            </small>
          </div>
        )}
      </section>
      <section className="jt-panel st-labels">
        <div className="jt-title">
          <h2>六项原因核对</h2>
          <span>点选查看误判</span>
        </div>
        <div className="st-picker">
          {labels.map((label, i) => (
            <button key={label.reason} aria-pressed={i === index} onClick={() => select(i)}>
              <b>{label.reason}</b>
              <small>
                有影响 {label.positive} · 没影响 {label.negative}
              </small>
            </button>
          ))}
        </div>
        <div className="st-detail" aria-live="polite">
          <strong>
            {l.reason}　{l.policy}
          </strong>
          <p>
            有影响 / 没影响　训练 {l.trainYes}/{l.trainNo}　验证 {l.validationYes}/{l.validationNo}
            {'　'}测试 {l.testYes}/{l.testNo}
          </p>
          <p>
            {l.threshold === null
              ? l.status
              : 'v0.7 阈值 ' +
                l.threshold.toFixed(2) +
                '。' +
                (l.comparable ? '只核对已明确回答的因素。' : l.status)}
          </p>
          {l.rules && (
            <table>
              <thead>
                <tr>
                  {['测试表现', '原有提示', 'v0.7', 'v0.8'].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ['查准率', 'precision'],
                    ['召回率', 'recall'],
                    ['F1', 'f1'],
                    ['命中', 'tp'],
                    ['误报', 'fp'],
                    ['漏报', 'fn'],
                  ] as const
                ).map(([title, key]) => (
                  <tr key={key}>
                    <th>{title}</th>
                    {[l.rules, l.tuned, l.optimized].map((m, j) => (
                      <td key={j}>
                        {key === 'fp' || key === 'fn' || key === 'tp'
                          ? (m?.[key] ?? '—')
                          : metric(m?.[key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {l.bands.length > 0 && (
            <details className="st-proof">
              <summary>查看各组为什么提示或保留未知</summary>
              <p>
                按缩短、换方式和没去分组。每组显示确认顾虑有影响的次数 /
                明确回答数。先在训练集找线索，再用验证集复核。单凭既往疼痛不会提示担心再痛。
              </p>
              <table>
                <thead>
                  <tr>
                    <th>分组</th>
                    <th>训练</th>
                    <th>验证</th>
                    <th>结果</th>
                  </tr>
                </thead>
                <tbody>
                  {l.bands.map((b) => (
                    <tr key={b.outcome}>
                      <th>{b.outcome}</th>
                      <td>
                        {b.yes}/{b.train}
                      </td>
                      <td>
                        {b.hits}/{b.checked}
                      </td>
                      <td>{b.accepted ? '待核实' : '不提示'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>
                每组训练至少 4 条、至少 2 次有影响，平滑后的比例高于训练总体。验证组至少 2
                条，确认比例至少三分之一，平滑后还需超过三分之一和训练总体。没有通过时仍可本人补充。
              </p>
            </details>
          )}
          {l.fixed && (
            <details className="st-proof">
              <summary>固定阈值 0.65 的对照结果</summary>
              <p>
                F1 {metric(l.fixed.f1)}　误报 {l.fixed.fp}　漏报 {l.fixed.fn}　可比原因宏 F1{' '}
                {metric(macroF1.fixed)}
              </p>
            </details>
          )}
        </div>
      </section>
    </div>
  )
}

function Team() {
  const [files, setFiles] = useState<TrialFile[]>([])
  const [error, warn] = useState('')
  const [loading, busy] = useState(false)
  const rows = useMemo(() => combineTrials(files), [files])
  async function load(list: File[]) {
    if (!list.length) return
    warn('')
    busy(true)
    try {
      if (list.length + files.length > 50 || list.some((f) => f.size > 1024 * 1024))
        throw Error('一次最多 50 份文件，每份不超过 1 MiB。')
      const next = files.slice()
      for (const f of list) next.push(readTrial(await f.text()))
      combineTrials(next)
      setFiles(next)
    } catch (e) {
      warn(e instanceof Error ? e.message : '读取失败。')
    } finally {
      busy(false)
    }
  }
  return (
    <>
      <div className="st-banner">
        <div>
          <h2>
            <Users />
            汇总志愿者反馈
          </h2>
          <p>
            只接收本人同意分享的试用
            JSON。每人仅用一个试用编号和一份最新文件，重复编号会被拒绝。编号不能证明身份或数据真实性。
          </p>
          <p>仅在当前页面内存中计算，切换栏目即清空，不写入账户或上传。离线模型不更新个人建议。</p>
        </div>
        <div className="jt-buttons">
          <label className="jt-btn jt-main st-file">
            <Upload />
            导入试用文件
            <input
              disabled={loading}
              type="file"
              accept=".json"
              multiple
              aria-label="导入试用文件"
              onChange={(e) => {
                void load(Array.from(e.target.files ?? []))
                e.target.value = ''
              }}
            />
          </label>
          {!!files.length && (
            <button
              className="jt-btn"
              disabled={loading}
              onClick={() => {
                setFiles([])
                warn('')
              }}
            >
              清空
            </button>
          )}
        </div>
      </div>
      {error && (
        <p className="st-warning" role="alert">
          {error}
        </p>
      )}
      {files.length > 0 && (
        <>
          <div className="st-files">
            {files.map((f, i) => (
              <button
                className="jt-btn"
                key={f.participant}
                disabled={loading}
                onClick={() => {
                  setFiles(files.filter((x) => x !== f))
                  warn('')
                }}
              >
                移除 {i + 1} · {f.participant.slice(0, 8)}（{f.samples.length} 条）
              </button>
            ))}
          </div>
          <Report rows={rows} />
        </>
      )}
    </>
  )
}
function Personal({ data, demo, personalize, account, settings, save }: StudyProps) {
  const { study } = data
  const [agreed, agree] = useState(false)
  const [preview, show] = useState(false)
  const [busy, working] = useState(false)
  const personal = useMemo(() => collectTrial(data), [data])
  const { file, skipped, excluded } = personal
  const rows = useMemo(() => combineTrials([file]), [file])
  async function change(next: Journey, message: string) {
    working(true)
    try {
      if (await save(next, message)) {
        agree(false)
        show(false)
      }
    } finally {
      working(false)
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'trial-' + file.participant.slice(0, 8) + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    show(false)
  }
  if (demo || !study)
    return (
      <div className="jt-panel st-enrol">
        <h2>
          <LockKeyhole />
          先记录你的判断，再看 AI 的提示
        </h2>
        <p>
          自愿开启后，新手记中首次选择缩短、换方式或没去时，可以独立标明哪些因素有影响。可多选、跳过或更正。请照常生活，无需刻意改变活动。
        </p>
        <p>
          本机按账户保存试用编号、回答、时间和预测快照。特征会参考过去 28
          天的手记，已有手记不会直接变成试用样本。仅用于本机研究原因识别，未提供医学诊断。数据未加密，不会自动分享。
        </p>
        <p>
          随时暂停或退出。退出会删除本账户中的试用标记和独立回答副本，保留日常手记及确认的原因，已导出的文件需另行删除。
        </p>
        {demo ? (
          <button className="jt-btn jt-main" onClick={account}>
            登录后开始试用
          </button>
        ) : !personalize ? (
          <button className="jt-btn" onClick={settings}>
            需先开启个性化推荐
          </button>
        ) : (
          <>
            <label className="st-check">
              <input type="checkbox" checked={agreed} onChange={(e) => agree(e.target.checked)} />
              我自愿参加，允许用上述记录在本机训练和验证模型
            </label>
            <button
              className="jt-btn jt-main"
              disabled={!agreed || busy}
              onClick={() =>
                void change(
                  { ...data, study: { id: crypto.randomUUID(), startedAt: now(), paused: false } },
                  '已开启试用，随时可以暂停',
                )
              }
            >
              <ClipboardCheck />
              开启试用
            </button>
          </>
        )}
      </div>
    )
  return (
    <>
      <div className="st-banner">
        <div>
          <h2>
            <CheckCircle2 />
            {study.paused ? '试用已暂停' : !personalize ? '个性化已关闭' : '正在试用'} ·{' '}
            {file.samples.length} 条有效反馈
          </h2>
          <p>
            编号 {study.id.slice(0, 8)}　从 {new Date(study.startedAt).toLocaleDateString('zh-CN')}{' '}
            开始　跳过或不确定 {skipped} 条　更正或排除 {excluded} 条
          </p>
          <p>
            {!personalize
              ? '重新开启个性化推荐后才可采集和评测。'
              : study.paused
                ? '暂停期间不再收集新回答。已有独立反馈仍保留。'
                : '记录活动改变时，先回答哪些因素有影响，再看候选原因。未回答的因素保持未知。'}
          </p>
        </div>
        <div className="jt-buttons">
          {!personalize ? (
            <button className="jt-btn" onClick={settings}>
              打开偏好
            </button>
          ) : (
            !study.paused && (
              <a className="jt-btn jt-main" href="#journey">
                去记活动
                <ArrowUpRight />
              </a>
            )
          )}
          <button
            className="jt-btn"
            disabled={busy}
            onClick={() =>
              void change(
                { ...data, study: { ...study, paused: !study.paused } },
                study.paused ? '已恢复试用' : '采集已暂停',
              )
            }
          >
            {study.paused ? '恢复试用' : '暂停采集'}
          </button>
          <button
            className="jt-btn"
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  '退出并清除本账户的试用编号和独立反馈副本？日常手记及其中确认的原因会保留。已导出和分享的文件需另行删除。',
                )
              )
                void change(withdraw(data), '已清除试用记录，保留日常手记')
            }}
          >
            退出试用
          </button>
        </div>
      </div>
      {!!rows.length && (
        <section className="jt-panel st-export">
          <div className="jt-title">
            <h2>自愿分享给团队</h2>
            <button className="jt-btn" onClick={() => show(!preview)}>
              <Download />
              {preview ? '收起预览' : '预览试用文件'}
            </button>
          </div>
          {preview && (
            <>
              <p>
                包含随机编号、样本顺序、20
                项数值特征、原有提示和明确回答。未包含姓名、活动名、具体日期或原文。时段、意愿和不适历史仍可能被推断。文件未加密，请先核对内容和接收方。下载只保存到本机。
              </p>
              <pre>{JSON.stringify(file, null, 2)}</pre>
              <button className="jt-btn jt-main" onClick={download}>
                确认下载试用 JSON
              </button>
            </>
          )}
        </section>
      )}
      {personalize && <Report rows={rows} />}
    </>
  )
}

function Simulation() {
  const rows = useMemo(() => syntheticTrial(), [])
  return (
    <>
      <div className="st-banner">
        <div>
          <h2>
            <FlaskConical />
            担心再痛，还是另有原因？
          </h2>
          <p>
            用同一批模拟记录对比两个版本。点选原因查看误报和漏报，展开分组结果，了解哪些线索值得再问。
          </p>
        </div>
        <strong className="st-flag">仅合成数据 · 无真实用户结论</strong>
      </div>
      <Report rows={rows} simulated />
    </>
  )
}
export function Study(props: StudyProps) {
  const [tab, pick] = useState(props.demo ? 1 : 0)
  return (
    <div className="st-page">
      <div className="st-tabs">
        {tabs.map((title, i) => (
          <button key={title} aria-pressed={tab === i} onClick={() => pick(i)}>
            {title}
          </button>
        ))}
      </div>
      {tab === 0 ? <Personal {...props} /> : tab === 1 ? <Simulation /> : <Team />}
      <details className="jt-panel st-guide">
        <summary>
          <ChartNoAxesCombined />
          如何理解这次验证
        </summary>
        <p>
          原有提示取自回答前的快照，模拟时重放规则。v0.7 按验证集 F1 调整逻辑回归阈值。v0.8
          对担心再痛按活动变化分组复核，对时间和兴趣在验证集比较直接线索和逻辑回归。每项训练至少 12
          次明确回答，两类各至少 4 次。验证集两类各满 2 次才调参，担心再痛验证不足时不提示。
        </p>
        <p>
          这里评估离线候选策略。日常手记只在本机用个人历史验证担心再痛，其余原因保留既有个人模型和规则。两种评估不等同。
        </p>
        <p>
          预测为有影响的回答中，本人确认的比例是查准率。本人确认有影响的回答中，被提示覆盖的比例是召回率。只对已回答的因素计分。没有相应分母时显示横线。用同一批测试结果反复改模型会高估效果，下一轮应留出新记录。
        </p>
        <p>
          本页衡量模型与本人反馈的一致程度。事后回忆、未回答和选择性参与可能影响结果，不能证明因果关系。团队模型只用于评估。
        </p>
      </details>
    </div>
  )
}
