import type { JSX } from 'react'
import { useEffect, useReducer, useRef, useState } from 'react'
import { normalizeWord, solvedWordOf } from '@wordsolv/solver-core'
import { useSettings } from '../App'
import { useI18n } from '../i18n'
import { gameName } from '../state/gameName'
import { gameReducer, MAX_GUESSES, rowToColour, solveRowOf, type GameUIState } from '../state/gameReducer'
import { certainColours, deadLetters } from '../state/position'
import { canPastePicture, pastePictures, usePastedPictures } from '../state/pictures'
import { loadSession, saveSession } from '../state/sessionStore'
import { openingsKey } from '../state/settingsStore'
import { dictUrlFor, m0UrlFor, m1UrlFor, type Session } from '../state/types'
import { useAutosave } from '../state/useAutosave'
import { useSolver } from '../worker/useSolver'
import { AboutDialog } from './AboutDialog'
import { Advice } from './Advice'
import { Board, MiniBoard } from './Board'
import { BoardSheet } from './BoardSheet'
import { Entry } from './Entry'
import { Icon } from './Icon'
import { ImportExportDialog } from './ImportExportDialog'
import { Notice, type NoticeContent } from './Notice'
import { OpeningsSheet } from './OpeningsSheet'
import { PaintPanel } from './PaintPanel'
import { PictureButton } from './PictureButton'
import { QualitySheet } from './QualitySheet'
import { ReadSheet } from './ReadSheet'
import { SettingsDialog } from './SettingsDialog'
import { Sheet } from './Sheet'
import { StorageWarning } from './StorageWarning'

const SUGGEST_DEBOUNCE_MS = 150
/** With more boards than this, each one is only a small map of its colours. */
const MAX_FULL_BOARDS = 4

type Dialog = 'menu' | 'quality' | 'openings' | 'io' | 'settings' | 'about' | { board: number }

interface Props {
  session: Session
  onExit: () => void
  /** Continue with another game: an imported one. */
  onImported: (s: Session) => void
  /** Start a new game of the same kind. */
  onAgain: (finished: Session) => void
}

