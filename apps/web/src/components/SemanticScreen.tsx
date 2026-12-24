import type { CSSProperties, JSX } from 'react'
import { useRef, useState } from 'react'
import {
  newSemanticState, parsePaste, parseRank, parseWord, serializeState, type SemanticState,
} from '@wordsolv/semantic-core'
import { useSettings } from '../App'
import { useI18n } from '../i18n'
import { copyText } from '../state/clipboard'
import { VECTORS_BYTES } from '../state/semanticAssets'
import { loadSemanticSession, mergePaste, otherWindowsGame, saveSemanticSession } from '../state/semanticSession'
import { useAutosave } from '../state/useAutosave'
import { useSemanticSolver } from '../worker/useSemanticSolver'
import { Icon } from './Icon'
import { Notice, type NoticeContent } from './Notice'
import { SettingsDialog } from './SettingsDialog'
import { Sheet } from './Sheet'
import { StorageWarning } from './StorageWarning'

const SUGGEST_LIMIT = 10

/** Below this, the numbers of a finished game are not those of our model any more (recorded games: 0.63 and more). */
const OTHER_MODEL = 0.35

/** How far the bar of a guess reaches: numbers matter by their size, not by their difference. */
const nearness = (rank: number): number => Math.max(3, 100 * (1 - Math.log(rank) / Math.log(20_000)))
const megabytes = (bytes: number): number => Math.round(bytes / 1e6)
const heat = (rank: number): string => (rank > 1500 ? 'far' : rank > 300 ? 'warm' : 'near')

