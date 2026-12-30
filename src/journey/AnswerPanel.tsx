import { useState } from 'react'
import { Check, Minus, Sparkles, ChevronDown } from 'lucide-react'
import { reasons, type Episode, type Reason } from './types'
import { answerChange, blocked, review, questions } from './attribution'

export function AnswerPanel({
  row,
  patch,
  personalize,
}: {
  row: Episode
  patch: (v: Partial<Episode>) => void
  personalize: boolean
}) {
  const { factors, ask } = personalize ? review(row) : { factors: [], ask: [] }
  const [peek, toggle] = useState(false)
  const negatives = row.denied ?? []
  function mark(r: Reason, mode: 'yes' | 'no') {
    const yes = row.reasons.filter((x) => x !== r),
      no = negatives.filter((x) => x !== r)
    if (mode === 'yes' && !row.reasons.includes(r)) yes.push(r)
    if (mode === 'no' && !negatives.includes(r)) no.push(r)
    patch({
      reasons: yes,
      denied: no,
      primary: yes.includes(row.primary!) ? row.primary : undefined,
      unsure: yes.length ? undefined : row.unsure,
    })
  }
  const conflicts = factors.filter(
    (f) => f.ambiguous && !row.reasons.includes(f.reason) && !negatives.includes(f.reason),
  )
  return (
    <section className="ra-form">
      {personalize && ask.length > 0 && (
        <div className="ra-questions">
          <strong>
            <Sparkles size={16} />
            再想一想 <small>选答，不自动勾选原因</small>
          </strong>
          {ask.map((key) => (
            <div key={key}>
              <div>{questions[key].text}</div>
              <div className="jt-picks">
                {questions[key].options.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={row.answers?.[key] === option}
                    onClick={() => patch(answerChange(row, key, option))}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <div>
        <strong>哪些因素影响了决定？</strong>
        <small className="ra-caption">选中表示有影响，留空表示还没判断。</small>
        <div className="jt-picks">
          {reasons.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={row.reasons.includes(r)}
              disabled={blocked(row, r)}
              onClick={() => mark(r, 'yes')}
            >
              {row.reasons.includes(r) && <Check size={14} />}
              {r}
            </button>
          ))}
        </div>
        {blocked(row, '当时不适') && <small>当时无不适或之后才出现，暂不列为当时不适。</small>}
        {blocked(row, '担心再痛') && (
          <small>
            {row.answers?.impact === '有顾虑但没影响'
              ? '顾虑没有影响决定，不计入这项原因。'
              : '你已表示当时没有顾虑。'}
            {personalize && !row.unsure ? (
              '如需更正，可调整上方回答。'
            ) : (
              <button
                type="button"
                className="ra-toggle"
                onClick={() =>
                  patch({ answers: { ...row.answers, impact: undefined, worry: undefined } })
                }
              >
                清除顾虑回答
              </button>
            )}
          </small>
        )}
        <label className="jt-check ra-unsure">
          <input
            type="checkbox"
            checked={!!row.unsure}
            onChange={(e) =>
              patch({ unsure: e.target.checked || undefined, reasons: [], primary: undefined })
            }
          />
          暂时说不清原因
        </label>
      </div>
      {row.reasons.length > 1 && (
        <label>
          最影响决定的是哪一项？
          <select
            name="primary"
            value={row.primary ?? ''}
            onChange={(e) => patch({ primary: (e.target.value || undefined) as Reason | undefined })}
          >
            <option value="">没有主次 / 暂不指定</option>
            {row.reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
      )}
      <div className="ra-denied">
        <button className="ra-toggle" type="button" onClick={() => toggle(!peek)} aria-expanded={peek}>
          明确没影响的因素{negatives.length ? ' · ' + negatives.length + ' 项' : '（选填）'}
          <ChevronDown size={16} />
        </button>
        {(peek || !!negatives.length) && (
          <>
            <small>只选确定排除的项。未选的不会算作反例。</small>
            <div className="jt-picks">
              {reasons.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-label={'排除' + r}
                  aria-pressed={negatives.includes(r)}
                  disabled={row.reasons.includes(r)}
                  onClick={() => mark(r, 'no')}
                >
                  {negatives.includes(r) && <Minus size={14} />}
                  {r}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {personalize && factors.length > 0 && (
        <details className="ra-details">
          <summary>
            核对文字和线索{conflicts.length ? ' · 另有 ' + conflicts.length + ' 项需要澄清' : ''}
          </summary>
          <small>只供回忆。你亲自选的答案才会进入回顾。</small>
          {factors.map((f) => (
            <p key={f.reason}>
              <b>{f.reason}</b>　{[...f.forIt, ...f.against].join('。') || '表达不确定或相互矛盾'}
            </p>
          ))}
        </details>
      )}
    </section>
  )
}