export function GameScreen({ session, onExit, onImported, onAgain }: Props): JSX.Element {
  const i18n = useI18n()
  const { t, n } = i18n
  const { settings } = useSettings()
  const [ui, dispatch] = useReducer(gameReducer, { session, undone: [] } satisfies GameUIState)
  const { reply, replyState, progress, error, requestSuggest } = useSolver()
  const [typed, setTyped] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [notice, setNotice] = useState<NoticeContent | null>(null)
  const [pictures, setPictures] = useState<Blob[] | null>(null)
  /** A word that is in the list already: entering it once more adds it anyway. */
  const repeated = useRef<string | null>(null)
  /** Words the user was already told about. */
  const unknown = useRef(new Set(session.state.guesses))
  /** The stored copy that this window knows. */
  const base = useRef(session.updatedAt)

  const { state } = ui.session
  const colouring = rowToColour(ui.session)
  /** The row whose colours are being set, or null. */
  const painting = colouring ?? (editing !== null && editing < state.guesses.length ? editing : null)
  // An answer can belong to an older position, for example right after Undo: never use its board data then.
  const current = replyState === state ? reply : null

  const request = (): void => requestSuggest(state, 'lite', dictUrlFor(state), m0UrlFor(state), m1UrlFor(state))
  useEffect(() => {
    if (painting !== null || replyState === state) return
    const h = setTimeout(request, state.guesses.length === 0 ? 0 : SUGGEST_DEBOUNCE_MS)
    return () => clearTimeout(h)
  }, [state, painting, replyState, requestSuggest])

  useEffect(() => {
    const word = current?.unknownGuesses.find((w) => !unknown.current.has(w))
    if (!word) return
    unknown.current.add(word)
    setNotice({ text: t('entry.unknown', { word }) })
  }, [current, t])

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

  const solved = state.boards.map((_, b) => solvedWordOf(state, b) !== null)
  const left = state.maxGuesses - state.guesses.length
  const won = colouring === null && solved.every(Boolean)
  const over = colouring === null && !won && left <= 0

  const enter = (words: string[]): void => {
    const colours = state.boards.map((_, b) => certainColours(words[0], current?.result.boards[b]?.candidates ?? []))
    dispatch({ type: 'commitGuess', words, colours: words.length === 1 ? colours : undefined })
    setTyped('')
    setEditing(null)
    setNotice(null)
    repeated.current = null
  }

  const submit = (): void => {
    const word = normalizeWord(state.language, typed)
    if (word === null || word.length !== state.wordLength) {
      setNotice({ text: t('entry.short', { letters: n('n.letters', state.wordLength) }) })
    } else if (state.guesses.includes(word) && repeated.current !== word) {
      repeated.current = word
      setNotice({ text: t('entry.again', { word }) })
    } else {
      enter([word])
    }
  }

  const paste = async (): Promise<void> => {
    setDialog(null)
    const pasted = await pastePictures()
    if (pasted.length > 0) setPictures(pasted)
    else setNotice({ text: t('read.noPicture') })
  }
  usePastedPictures(setPictures)

  /** Take over the position from a picture; it can be taken back. */
  const updateFrom = (next: Session): void => {
    const before = ui.session
    setPictures(null)
    setTyped('')
    setEditing(null)
    dispatch({ type: 'replace', session: next })
    setNotice({ text: t('read.updated'), action: { label: t('notice.undo'), run: () => dispatch({ type: 'replace', session: { ...before, updatedAt: Date.now() } }) } })
  }

  const conflictOf = (b: number): number | null => current?.contradictions.find((c) => c.board === b)?.guessIndex ?? null
  const boardProps = (b: number) => ({
    session: ui.session,
    board: b,
    summary: current?.result.boards[b] ?? null,
    conflict: conflictOf(b),
    onOpen: () => setDialog({ board: b }),
    onEditRow: (row: number) => {
      setDialog(null)
      setEditing(row)
    },
  })
  const openBoards = solved.flatMap((s, b) => (s ? [] : [b]))
  const noWords = openBoards.filter((b) => current?.result.boards[b]?.candidatesLeft === 0)

  const openings = settings.openings[openingsKey(state)] ?? []
  const canOpen = state.guesses.length === 0 && openings.length <= state.maxGuesses ? openings : []

  const full = state.boardCount <= MAX_FULL_BOARDS
  /** Two solved boards side by side need little room. */
  const collapsed = (b: number): boolean => {
    const pair = [b - (b % 2), b - (b % 2) + 1].filter((x) => x < state.boardCount)
    return state.boardCount > 2 && !solved.every(Boolean) && pair.every((x) => solved[x])
  }
  const rowSizes = state.boardCount > 2 && full
    ? Array.from({ length: Math.ceil(state.boardCount / 2) }, (_, r) => (collapsed(r * 2) ? 'auto' : 'minmax(0, 1fr)')).join(' ')
    : undefined

  const panel = (): JSX.Element => {
    if (painting !== null)
      return (
        <PaintPanel
          session={ui.session}
          row={painting}
          repairs={current?.repairs ?? []}
          dispatch={dispatch}
          onDone={() => (colouring !== null ? dispatch({ type: 'finishColouring' }) : setEditing(null))}
          onCancel={colouring === null ? undefined : () => {
            if (ui.session.uncoloured === 1) setTyped(state.guesses[colouring])
            dispatch({ type: 'cancelColouring' })
          }}
        />
      )
    if (won || over)
      return (
        <section className="result" data-testid="game-banner">
          <h2>{won ? `${t('game.victory')} ${n('n.guesses', Math.max(...state.boards.map((_, b) => solveRowOf(state, b))) + 1)}` : t('game.gameOver')}</h2>
          <div className="actions">
            {over && state.maxGuesses < MAX_GUESSES && (
              <button className="btn" data-testid="add-guess" onClick={() => dispatch({ type: 'addGuess' })}>{t('game.oneMore')}</button>
            )}
            <button className="btn primary" data-testid="game-again" onClick={() => onAgain(ui.session)}>{t('game.again')}</button>
          </div>
        </section>
      )
    return (
      <>
        {error ? (
          <div className="advice"><p className="waiting bad" role="alert">{t(error === 'network' ? 'error.network' : 'error.engine')}</p>
            <button className="btn" data-testid="game-retry" onClick={request}>{t('game.retry')}</button></div>
        ) : noWords.length > 0 && noWords.length === openBoards.length ? (
          <div className="advice" data-testid="no-match"><p className="waiting bad">{t('game.noMatch')}</p>
            <button className="btn" onClick={() => setDialog({ board: noWords[0] })}>{t('game.check')}</button></div>
        ) : (
          <Advice
            reply={reply}
            current={current !== null}
            played={state.guesses}
            openings={canOpen}
            progress={progress === 'loading-dictionary' ? t('game.loading') : null}
            onPick={enter}
          />
        )}
        <Entry
          language={state.language}
          length={state.wordLength}
          value={typed}
          dead={deadLetters(state)}
          onChange={setTyped}
          onEnter={submit}
        >
          <PictureButton className="btn square" label={t('read.title')} testId="picture" onPictures={setPictures}><Icon name="camera" /></PictureButton>
        </Entry>
      </>
    )
  }

  const menuItem = (to: Dialog, label: string, testId: string): JSX.Element => (
    <li><button data-testid={testId} onClick={() => setDialog(to)}>{label}</button></li>
  )

  return (
    <div className="app game" data-painting={painting !== null}>
      <header className="bar">
        <button className="ico" data-testid="game-back" aria-label={t('game.back')} onClick={onExit}><Icon name="back" /></button>
        <h1>{gameName(state, i18n)}</h1>
        <span className={`count${left <= 1 && !won ? ' few' : ''}`} data-testid="game-count">{t('game.count', { a: state.guesses.length, b: state.maxGuesses })}</span>
        {ui.undone.length > 0 && (
          <button className="ico" data-testid="game-redo" aria-label={t('game.redo')} onClick={() => dispatch({ type: 'redo' })}><Icon name="redo" /></button>
        )}
        <button className="ico" data-testid="game-undo" aria-label={t('game.undo')} disabled={state.guesses.length === 0} onClick={() => dispatch({ type: 'undoLastGuess' })}>
          <Icon name="undo" />
        </button>
        <button className="ico" data-testid="game-menu" aria-label={t('game.menu')} onClick={() => setDialog('menu')}><Icon name="more" /></button>
      </header>
      <StorageWarning status={saveStatus} />

      <main className={`boards ${full ? `b${state.boardCount}` : 'many'}`} style={{ gridTemplateRows: rowSizes }}>
        {state.boards.map((_, b) =>
          full
            ? <Board key={b} {...boardProps(b)} showNext={!won && !over && painting === null} collapsed={collapsed(b)} />
            : <MiniBoard key={b} {...boardProps(b)} />,
        )}
      </main>
      <div className="panel">{panel()}</div>

      <Notice notice={notice} onClose={() => setNotice(null)} />
      {pictures && <ReadSheet pictures={pictures} games={[ui.session]} onUpdate={updateFrom} onNew={onImported} onClose={() => setPictures(null)} />}
      {dialog === 'menu' && (
        <Sheet title={gameName(state, i18n)} onClose={() => setDialog(null)}>
          <ul className="menu">
            {canPastePicture() && <li><button data-testid="menu-paste" onClick={() => void paste()}>{t('read.paste')}</button></li>}
            {menuItem('quality', t('quality.title'), 'menu-quality')}
            {menuItem('openings', t('openings.title'), 'menu-openings')}
            {menuItem('io', t('dialog.importExport'), 'export-open')}
            {menuItem('settings', t('dialog.settings'), 'settings-open')}
            {menuItem('about', t('dialog.about'), 'about-open')}
          </ul>
        </Sheet>
      )}
      {dialog === 'quality' && <QualitySheet ratings={reply?.ratings.slice(0, state.guesses.length) ?? []} onClose={() => setDialog(null)} />}
      {dialog === 'openings' && <OpeningsSheet game={state} onClose={() => setDialog(null)} />}
      {dialog === 'io' && <ImportExportDialog session={ui.session} onClose={() => setDialog(null)} onImported={onImported} />}
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
      {dialog === 'about' && <AboutDialog onClose={() => setDialog(null)} />}
      {typeof dialog === 'object' && dialog !== null && (
        <BoardSheet
          {...boardProps(dialog.board)}
          repairs={current?.repairs.filter((r) => r.board === dialog.board) ?? []}
          dispatch={dispatch}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  )
}
