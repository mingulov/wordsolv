import type { JSX } from 'react'
import { useState } from 'react'
import {
  newSemanticState, normalizeWord, parsePaste, serializeState,
  type Observation, type SemanticState,
} from '@wordsolv/semantic-core'
import { useI18n } from '../i18n'
import { loadSemanticSession, mergePaste, otherWindowsGame, saveSemanticSession } from '../state/semanticSession'
import { useAutosave } from '../state/useAutosave'
import { useSemanticSolver } from '../worker/useSemanticSolver'
import { Notice, type NoticeContent } from './Notice'
import { StorageWarning } from './StorageWarning'

const SUGGEST_LIMIT = 10

/** Rank feedback is the only kind this screen ever writes, but a pasted/imported
 * state can in principle carry `similarity` observations (see `types.ts`) — treat
 * those as rank-less for sorting/display rather than crashing on them. */
function rankOf(o: Observation): number | null {
  return o.feedback.kind === 'rank' ? o.feedback.rank : null
}

export function SemanticScreen({ onExit }: { onExit: () => void }): JSX.Element {
  const { t } = useI18n()
  const [session, setSession] = useState<SemanticState>(loadSemanticSession)
  const [word, setWord] = useState('')
  const [rank, setRank] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [pasteText, setPasteText] = useState('')
  const [pasteWarnings, setPasteWarnings] = useState<string[]>([])
  const [confirmingNew, setConfirmingNew] = useState(false)
  const [notice, setNotice] = useState<NoticeContent | null>(null)

  const { result, busy, error } = useSemanticSolver(session, SUGGEST_LIMIT)

  const saveStatus = useAutosave(session, {
    save: saveSemanticSession,
    changed: otherWindowsGame,
    adopt: (theirs) => {
      setSession(theirs)
      setNotice({ text: t('game.otherWindow') })
    },
  })

  /** Change the game and offer to take the change back. */
  const change = (next: SemanticState, text: string): void => {
    setSession(next)
    setNotice({ text, action: { label: t('notice.undo'), run: () => setSession(session) } })
  }

  const isKnown = (w: string): boolean =>
    session.observations.some((o) => o.word === w) || session.rejected.includes(w)

  const without = (w: string): SemanticState => ({
    ...session,
    observations: session.observations.filter((o) => o.word !== w),
    rejected: session.rejected.filter((r) => r !== w),
  })

  /** Put a word in its new place; if it was in the game already, this is a correction that can be undone. */
  const place = (w: string, next: SemanticState): void => {
    setFormError(null)
    setWord('')
    setRank('')
    if (isKnown(w)) change(next, t('semantic.corrected').replace('{word}', w))
    else setSession(next)
  }

  const addGuess = (): void => {
    const w = normalizeWord(word)
    if (w === '') return
    const trimmedRank = rank.trim()
    // Digits-only, so "2e3"/"0x10"/"3.5"/"-5" (all of which `Number()` would
    // otherwise happily parse) are rejected rather than silently accepted.
    if (!/^\d+$/.test(trimmedRank)) {
      setFormError(t('semantic.errRank'))
      return
    }
    const rankNum = Number(trimmedRank)
    if (!Number.isInteger(rankNum) || rankNum < 1) {
      setFormError(t('semantic.errRank'))
      return
    }
    const rest = without(w)
    place(w, { ...rest, observations: [...rest.observations, { word: w, feedback: { kind: 'rank', rank: rankNum } }] })
  }

  const addRejected = (): void => {
    const w = normalizeWord(word)
    if (w === '') return
    const rest = without(w)
    place(w, { ...rest, rejected: [...rest.rejected, w] })
  }

  const edit = (w: string, r: number | null): void => {
    setWord(w)
    setRank(r === null ? '' : String(r))
    setFormError(null)
  }

  const removeButton = (w: string): JSX.Element => (
    <button
      className="remove"
      data-testid={`remove-${w}`}
      aria-label={t('semantic.remove').replace('{word}', w)}
      onClick={() => change(without(w), t('semantic.removed').replace('{word}', w))}
    >
      ×
    </button>
  )

  const applyPaste = (): void => {
    try {
      const parsed = parsePaste(pasteText, session.providerId)
      if (parsed.state.observations.length + parsed.state.rejected.length === 0) {
        setFormError(t('semantic.pasteNothing'))
        return
      }
      setFormError(null)
      setPasteWarnings(parsed.warnings)
      const { state, added, replaced } = mergePaste(session, parsed.state)
      change(state, replaced ? t('semantic.pasteReplaced') : t('semantic.pasteMerged').replace('{n}', String(added)))
      setPasteText('')
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e))
    }
  }

  const sortedGuesses = [...session.observations].sort(
    (a, b) => (rankOf(a) ?? Number.POSITIVE_INFINITY) - (rankOf(b) ?? Number.POSITIVE_INFINITY),
  )
  const unvectorised = new Set(result?.unvectorised ?? [])
  const solved = result?.bestRank === 1
  const exported = serializeState(session)

  /** Clearing throws away guesses the user paid for, so an in-progress game asks
   * once. An empty board resets straight away — there is nothing to lose. */
  const startNewGame = (): void => {
    if (session.observations.length + session.rejected.length > 0 && !confirmingNew) {
      setConfirmingNew(true)
      return
    }
    setSession(newSemanticState(session.providerId))
    setWord('')
    setRank('')
    setFormError(null)
    setPasteText('')
    setPasteWarnings([])
    setConfirmingNew(false)
  }

  return (
    <div className="screen semantic">
      <div className="row">
        <button data-testid="semantic-back" onClick={onExit}>← {t('semantic.back')}</button>
        <h1 style={{ flex: 1 }}>{t('semantic.title')}</h1>
        <button data-testid="semantic-new" onClick={startNewGame}>
          {confirmingNew ? t('semantic.newConfirm') : t('semantic.new')}
        </button>
        {confirmingNew && (
          <button data-testid="semantic-new-cancel" onClick={() => setConfirmingNew(false)}>
            {t('semantic.cancel')}
          </button>
        )}
      </div>

      <StorageWarning status={saveStatus} />
      {error && <p className="banner error">{error}</p>}
      {busy && !result && <p className="banner">{t('semantic.loadingAssets')}</p>}
      {solved && <p className="banner" data-testid="semantic-solved">🎉 {t('semantic.solved')}</p>}

      <div className="row">
        <label htmlFor="semantic-word">
          {t('semantic.wordLabel')}
          <input
            id="semantic-word"
            data-testid="semantic-word"
            type="text"
            value={word}
            onChange={(e) => setWord(e.target.value)}
            autoCapitalize="off"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label htmlFor="semantic-rank">
          {t('semantic.rankLabel')}
          <input
            id="semantic-rank"
            data-testid="semantic-rank"
            type="text"
            inputMode="numeric"
            value={rank}
            onChange={(e) => setRank(e.target.value)}
          />
        </label>
        <button data-testid="semantic-add" onClick={addGuess}>{t('semantic.add')}</button>
        <button data-testid="semantic-notfound" onClick={addRejected}>{t('semantic.notFound')}</button>
      </div>
      {formError && <p role="alert" className="banner error">{formError}</p>}

      <section>
        <h2>{t('semantic.guesses')}</h2>
        <ul className="semantic-guesses">
          {sortedGuesses.map((o) => (
            <li key={o.word} data-testid="guess-row">
              <button className="guess-text" data-testid={`edit-${o.word}`} onClick={() => edit(o.word, rankOf(o))}>
                <strong>{o.word}</strong> <span>{rankOf(o) ?? '—'}</span>
              </button>
              {removeButton(o.word)}
              {unvectorised.has(o.word) && <span className="dim"> · {t('semantic.unvectorised')}</span>}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>{t('semantic.rejected')}</h2>
        <ul className="dim" data-testid="rejected-list">
          {session.rejected.map((w) => (
            <li key={w}>
              {w} {removeButton(w)}
            </li>
          ))}
        </ul>
      </section>

      <section className="suggestions" data-testid="suggestions">
        <h2>{t('semantic.suggestions')}</h2>
        {result && (
          <p className="dim">{result.regime === 'explore' ? t('semantic.exploreHint') : t('semantic.exploitHint')}</p>
        )}
        <ol>
          {result?.suggestions.map((s) => (
            <li key={s.word}>
              <strong>{s.word}</strong> <span className="dim">{s.source}</span>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2>{t('semantic.paste')}</h2>
        <p className="dim">{t('semantic.pasteHint')}</p>
        <textarea
          data-testid="semantic-paste-text"
          rows={4}
          style={{ width: '100%' }}
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
        />
        <button data-testid="semantic-paste-apply" onClick={applyPaste}>{t('semantic.pasteApply')}</button>
        {/* Pasting the whole game page always skips its header and footer text, so a
            per-line warning for each would make a correct paste look broken. Collapse
            them behind a summary the user can open if something really did go wrong. */}
        {pasteWarnings.length > 0 && (
          <details data-testid="semantic-paste-warnings">
            <summary>{t('semantic.pasteIgnored').replace('{n}', String(pasteWarnings.length))}</summary>
            {pasteWarnings.map((w) => <p key={w} className="banner warn">{w}</p>)}
          </details>
        )}
      </section>

      <section>
        <h2>{t('semantic.export')}</h2>
        <textarea data-testid="semantic-export-text" readOnly rows={4} style={{ width: '100%' }} value={exported} />
      </section>
      <Notice notice={notice} onClose={() => setNotice(null)} />
    </div>
  )
}
