import type { JSX } from 'react'
import { useEffect, useReducer, useRef, useState } from 'react'
import { solvedWordOf } from '@wordsolv/solver-core'
import { useSettings } from '../App'
import { useI18n } from '../i18n'
import { gameReducer, MAX_GUESSES, rowToColour, type GameUIState } from '../state/gameReducer'
import { loadSession, saveSession } from '../state/sessionStore'
import { dictUrlFor, m0UrlFor, m1UrlFor, type Session } from '../state/types'
import { useAutosave } from '../state/useAutosave'
import { useSolver } from '../worker/useSolver'
import { AboutDialog } from './AboutDialog'
import { BoardsGrid } from './BoardsGrid'
import { GuessInput } from './GuessInput'
import { GuessQualityPanel } from './GuessQualityPanel'
import { ImportExportDialog } from './ImportExportDialog'
import { Notice, type NoticeContent } from './Notice'
import { SettingsDialog } from './SettingsDialog'
import { StorageWarning } from './StorageWarning'
import { SuggestionsPanel } from './SuggestionsPanel'

const SUGGEST_DEBOUNCE_MS = 400

export function GameScreen({ session, onExit, onImported }: { session: Session; onExit: () => void; onImported: (s: Session) => void }): JSX.Element {
  const { t } = useI18n()
  const { settings } = useSettings()
  const [ui, dispatch] = useReducer(gameReducer, { session, undone: [] } satisfies GameUIState)
  const { reply, replyState, busy, progress, error, requestSuggest } = useSolver()
  const [prefill, setPrefill] = useState('')
  const [dialog, setDialog] = useState<'none' | 'io' | 'settings' | 'about'>('none')
  const [notice, setNotice] = useState<NoticeContent | null>(null)
  /** The stored copy that this window knows. */
  const base = useRef(session.updatedAt)

  const { state } = ui.session
  const colouring = rowToColour(ui.session)
  // An answer can belong to an older position, for example right after Undo: never use its board data then.
  const current = replyState === state ? reply : null
  const mode = settings.modeOverride === 'auto' ? ui.session.mode : settings.modeOverride

  useEffect(() => {
    if (colouring !== null) return // the new row has no colours yet
    const h = setTimeout(
      () => requestSuggest(state, mode, dictUrlFor(state), m0UrlFor(state), m1UrlFor(state)),
      state.guesses.length === 0 ? 0 : SUGGEST_DEBOUNCE_MS,
    )
    return () => clearTimeout(h)
  }, [state, mode, colouring, requestSuggest])

  const saveStatus = useAutosave(ui.session, {
    save: (s) => {
      const result = saveSession(s, base.current)
      if (typeof result === 'string') base.current = s.updatedAt
      return result
    },
    changed: () => {
      const stored = loadSession(session.id)
      return stored && stored.updatedAt !== base.current ? stored : null
    },
    adopt: (theirs) => {
      base.current = theirs.updatedAt
      dispatch({ type: 'replace', session: theirs })
      setNotice({ text: t('game.otherWindow') })
    },
  })

  const solvedCount = state.boards.filter((_, b) => solvedWordOf(state, b) !== null).length
  const left = state.maxGuesses - state.guesses.length
  const over = left <= 0 && colouring === null && solvedCount < state.boardCount
  const won = solvedCount === state.boardCount && state.boardCount > 0 && state.guesses.length > 0

  const progressText =
    progress === 'loading-dictionary' ? t('game.loadingDict')
    : progress === 'loading-book' ? t('game.loadingBook')
    : progress === 'building-table' ? t('game.buildingTable')
    : progress === 'rating-guesses' ? t('game.ratingGuesses')
    : null

  const contradictedBoards =
    current?.result.boards.flatMap((b, i) => (b.candidatesLeft === 0 && b.solvedWord === null ? [i] : [])) ?? []
  const unsolvedLeft = current?.result.boards.filter((b) => b.solvedWord === null).length ?? 0
  const allContradicted = contradictedBoards.length > 0 && contradictedBoards.length === unsolvedLeft

  return (
    <div className="screen">
      <div className="row">
        <button data-testid="game-back" onClick={onExit}>← {t('game.back')}</button>
        <span>
          {state.guesses.length} {t('game.of')} {state.maxGuesses} {t('game.guesses')}
        </span>
        <button data-testid="game-undo" onClick={() => dispatch({ type: 'undoLastGuess' })} disabled={state.guesses.length === 0}>
          {t('game.undo')}
        </button>
        {ui.undone.length > 0 && (
          <button data-testid="game-redo" onClick={() => dispatch({ type: 'redo' })}>{t('game.redo')}</button>
        )}
        <span style={{ flex: 1 }} />
        <button data-testid="export-open" onClick={() => setDialog('io')}>{t('dialog.importExport')}</button>
        <button data-testid="settings-open" onClick={() => setDialog('settings')}>{t('dialog.settings')}</button>
        <button data-testid="about-open" onClick={() => setDialog('about')}>{t('dialog.about')}</button>
      </div>

      <StorageWarning status={saveStatus} />
      {error && (
        <p className="banner error">
          {t('game.workerError')}: {error} ({state.language}-{state.wordLength})
          <button data-testid="game-retry" onClick={() => requestSuggest(state, mode, dictUrlFor(state), m0UrlFor(state), m1UrlFor(state))}>
            {t('game.retry')}
          </button>
        </p>
      )}
      {reply && reply.effectiveMode === 'lite' && mode === 'deep' && (
        <p className="banner warn">{t('game.liteFallback')}</p>
      )}
      {reply && reply.unknownGuesses.length > 0 && (
        <p className="banner warn">{t('game.unknownWord')} {reply.unknownGuesses.join(', ')}</p>
      )}
      {won && <p className="banner" data-testid="game-banner">🎉 {t('game.victory')} ({state.guesses.length} {t('game.guesses')})</p>}
      {over && (
        <p className="banner error" data-testid="game-banner">
          {t('game.gameOver')}{' '}
          {state.maxGuesses < MAX_GUESSES && (
            <button data-testid="add-guess" onClick={() => dispatch({ type: 'addGuess' })}>{t('game.oneMore')}</button>
          )}
        </p>
      )}
      {!won && !over && colouring === null && left === 1 && <p className="banner warn" data-testid="game-banner">⚠ {t('game.lastGuess')}</p>}

      {colouring !== null && (
        <p className="banner row" data-testid="colour-prompt">
          <span>{t('game.colourPrompt').replace('{word}', state.guesses[colouring])}</span>
          <button data-testid="colouring-done" onClick={() => dispatch({ type: 'finishColouring' })}>{t('game.done')}</button>
        </p>
      )}
      {!won && !over && colouring === null && (
        <>
          <SuggestionsPanel
            reply={reply}
            busy={busy || (!current && !error)}
            progressText={progressText}
            onPick={setPrefill}
            contradictedBoards={contradictedBoards}
            allContradicted={allContradicted}
          />
          <GuessInput
            language={state.language}
            wordLength={state.wordLength}
            prefill={prefill}
            onCommit={(word) => {
              setPrefill('')
              dispatch({ type: 'commitGuess', words: [word] })
            }}
          />
        </>
      )}

      <BoardsGrid session={ui.session} dispatch={dispatch} reply={current} />
      <GuessQualityPanel ratings={reply?.ratings ?? []} />

      <Notice notice={notice} onClose={() => setNotice(null)} />
      {dialog === 'io' && <ImportExportDialog session={ui.session} onClose={() => setDialog('none')} onImported={onImported} />}
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog('none')} />}
      {dialog === 'about' && <AboutDialog onClose={() => setDialog('none')} />}
    </div>
  )
}
