import { useState } from 'react'
import { reasons, type Episode, type Reason } from './types'
import './trialCapture.css'

const factors = reasons.filter((r) => r !== '其他')
const choices = ['有影响', '没影响', '不清楚'] as const
type Choice = (typeof choices)[number]
const planKeys = ['activity', 'day', 'start', 'minutes', 'intent', 'conflict', 'outcome'] as const

// A correction can invalidate the original assessment, never overwrite it.
// Notes, follow-up questions and ratings are not pre-answer features.
export function reviseDraft(before: Episode, edits: Partial<Episode>): Episode {
  const next = { ...before, ...edits }
  const trial = before.trial
  if (trial && !trial.invalid) {
    const edited =
      planKeys.some((k) => before[k] !== next[k]) ||
      factors.some(
        (r) =>
          trial.yes.includes(r) !== next.reasons.includes(r) ||
          trial.no.includes(r) !== (next.denied ?? []).includes(r),
      )
    if (edited) next.trial = { ...trial, invalid: true }
  }
  return next
}

// Deliberately receives no predictions, notes or previous answers.
export function TrialCapture({
  activity,
  outcome,
  finish,
}: Pick<Episode, 'activity' | 'outcome'> & {
  finish: (yes: Reason[], no: Reason[]) => void
}) {
  const [answers, setAnswers] = useState<Partial<Record<Reason, Choice>>>({})
  const yes = factors.filter((r) => answers[r] === '有影响')
  const no = factors.filter((r) => answers[r] === '没影响')
  return (
    <section className="trial-capture" aria-label="试用独立反馈">
      <div>
        <strong>
          {activity} · {outcome}
        </strong>
        <p>回想做决定的那一刻，下面哪些因素影响了你？可以有多个原因，不确定的留在“不清楚”就好。</p>
      </div>
      <div>
        {factors.map((r) => (
          <div className="trial-choice" role="group" aria-label={r} key={r}>
            <strong>{r}</strong>
            {choices.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={r + ' ' + c}
                aria-pressed={(answers[r] ?? '不清楚') === c}
                onClick={() => setAnswers({ ...answers, [r]: c })}
              >
                {c}
              </button>
            ))}
          </div>
        ))}
      </div>
      <small>
        先记录你的判断，再显示分析提示。仅明确的答案可用于试用验证。跳过会清空本页选择，仍可正常写手记。
      </small>
      <div className="jt-buttons">
        <button type="button" className="jt-btn" onClick={() => finish([], [])}>
          跳过这次
        </button>
        <button type="button" className="jt-btn jt-main" onClick={() => finish(yes, no)}>
          确认并继续
        </button>
      </div>
    </section>
  )
}
