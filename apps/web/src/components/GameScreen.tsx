import type { JSX } from 'react'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { allowedIn, normalizeWord, openPart, solvedWordOf } from '@wordsolv/solver-core'
import { useSettings } from '../App'
import { useI18n } from '../i18n'
import { gameName, kindKey } from '../state/gameName'
import { confirmed, gameReducer, MAX_GUESSES, ready, rowToColour, solveRowOf, type GameUIState } from '../state/gameReducer'
import { certainColours, deadLetters } from '../state/position'
import { canPastePicture, pastePictures, usePastedPictures } from '../state/pictures'
import { loadSession, saveSession, startGame } from '../state/sessionStore'
import { wordsKey } from '../state/settingsStore'
import { kindOf, type Session } from '../state/types'
import { useAutosave } from '../state/useAutosave'
import { useSolver } from '../worker/useSolver'
import { AboutDialog } from './AboutDialog'
import { Advice } from './Advice'
import { Board, MiniBoard } from './Board'
import { BoardSheet } from './BoardSheet'
import { Entry } from './Entry'
import { Icon } from './Icon'
import { ExportSheet } from './ExportSheet'
import { Notice, type NoticeContent } from './Notice'
import { OwnWordsSheet } from './OwnWordsSheet'
import { PaintPanel } from './PaintPanel'
import { FileButton } from './FileButton'
import { QualitySheet } from './QualitySheet'
import { ReadSheet } from './ReadSheet'
import { SettingsDialog } from './SettingsDialog'
import { Sheet } from './Sheet'
import { StorageWarning } from './StorageWarning'

const SUGGEST_DEBOUNCE_MS = 150
const NONE: string[] = []
/** With more boards than this, each one is only a small map of its colours. */
const MAX_FULL_BOARDS = 4

type Dialog = 'menu' | 'quality' | 'openings' | 'export' | 'settings' | 'about' | { board: number }

interface Props {
  session: Session
  onExit: () => void
  /** Continue with another game: a new one, or one from a picture. */
  onOpen: (s: Session) => void
}

