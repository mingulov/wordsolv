import type { JSX } from 'react'
import type { BoardSummary } from '@wordsolv/solver-core'
import { useI18n, type I18n } from '../i18n'
import { recheckRowsOf, solveRowOf } from '../state/gameReducer'
import type { Session } from '../state/types'
import { colourAt, describeRow } from './Tiles'

export interface BoardProps {
  session: Session
  board: number
  /** null while the advice for this position is being calculated */
  summary: BoardSummary | null
  /** The row that rules out the last word. */
  conflict: number | null
  onOpen: () => void
  onEditRow: (row: number) => void
}

interface Status {
  text: string
  tone: 'hit' | 'bad' | 'dim'
}

export function statusOf({ session, board, summary, conflict }: Pick<BoardProps, 'session' | 'board' | 'summary' | 'conflict'>, { t, n }: I18n): Status {
  const solved = solveRowOf(session.state, board)
  if (solved !== -1) return { text: `✓ ${session.state.guesses[solved]}`, tone: 'hit' }
  if (recheckRowsOf(session, board).length > 0) return { text: t('board.recheck'), tone: 'bad' }
  if (conflict !== null || summary?.candidatesLeft === 0) return { text: t('board.none'), tone: 'bad' }
  if (!summary) return { text: '…', tone: 'dim' }
  if (summary.candidatesLeft === 1) return { text: summary.candidates[0], tone: 'hit' }
  if (summary.candidatesLeft === 2) return { text: summary.candidates.join(', '), tone: 'dim' }
  return { text: n('n.words', summary.candidatesLeft), tone: 'dim' }
}

/** Rows of a board. Rows after the solving one tell nothing, so they are left out. */
export function Rows({ session, board, conflict, onEditRow, showNext }: Pick<BoardProps, 'session' | 'board' | 'conflict' | 'onEditRow'> & { showNext: boolean }): JSX.Element {
  const { t } = useI18n()
  const { state } = session
  const solved = solveRowOf(state, board)
  const recheck = recheckRowsOf(session, board)
  const shown = solved === -1 ? state.guesses : state.guesses.slice(0, solved + 1)
  return (
    <>
      {shown.map((word, row) => {
        const pattern = state.boards[board].feedback[row]
        const mark = row === conflict ? ' conflict' : recheck.includes(row) ? ' recheck' : ''
        return (
          <button
            key={row}
            className={`tile-row${mark}`}
            data-testid={`row-${board}-${row}`}
            aria-label={`${describeRow(word, pattern, t)}. ${t('paint.edit', { word })}`}
            onClick={() => onEditRow(row)}
          >
            {Array.from(word, (ch, pos) => (
              <span key={pos} className={`tile t${colourAt(pattern, pos)}`}>{ch}</span>
            ))}
          </button>
        )
      })}
      {showNext && solved === -1 && (
        <div className="tile-row next" aria-hidden="true">
          {Array.from({ length: state.wordLength }, (_, i) => <span key={i} className="tile" />)}
        </div>
      )}
    </>
  )
}

export function Board(props: BoardProps & { showNext: boolean; collapsed: boolean }): JSX.Element {
  const i18n = useI18n()
  const { session, board, showNext, collapsed, onOpen } = props
  const { state } = session
  const status = statusOf(props, i18n)
  const rows = state.guesses.length + (showNext ? 1 : 0)
  return (
    <section
      className={`board${solveRowOf(state, board) !== -1 ? ' solved' : ''}${collapsed ? ' collapsed' : ''}`}
      style={{ '--len': state.wordLength, '--rows': Math.max(rows, 5) } as React.CSSProperties}
    >
      <button className="board-head" data-testid={`board-${board}`} aria-label={`${i18n.t('board.n', { n: board + 1 })}: ${status.text}`} onClick={onOpen}>
        {state.boardCount > 1 && <b>{board + 1}</b>}
        <span className={status.tone}>{status.text}</span>
      </button>
      <div className="rows">
        <Rows {...props} />
      </div>
    </section>
  )
}

/** A board among many: only its colours. A tap opens the whole board. */
export function MiniBoard(props: BoardProps): JSX.Element {
  const i18n = useI18n()
  const { session, board, summary, onOpen } = props
  const { state } = session
  const solved = solveRowOf(state, board)
  const status = statusOf(props, i18n)
  const short = solved !== -1 ? '✓' : status.tone === 'bad' ? '!' : (summary?.candidatesLeft ?? '…')
  return (
    <button
      className={`board mini${solved !== -1 ? ' solved' : ''}`}
      data-testid={`board-${board}`}
      aria-label={`${i18n.t('board.n', { n: board + 1 })}: ${status.text}`}
      style={{ '--len': state.wordLength } as React.CSSProperties}
      onClick={onOpen}
    >
      <span className="board-head">
        <b>{board + 1}</b>
        <span className={status.tone}>{short}</span>
      </span>
      <span className="rows">
        {state.boards[board].feedback.slice(0, solved === -1 ? undefined : solved + 1).map((pattern, row) => (
          <span className="tile-row" key={row}>
            {Array.from({ length: state.wordLength }, (_, pos) => <i key={pos} className={`t${colourAt(pattern, pos)}`} />)}
          </span>
        ))}
      </span>
    </button>
  )
}