export function SemanticScreen({ onExit }: { onExit: () => void }): JSX.Element {
  const { t } = useI18n()
  const [session, setSession] = useState<SemanticState>(loadSemanticSession)
  const [word, setWord] = useState('')
  const [rank, setRank] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [pasteText, setPasteText] = useState('')
  const [pasteError, setPasteError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'paste' | 'settings' | null>(null)
  const rankRef = useRef<HTMLInputElement>(null)
  const [pasteWarnings, setPasteWarnings] = useState<string[]>([])
  const [confirmingNew, setConfirmingNew] = useState(false)
  const [notice, setNotice] = useState<NoticeContent | null>(null)

  const { settings: { contextoRefused }, update } = useSettings()
  const { result, busy, loaded, error, notKept, retry } = useSemanticSolver(session, contextoRefused, SUGGEST_LIMIT)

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
    setNotice({ text, action: { label: t('notice.undo'), run: () => { setSession(session); update({ contextoRefused }) } } })
  }

  const isKnown = (w: string): boolean =>
    session.observations.some((o) => o.word === w) || session.rejected.includes(w)

  const without = (w: string): SemanticState => ({
    ...session,
    observations: session.observations.filter((o) => o.word !== w),
    rejected: session.rejected.filter((r) => r !== w),
  })

  /** Words that the game does not know are never suggested again, unless it accepts them later. */
  const remember = ({ observations, rejected }: SemanticState): void => {
    const known = new Set(observations.map((o) => o.word))
    const words = [...new Set([...contextoRefused, ...rejected])].filter((w) => !known.has(w))
    if (words.join() !== contextoRefused.join()) update({ contextoRefused: words })
  }

  /** Put a word in its new place; if it was in the game already, this is a correction that can be undone. */
  const place = (w: string, next: SemanticState): void => {
    setFormError(null)
    setWord('')
    setRank('')
    remember(next)
    if (isKnown(w)) return change(next, t('semantic.corrected', { word: w }))
    setSession(next)
    setNotice(null) // its Undo would take this word away, too
  }

  const addGuess = (): void => {
    const w = parseWord(word)
    const number = parseRank(rank)
    if (!w || !number) return setFormError(t(w ? 'semantic.errRank' : 'semantic.errWord'))
    const rest = without(w)
    place(w, { ...rest, observations: [...rest.observations, { word: w, feedback: { kind: 'rank', rank: number } }] })
  }

  const addRejected = (): void => {
    const w = parseWord(word)
    if (!w) return setFormError(t('semantic.errWord'))
    const rest = without(w)
    place(w, { ...rest, rejected: [...rest.rejected, w] })
  }

  const edit = (w: string, r: number | null): void => {
    setWord(w)
    setRank(r === null ? '' : String(r))
    setFormError(null)
    rankRef.current?.focus()
  }

  const removeButton = (w: string): JSX.Element => (
    <button
      className="ico remove"
      data-testid={`remove-${w}`}
      aria-label={t('semantic.remove', { word: w })}
      onClick={() => {
        update({ contextoRefused: contextoRefused.filter((r) => r !== w) })
        change(without(w), t('semantic.removed', { word: w }))
      }}
    >
      <Icon name="close" />
    </button>
  )

  const applyPaste = (): void => {
    try {
      const parsed = parsePaste(pasteText, session.providerId)
      if (parsed.state.observations.length + parsed.state.rejected.length === 0) {
        setPasteError(t('semantic.pasteNothing'))
        return
      }
      setFormError(null)
      setPasteWarnings(parsed.ignored)
      const { state, added, replaced } = mergePaste(session, parsed.state)
      remember(state)
      change(state, replaced ? t('semantic.pasteReplaced') : t('semantic.pasteMerged', { n: added }))
      setPasteText('')
      setDialog(null)
    } catch {
      setPasteError(t('import.broken'))
    }
  }

  const sortedGuesses = [...session.observations].sort(
    (a, b) => a.feedback.rank - b.feedback.rank,
  )
  /** Refused in earlier games. */
  const earlier = contextoRefused.filter((w) => !session.rejected.includes(w))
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

  const copy = (): void => void copyText(exported).then((ok) => ok && setNotice({ text: t('dialog.copied') }))

  return (
    <div className="app page semantic">
      <header className="bar">
        <button className="ico" data-testid="semantic-back" aria-label={t('game.back')} onClick={onExit}><Icon name="back" /></button>
        <h1>{t('semantic.title')}</h1>
        {confirmingNew && (
          <button className="btn small" data-testid="semantic-new-cancel" onClick={() => setConfirmingNew(false)}>{t('semantic.cancel')}</button>
        )}
        <button className={`btn small${confirmingNew ? ' danger' : ''}`} data-testid="semantic-new" onClick={startNewGame}>
          {confirmingNew ? t('semantic.newConfirm') : t('semantic.new')}
        </button>
        <button className="ico" data-testid="settings-open" aria-label={t('dialog.settings')} onClick={() => setDialog('settings')}><Icon name="settings" /></button>
      </header>

      <StorageWarning status={saveStatus} />
      {solved && <p className="banner good" data-testid="semantic-solved">{t('semantic.solved')}</p>}
      {(result?.agreement ?? 1) < OTHER_MODEL && <p className="banner warn" data-testid="other-model">{t('semantic.otherModel')}</p>}
      {notKept && <p className="banner warn" data-testid="not-kept">{t('semantic.notKept')}</p>}

      <form
        className="semantic-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (word.trim() !== '' && rank.trim() === '') rankRef.current?.focus()
          else addGuess()
        }}
      >
        <label>
          {t('semantic.wordLabel')}
          <input
            data-testid="semantic-word" type="text" value={word} enterKeyHint="next"
            autoCapitalize="off" autoComplete="off" spellCheck={false}
            onChange={(e) => setWord(e.target.value)}
          />
        </label>
        <label className="number">
          {t('semantic.rankLabel')}
          <input
            ref={rankRef} data-testid="semantic-rank" type="text" inputMode="numeric" enterKeyHint="done" autoComplete="off" value={rank}
            onChange={(e) => setRank(e.target.value)}
          />
        </label>
        <div className="actions">
          <button type="button" className="btn" data-testid="semantic-notfound" onClick={addRejected}>{t('semantic.notFound')}</button>
          <button type="submit" className="btn primary" data-testid="semantic-add">{t('semantic.add')}</button>
        </div>
      </form>
      {formError && <p role="alert" className="banner error">{formError}</p>}

      {!solved && (
        <section data-testid="suggestions" aria-busy={busy}>
          <h2>{t('semantic.suggestions')}</h2>
          {error && (
            <div className="banner error" role="alert">
              <p>{t(error === 'network' ? 'semantic.error' : 'error.engine')}</p>
              <button className="btn" data-testid="semantic-retry" onClick={retry}>{t('game.retry')}</button>
            </div>
          )}
          {result ? (
            <p className="dim">{t(result.regime === 'explore' ? 'semantic.exploreHint' : 'semantic.exploitHint')}</p>
          ) : (
            busy && (
              <div className="dim" role="status">
                <p>{loaded === null ? t('game.thinking') : t('semantic.loading', { a: megabytes(loaded), b: megabytes(VECTORS_BYTES) })}</p>
                {loaded !== null && <progress max={VECTORS_BYTES} value={loaded} data-testid="semantic-progress" />}
              </div>
            )
          )}
          <ul className={`chips${busy ? ' old' : ''}`}>
            {result?.suggestions.map((s) => (
              <li key={s.word}><button data-testid="semantic-suggestion" onClick={() => edit(s.word, null)}>{s.word}</button></li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>{t('semantic.guesses')}</h2>
        {sortedGuesses.length === 0 && <p className="dim">{t('semantic.empty')}</p>}
        <ul className="semantic-guesses">
          {sortedGuesses.map((o) => {
            const { rank } = o.feedback
            return (
              <li key={o.word} data-testid="guess-row">
                <button className={`guess-text ${heat(rank)}`} style={{ '--near': `${nearness(rank)}%` } as CSSProperties} data-testid={`edit-${o.word}`} onClick={() => edit(o.word, rank)}>
                  <strong>{o.word}</strong> <span>{rank}</span>
                </button>
                {removeButton(o.word)}
                {unvectorised.has(o.word) && <small className="dim">{t('semantic.unvectorised')}</small>}
              </li>
            )
          })}
        </ul>
        {session.rejected.length > 0 && <h3>{t('semantic.rejected')}</h3>}
        <ul className="chips rejected" data-testid="rejected-list">
          {session.rejected.map((w) => (
            <li key={w}>
              {w} {removeButton(w)}
            </li>
          ))}
        </ul>
        {earlier.length > 0 && (
          <details data-testid="earlier-refused">
            <summary>{t('semantic.earlier', { n: earlier.length })}</summary>
            <ul className="chips rejected">
              {earlier.map((w) => (
                <li key={w}>
                  {w}{' '}
                  <button
                    className="ico remove" data-testid={`forget-${w}`} aria-label={t('semantic.forget', { word: w })}
                    onClick={() => update({ contextoRefused: contextoRefused.filter((r) => r !== w) })}
                  >
                    <Icon name="close" />
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="actions">
          <button className="btn" data-testid="semantic-paste-open" onClick={() => setDialog('paste')}>{t('semantic.paste')}</button>
          {sortedGuesses.length > 0 && <button className="btn" data-testid="semantic-copy" onClick={copy}>{t('dialog.copy')}</button>}
        </div>
        {/* A pasted page always has a header and a footer, so a warning for each of their lines would make a
            correct paste look broken: keep them behind a summary. */}
        {pasteWarnings.length > 0 && (
          <details data-testid="semantic-paste-warnings">
            <summary>{t('semantic.pasteIgnored', { n: pasteWarnings.length })}</summary>
            {pasteWarnings.map((w) => <p key={w} className="dim">{w}</p>)}
          </details>
        )}
      </section>

      <Notice notice={notice} onClose={() => setNotice(null)} />
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
      {dialog === 'paste' && (
        <Sheet title={t('semantic.paste')} onClose={() => setDialog(null)}>
          <p className="dim">{t('semantic.pasteHint')}</p>
          <textarea
            data-testid="semantic-paste-text" rows={7} aria-label={t('semantic.paste')} value={pasteText}
            onChange={(e) => {
              setPasteError(null)
              setPasteText(e.target.value)
            }}
          />
          {pasteError && <p className="banner error" role="alert">{pasteError}</p>}
          <div className="actions">
            <button className="btn primary" data-testid="semantic-paste-apply" onClick={applyPaste}>{t('semantic.pasteApply')}</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