export function GameScreen({ session, onExit, onOpen }: Props): JSX.Element {
  const i18n = useI18n()
  const { t, n } = i18n
  const { settings, update } = useSettings()
  const [ui, dispatch] = useReducer(gameReducer, { session: ready(session), undone: [] } satisfies GameUIState)
  const { reply, replyState, progress, error, requestSuggest } = useSolver()
  const [typed, setTyped] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [notice, setNotice] = useState<NoticeContent | null>(null)
  const [pictures, setPictures] = useState<Blob[] | null>(null)
  /** A word that is in the list already: entering it once more adds it anyway. */
  const repeated = useRef<string | null>(null)
  /** Words that were dealt with, one list per effect below. Those from before this visit never are. */
  const seen = useRef({ unknown: new Set(session.state.guesses), learned: new Set(session.state.guesses), accepted: new Set(session.state.guesses) })
  /** The stored copy that this window knows. */
  const base = useRef(session.updatedAt)

  const { state, answers } = ui.session
  const { openings = NONE, refused = NONE, learned = NONE } = {
    openings: settings.openings[wordsKey(state)], refused: settings.refused[wordsKey(state)], learned: settings.learned[wordsKey(state)],
  }
  /** What advice can be about. A new object, so new advice, also when the user's own words change. */
  const part = useMemo(() => ({ ...openPart(state) }), [state, refused, learned, openings[0]])
  /** A practice game keeps the advice to itself until this many words were played. */
  const [hintAt, setHintAt] = useState(-1)
  const colouring = rowToColour(ui.session)
  /** The row whose colours are being set, or null. */
  const painting = colouring ?? (editing !== null && editing < state.guesses.length ? editing : null)
  // An answer can belong to an older position, for example right after Undo: never use its board data then.
  const current = replyState === part ? reply : null

  const request = (): void => requestSuggest(part, refused, learned, openings[0])
  useEffect(() => {
    if (painting !== null || replyState === part) return
    const h = setTimeout(request, state.guesses.length === 0 ? 0 : SUGGEST_DEBOUNCE_MS)
    return () => clearTimeout(h)
  }, [part, painting, replyState, requestSuggest])

  useEffect(() => {
    const word = current?.unknownGuesses.find((w) => !seen.current.unknown.has(w))
    if (!word) return
    seen.current.unknown.add(word)
    setNotice({ text: t('entry.unknown', { word }) })
  }, [current, t])

  const setWords = (list: 'refused' | 'learned', words: string[]): void => update({ [list]: { ...settings[list], [wordsKey(state)]: words } })
  // An answer that we didn't know: remember it for the next games.
  useEffect(() => {
    const word = current?.unknownGuesses.find((w) => !seen.current.learned.has(w) && part.boards.some((_, b) => solvedWordOf(part, b) === w))
    if (!word || answers) return
    seen.current.learned.add(word)
    setWords('learned', [...learned, word])
  }, [current])
  // ... but not if the board is not solved by it after all, for example after Undo.
  const answered = useRef<string[]>([])
  useEffect(() => {
    const now = state.boards.flatMap((_, b) => solvedWordOf(state, b) ?? [])
    const gone = answered.current.filter((w) => !now.includes(w) && learned.includes(w))
    answered.current = now
    for (const w of gone) seen.current.learned.delete(w)
    if (gone.length > 0) setWords('learned', learned.filter((w) => !gone.includes(w)))
  }, [state])
  // A word that got colours was accepted, whatever the game said about it earlier.
  useEffect(() => {
    const words = state.guesses.slice(0, colouring ?? undefined).filter((w) => !seen.current.accepted.has(w))
    for (const w of words) seen.current.accepted.add(w)
    if (!answers && words.some((w) => refused.includes(w))) setWords('refused', refused.filter((w) => !words.includes(w)))
  }, [state, colouring])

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
  const quiet = answers !== undefined && !won && !over && hintAt !== state.guesses.length

  const enter = (words: string[]): void => {
    const colours = state.boards.map((_, b) => certainColours(words[0], current?.result.boards[b]?.candidates ?? []))
    dispatch({ type: 'commitGuess', words, colours: words.length === 1 ? colours : undefined })
    setTyped('')
    setEditing(null)
    setNotice(null)
    repeated.current = null
  }

  /** Take back the words that were just entered. Often the reason is that the game does not accept the word. */
  const cancel = (row: number): void => {
    dispatch({ type: 'cancelColouring' })
    if (ui.session.uncoloured !== 1) return
    const word = state.guesses[row]
    setTyped(word)
    if (refused.includes(word)) return
    const refuse = (): void => {
      setTyped('')
      setWords('refused', [...refused, word])
      setNotice({ text: t('entry.refused', { word }), action: { label: t('notice.undo'), run: () => setWords('refused', refused) } })
    }
    setNotice({ text: t('entry.cancelled', { word }), action: { label: t('entry.refuse'), run: refuse } })
  }

  const submit = (): void => {
    const word = normalizeWord(state.language, typed)
    if (word === null || word.length !== state.wordLength) {
      setNotice({ text: t('entry.short', { letters: n('n.letters', state.wordLength) }) })
    } else if (state.guesses.includes(word) && repeated.current !== word) {
      repeated.current = word
      setNotice({ text: t('entry.again', { word }) })
    } else if (answers && allowedIn(part)?.(word) === false) {
      setNotice({ text: t('entry.hard') }) // here, we are the game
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
  usePastedPictures((pasted) => !answers && setPictures(pasted))

  /** Take over the position from a picture; it can be taken back. */
  const updateFrom = (next: Session): void => {
    const before = ui.session
    setPictures(null)
    setTyped('')
    setEditing(null)
    dispatch({ type: 'replace', session: next })
    setNotice({ text: t('read.updated'), action: { label: t('notice.undo'), run: () => dispatch({ type: 'replace', session: { ...before, updatedAt: Date.now() } }) } })
  }

  const again = (): void => {
    const kind = kindOf(ui.session)
    const { last } = settings
    startGame(last && kindKey(last) === kindKey(kind) ? last : kind, onOpen, () => setNotice({ text: t('error.network') }))
  }

  const conflictOf = (b: number): number | null => current?.contradictions.find((c) => c.board === b)?.guessIndex ?? null
  const boardProps = (b: number) => ({
    session: ui.session,
    board: b,
    summary: quiet ? null : (current?.result.boards[b] ?? null),
    quiet,
    conflict: conflictOf(b),
    onOpen: () => setDialog({ board: b }),
    onEditRow: (row: number) => {
      setDialog(null)
      setEditing(row)
    },
  })
  const openBoards = solved.flatMap((s, b) => (s || b >= part.boardCount ? [] : [b]))
  const noWords = openBoards.filter((b) => current?.result.boards[b]?.candidatesLeft === 0)

  // In hard mode, the second word depends on the colours of the first.
  const firstWords = openings.filter((w) => !refused.includes(w)).slice(0, state.hard ? 1 : undefined)
  const canOpen = state.guesses.length === 0 && firstWords.length <= state.maxGuesses ? firstWords : []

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
          onDone={() => {
            setEditing(null)
            dispatch({ type: colouring !== null ? 'finishColouring' : 'finishEditing' })
          }}
          onCancel={colouring === null || ui.session.opening ? undefined : () => cancel(colouring)}
        />
      )
    if (won || over)
      return (
        <section className="result" data-testid="game-banner">
          <h2>{won ? `${t('game.victory')} ${n('n.guesses', Math.max(...state.boards.map((_, b) => solveRowOf(state, b))) + 1)}` : t('game.gameOver')}</h2>
          {over && answers && <p>{t('game.answers', { words: answers.filter((_, b) => !solved[b]).join(', ') })}</p>}
          <div className="actions">
            {over && !answers && state.maxGuesses < MAX_GUESSES && (
              <button className="btn" data-testid="add-guess" onClick={() => dispatch({ type: 'addGuess' })}>{t('game.oneMore')}</button>
            )}
            <button className="btn primary" data-testid="game-again" onClick={again}>{t('game.again')}</button>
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
            onReveal={quiet ? () => setHintAt(state.guesses.length) : undefined}
            progress={progress === 'loading-dictionary' ? t('game.loading') : null}
            onPick={enter}
          />
        )}
        <Entry
          language={state.language}
          length={state.wordLength}
          value={typed}
          dead={deadLetters(part)}
          onChange={setTyped}
          onEnter={submit}
        >
          {!answers && <FileButton className="btn square" label={t('read.title')} testId="picture" onFiles={setPictures}><Icon name="camera" /></FileButton>}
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
      {pictures && <ReadSheet pictures={pictures} games={[ui.session]} onUpdate={updateFrom} onNew={onOpen} onClose={() => setPictures(null)} />}
      {dialog === 'menu' && (
        <Sheet title={gameName(state, i18n)} onClose={() => setDialog(null)}>
          <ul className="menu">
            {canPastePicture() && !answers && <li><button data-testid="menu-paste" onClick={() => void paste()}>{t('read.paste')}</button></li>}
            {menuItem('quality', t('quality.title'), 'menu-quality')}
            {menuItem('openings', t('words.title'), 'menu-openings')}
            {menuItem('export', t('export.title'), 'export-open')}
            {menuItem('settings', t('dialog.settings'), 'settings-open')}
            {menuItem('about', t('dialog.about'), 'about-open')}
          </ul>
        </Sheet>
      )}
      {dialog === 'quality' && <QualitySheet ratings={state.guesses.length === 0 ? [] : current?.ratings ?? null} onClose={() => setDialog(null)} />}
      {dialog === 'openings' && <OwnWordsSheet game={state} onClose={() => setDialog(null)} />}
      {dialog === 'export' && <ExportSheet game={confirmed(ui.session)} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
      {dialog === 'about' && <AboutDialog game={state} onClose={() => setDialog(null)} />}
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
