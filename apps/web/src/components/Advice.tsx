import type { JSX } from 'react'
import type { Suggestion } from '@wordsolv/solver-core'
import { useI18n, type I18n } from '../i18n'
import { reasonFor, usefulSuggestions } from '../state/position'
import type { Reply } from '../worker/protocol'

interface Props {
  reply: Reply | null
  /** False while `reply` belongs to an older position. */
  current: boolean
  played: string[]
  /** The user's own first words, if they can be entered now. */
  openings: string[]
  progress: string | null
  /** A practice game: the advice waits until it is asked for. */
  onReveal?: () => void
  onPick: (words: string[]) => void
}

function reasonText(s: Suggestion, reply: Reply, { t }: I18n): string {
  const reason = reasonFor(s, reply)
  if (reason.kind !== 'answer') return t(`advice.${reason.kind}`)
  if (reply.result.boards.length === 1) return t(reason.sure ? 'advice.answer' : 'advice.maybe')
  return t(reason.sure ? 'advice.answerOn' : 'advice.maybeOn', { boards: reason.boards.map((b) => b + 1).join(', ') })
}

/** The best word with its reason, and other good words. A tap enters a word. */
export function Advice({ reply, current, played, openings, progress, onReveal, onPick }: Props): JSX.Element {
  const i18n = useI18n()
  const { t } = i18n
  const words = reply ? usefulSuggestions(reply, played) : []
  const [best, ...others] = words
  return (
    <section className={`advice${current ? '' : ' old'}`} data-testid="suggestions" aria-live="polite" aria-busy={!current}>
      {onReveal ? (
        <button className="best" data-testid="hint" onClick={onReveal}><b>{t('advice.hint')}</b><small>{t('advice.hintText')}</small></button>
      ) : best && reply ? (
        <button className="best" data-testid="suggestion-0" disabled={!current} onClick={() => onPick([best.word])}>
          <b>{best.word}</b>
          <small>
            {current ? reasonText(best, reply, i18n) : t('game.thinking')}
          </small>
        </button>
      ) : (
        <p className="waiting">{progress ?? t('game.thinking')}</p>
      )}
      <div className="others">
        {openings.length > 0 && (onReveal || openings.join() !== best?.word) && (
          <button className="mine" data-testid="my-openings" onClick={() => onPick(openings)}>
            <b>{t('advice.mine')}</b>
            <small>{openings.join(', ')}</small>
          </button>
        )}
        {!onReveal && others.map((s, i) => (
          <button key={s.word} data-testid={`suggestion-${i + 1}`} disabled={!current} className={s.isCandidateFor.length > 0 ? 'hit' : ''} onClick={() => onPick([s.word])}>
            {s.word}
          </button>
        ))}
      </div>
    </section>
  )
}
