import { useMemo, useRef, useState } from 'react'
import { Check, Download, FileCheck2, FileUp, RotateCcw } from 'lucide-react'
import { Dialog } from './Dialog'
import { dateKey, type Profile } from './model'
import {
  dailyCSV,
  headers,
  maxBytes,
  parseBackup,
  parseCSV,
  planCSV,
  type ConflictRule,
  type CSVData,
} from './importer'
import './import.css'

function downloadCSV(text: string, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1500)
}

export function exportCSV(profile: Profile) {
  downloadCSV(dailyCSV(profile.days), '知微守护-身体数据-' + dateKey() + '.csv')
}

type Props = {
  profile: Profile
  close: () => void
  save: (p: Profile, message: string) => void
}
type Parsed =
  { name: string; csv: CSVData; backup?: never } | { name: string; csv?: never; backup: Profile }

function retestCount(profile: Profile) {
  return profile.followUps?.reduce((count, item) => count + item.retests.length, 0) ?? 0
}

function feedbackCount(profile: Profile) {
  return (
    profile.journey?.episodes.filter(
      (e) =>
        e.reasons.length ||
        e.denied?.length ||
        e.unsure ||
        (e.answers && Object.keys(e.answers).length),
    ).length ?? 0
  )
}

export default function ImportData({ profile, close, save }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<Parsed>()
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [replace, setReplace] = useState(false)
  const [rule, setRule] = useState<ConflictRule>('skip')
  const plan = useMemo(
    () => (file?.csv ? planCSV(profile.days, file.csv, rule) : null),
    [file, profile, rule],
  )
  const backup = file?.backup

  async function preview(selected: File) {
    setReading(true)
    setFile(undefined)
    setError('')
    setRule('skip')
    setReplace(false)
    try {
      const name = selected.name
      if (!/\.(json|csv)$/i.test(name)) throw new Error('请使用 .csv 或 .json 文件。')
      // Legacy JSON exports were pretty printed. Validate the compact payload separately.
      const max = /\.json$/i.test(name) ? maxBytes * 2 : maxBytes
      if (selected.size > max)
        throw new Error('文件超过 ' + max / 1024 / 1024 + ' MiB，请缩小文件后重试。')
      if (!selected.size) throw new Error('文件为空，请重新选择。')
      const buffer = await selected.arrayBuffer()
      let text: string
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
      } catch {
        throw new Error('请将文件另存为 UTF-8 编码后重试。')
      }
      setFile(
        /\.json$/i.test(name) ? { name, backup: parseBackup(text) } : { name, csv: parseCSV(text) },
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : '文件无法读取，请重新选择。')
    } finally {
      setReading(false)
    }
  }

  return (
    <Dialog title="导入数据" close={close}>
      <div className="importBox">
        <input
          type="file"
          ref={input}
          accept=".csv,.json"
          hidden
          aria-label="选择数据文件"
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (selected) void preview(selected)
          }}
        />
        {!file && (
          <>
            <p className="hint">
              用 CSV 补充身体记录，或用 v0.1 至 v0.9 的个人 JSON 备份恢复完整档案。确认前不会写入数据。
            </p>
            <button className="importSelect" onClick={() => input.current?.click()} disabled={reading}>
              <FileUp size={28} />
              {reading ? '正在读取…' : '选择文件'}
              <small>UTF-8 · CSV 最大 4 MiB · JSON 最大 8 MiB</small>
            </button>
            {error && <p role="alert">{error}</p>}
            <div className="bar importTemplate">
              <b>身体数据模板</b>
              <button
                className="row"
                onClick={() => downloadCSV(dailyCSV([]), '知微守护-导入模板.csv')}
              >
                <Download size={16} />
                下载 CSV 模板
              </button>
            </div>
            <div className="importSample">
              <span>{headers.join(',')}</span>
              <span>2025-01-15,68,07:30,6284,45.2,16.5</span>
            </div>
            <p className="hint">
              每天一行，日期必填，其余至少填一项，缺失值请留空。睡眠可填 07:30 或 7.5。HRV 只填 RMSSD
              值，静息呼吸频率和 HRV 最多保留 1 位小数。旧版 CSV 可直接导入。
            </p>
          </>
        )}
        {file && (
          <div className="importFilename">
            <FileCheck2 size={20} />
            <span>{file.name}</span>
            <button onClick={() => input.current?.click()}>重选文件</button>
          </div>
        )}
        {plan && file?.csv && (
          <>
            <div className="importStats" aria-live="polite">
              <span>
                新增 <b>{plan.added}</b>
              </span>
              <span>
                更新 <b>{plan.updated}</b>
              </span>
              <span>
                跳过 <b>{plan.skipped}</b>
              </span>
            </div>
            {file.csv.duplicates > 0 && (
              <p className="hint">文件内已合并 {file.csv.duplicates} 行同日记录。</p>
            )}
            {plan.overlap > 0 && (
              <fieldset className="importRules">
                <legend>已有 {plan.overlap} 天记录，如何处理？</legend>
                <label>
                  <input
                    type="radio"
                    name="merge"
                    checked={rule === 'skip'}
                    onChange={() => setRule('skip')}
                  />
                  跳过已有日期，保留原记录
                </label>
                <label>
                  <input
                    type="radio"
                    name="merge"
                    checked={rule === 'merge'}
                    onChange={() => setRule('merge')}
                  />
                  以文件中的非空值更新，空白项保留原值
                </label>
              </fieldset>
            )}
            <div className="importPreview importDays">
              <table>
                <thead>
                  <tr>
                    <th>日期</th>
                    <th>心率</th>
                    <th>睡眠</th>
                    <th>步数</th>
                    <th>HRV</th>
                    <th>呼吸</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.actions.slice(0, 30).map(({ entry, action }) => {
                    const min = entry.sleep == null ? null : Math.round(entry.sleep * 60)
                    return (
                      <tr key={entry.date}>
                        <td>{entry.date}</td>
                        <td data-label="静息心率">{entry.rhr ?? '—'}</td>
                        <td data-label="睡眠">
                          {min == null
                            ? '—'
                            : Math.floor(min / 60) + ':' + String(min % 60).padStart(2, '0')}
                        </td>
                        <td data-label="步数">{entry.steps ?? '—'}</td>
                        <td data-label="HRV">{entry.hrv ?? '—'}</td>
                        <td data-label="静息呼吸">{entry.resp ?? '—'}</td>
                        <td>{action}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <p className="hint">
              HRV 为 RMSSD（毫秒），静息心率和静息呼吸频率均按每分钟次数显示。短横线表示缺失。
            </p>
            {plan.actions.length > 30 && (
              <p className="hint">预览前 30 天，确认后处理全部 {plan.actions.length} 天。</p>
            )}
            {plan.tooMany ? (
              <p role="alert">导入后将超过 10,000 天，请缩小日期范围后重试。</p>
            ) : (
              plan.added + plan.updated === 0 && (
                <p role="status" className="hint">
                  当前选项不会改变已有数据。
                </p>
              )
            )}
            <button
              className="primary full"
              disabled={plan.tooMany || plan.added + plan.updated === 0}
              onClick={() =>
                save(
                  { ...profile, days: plan.days },
                  '已导入 ' + (plan.added + plan.updated) + ' 天身体数据',
                )
              }
            >
              <Check />
              确认导入
            </button>
          </>
        )}
        {backup && (
          <>
            <h3>恢复「{backup.name}」的个人档案</h3>
            <div className="importPreview" style={{ maxHeight: 'min(42dvh, 300px)' }}>
              <table>
                <thead>
                  <tr>
                    <th>记录</th>
                    <th>当前</th>
                    <th>恢复后</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>活动手记</td>
                    <td>{profile.journey?.episodes.length ?? 0}</td>
                    <td>{backup.journey?.episodes.length ?? 0}</td>
                  </tr>
                  <tr>
                    <td>含原因反馈的手记</td>
                    <td>{feedbackCount(profile)}</td>
                    <td>{feedbackCount(backup)}</td>
                  </tr>
                  <tr>
                    <td>不参与学习的手记</td>
                    <td>{profile.journey?.episodes.filter((e) => e.skipLearning).length ?? 0}</td>
                    <td>{backup.journey?.episodes.filter((e) => e.skipLearning).length ?? 0}</td>
                  </tr>
                  <tr>
                    <td>试用答卷（含跳过或作废）</td>
                    <td>{profile.journey?.episodes.filter((e) => e.trial).length ?? 0}</td>
                    <td>{backup.journey?.episodes.filter((e) => e.trial).length ?? 0}</td>
                  </tr>
                  <tr>
                    <td>兴趣档案</td>
                    <td>{profile.journey?.interests.length ?? 0}</td>
                    <td>{backup.journey?.interests.length ?? 0}</td>
                  </tr>
                  <tr>
                    <td>康复安排</td>
                    <td>{Number(!!profile.journey?.care)}</td>
                    <td>{Number(!!backup.journey?.care)}</td>
                  </tr>
                  <tr>
                    <td>跟踪（组）</td>
                    <td>{profile.followUps?.length ?? 0}</td>
                    <td>{backup.followUps?.length ?? 0}</td>
                  </tr>
                  <tr>
                    <td>复测（次）</td>
                    <td>{retestCount(profile)}</td>
                    <td>{retestCount(backup)}</td>
                  </tr>
                  {(['days', 'moods', 'feedback', 'events'] as const).map((key, i) => (
                    <tr key={key}>
                      <td>{['身体数据（天）', '感受', '活动反馈', '演练记录'][i]}</td>
                      <td>{profile[key].length}</td>
                      <td>{backup[key].length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="hint">
              恢复会替换当前档案、所有记录和偏好。备份中没有的内容会清除，包括活动手记、学习排除标记、试用设置与答卷、原因反馈与分析快照、兴趣、康复安排、跟踪与提醒。登录账号和密码保持不变。
              {backup.journey?.study && '备份中的试用会恢复为暂停状态，需本人主动继续才能再采集。'}
            </p>
            <label className="importConfirm">
              <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              我确认替换当前档案和全部记录
            </label>
            <button
              className="primary full"
              disabled={!replace}
              onClick={() => save(backup, '已恢复个人档案')}
            >
              <RotateCcw />
              确认恢复
            </button>
          </>
        )}
      </div>
    </Dialog>
  )
}
