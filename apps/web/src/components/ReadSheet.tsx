import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import { normalizeWord, type GameState } from '@wordsolv/solver-core'
import { combine, continuesGame, gameOf, type ReadResult } from '@wordsolv/screen-reader'
import { useI18n } from '../i18n'
import { gameName } from '../state/gameName'
import { readPicture } from '../state/pictures'
import { newSession } from '../state/sessionStore'
import type { Session } from '../state/types'
import { PictureButton } from './PictureButton'
import { Sheet } from './Sheet'
import { colourAt, colourName } from './Tiles'

type Problem = 'nothing' | 'different' | 'broken' | 'network'

interface Props {
  pictures: Blob[]
  /** Games that the picture may continue, the most likely first. */
  games: Session[]
  onUpdate: (changed: Session) => void
  onNew: (session: Session) => void
  onClose: () => void
}

/** The game without words whose colours are not confirmed yet. */
function coloured({ state, uncoloured = 0 }: Session): GameState {
  const rows = state.guesses.length - uncoloured
  return { ...state, guesses: state.guesses.slice(0, rows), boards: state.boards.map((b) => ({ feedback: b.feedback.slice(0, rows) })) }
}

/** Shows what was read from pictures of a game. Nothing is used before the user has seen it and could correct it. */
export function ReadSheet({ pictures, games, onUpdate, onNew, onClose }: Props): JSX.Element {
  const i18n = useI18n()
  const { t, n } = i18n
  const [read, setRead] = useState<ReadResult | null>(null)
  const [reading, setReading] = useState(true)
  const [problem, setProblem] = useState<Problem | null>(null)
  const latest = useRef<ReadResult | null>(null)
  const closed = useRef(false)
  const show = (next: ReadResult | null): void => {
    latest.current = next
    setRead(next)
  }

  const add = async (more: Blob[]): Promise<void> => {
    setReading(true)
    setProblem(null)
    for (const picture of more) {
      const reply = await readPicture(picture)
      if (closed.current) return
      if ('error' in reply) setProblem(reply.error)
      else if (!reply.result) setProblem('nothing')
      else {
        const all = combine([...(latest.current ? [latest.current] : []), reply.result])
        if (all) show(all)
        else setProblem('different')
      }
    }
    setReading(false)
  }
  const started = useRef(false)
  useEffect(() => {
    closed.current = false
    if (!started.current) void add(pictures)
    started.current = true
    return () => { closed.current = true }
  }, [])

  const setWord = (row: number, word: string): void =>
    show({ ...read!, words: read!.words.map((w, r) => (r === row ? { word: word.toLowerCase(), sure: true } : w)) })
  const cycle = (board: number, row: number, pos: number): void => {
    const change = (p: number): number => p + (((colourAt(p, pos) + 1) % 3) - colourAt(p, pos)) * 3 ** pos
    show({ ...read!, boards: read!.boards.map((rows, b) => (b === board ? rows.map((p, r) => (r === row ? change(p) : p)) : rows)) })
  }
  const swapColours = (): void => {
    const swap = (p: number): number => Array.from({ length: read!.wordLength }, (_, i) => ((3 - colourAt(p, i)) % 3) * 3 ** i).reduce((a, b) => a + b, 0)
    show({ ...read!, boards: read!.boards.map((rows) => rows.map(swap)) })
  }

  const wrong = read ? read.words.map(({ word }) => normalizeWord(read.language, word)?.length !== read.wordLength) : []
  const use = (): JSX.Element | null => {
    if (!read || wrong.some(Boolean)) return null
    const clean = { ...read, words: read.words.map((w) => ({ ...w, word: normalizeWord(read.language, w.word)! })) }
    const { state } = gameOf(clean)
    const old = games.find((g) => continuesGame(coloured(g), state))
    const session = (base: Session, maxGuesses?: number): Session => {
      const { state: next, missing } = gameOf(clean, maxGuesses)
      const { id, name, mode } = base
      return { id, name, mode, state: next, updatedAt: Date.now(), ...(Object.keys(missing).length > 0 && { recheck: missing }) }
    }
    const fresh = (): void => onNew(session(newSession(state.language, state.wordLength, state.boardCount, undefined, 'auto')))
    return (
      <div className="actions sticky">
        <button className={old ? 'btn' : 'btn primary'} data-testid="read-new" onClick={fresh}>{t('game.again')}</button>
        {old && <button className="btn primary" data-testid="read-update" onClick={() => onUpdate(session(old, old.state.maxGuesses))}>{t('read.update')}</button>}
      </div>
    )
  }

  return (
    <Sheet title={read ? gameName({ ...read, boardCount: read.boards.length }, i18n) : t('read.title')} onClose={onClose}>
      {problem && <p className="banner warn" role="alert" data-testid="read-problem">{t(problem === 'network' ? 'error.network' : `read.${problem}`)}</p>}
      {read && (
        <div data-testid="read-result" className="read" style={{ '--len': read.wordLength } as React.CSSProperties}>
          <p className="dim">{t(read.words.every((w) => w.sure) ? 'read.check' : 'read.doubt')}</p>
          <div className="read-words">
            {read.words.map(({ word, sure }, r) => (
              <input
                key={r} data-testid={`read-word-${r}`} aria-label={t('read.word', { n: r + 1 })} value={word}
                className={sure ? '' : 'suspect'} aria-invalid={wrong[r]} size={read.wordLength} maxLength={read.wordLength}
                autoCapitalize="off" autoComplete="off" autoCorrect="off" spellCheck={false}
                onChange={(e) => setWord(r, e.target.value)}
              />
            ))}
          </div>
          {wrong.some(Boolean) && <p className="banner error" role="alert">{t('entry.short', { letters: n('n.letters', read.wordLength) })}</p>}
          <div className={`read-boards${read.boards.length === 1 ? ' one' : ''}`}>
            {read.boards.map((rows, b) => (
              <div key={b}>
                {rows.map((pattern, r) => (
                  <div className="tile-row" key={r}>
                    {Array.from({ length: read.wordLength }, (_, pos) => (
                      <button
                        key={pos} className={`tile t${colourAt(pattern, pos)}`} data-testid={`read-${b}-${r}-${pos}`} data-colour={colourAt(pattern, pos)}
                        aria-label={`${read.words[r].word[pos] ?? ''}: ${colourName(colourAt(pattern, pos), t)}`}
                        onClick={() => cycle(b, r, pos)}
                      >
                        {read.words[r].word[pos]}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {!read.coloursSure && <p className="banner warn" data-testid="read-colours">{t('read.colours')}</p>}
          <div className="actions">
            <button className="btn small" data-testid="read-swap" onClick={swapColours}>{t('read.swap')}</button>
            <PictureButton className="btn small" testId="read-add" onPictures={(p) => void add(p)}>{t('read.add')}</PictureButton>
          </div>
        </div>
      )}
      {reading ? <p className="waiting reading" role="status">{t('read.reading')}</p> : use()}
      {!read && !reading && (
        <div className="actions"><PictureButton className="btn primary" testId="read-again" onPictures={(p) => void add(p)}>{t('read.other')}</PictureButton></div>
      )}
      <p className="dim">{t('read.private')}</p>
    </Sheet>
  )
}
