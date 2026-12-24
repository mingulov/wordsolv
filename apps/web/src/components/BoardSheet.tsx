import type { Dispatch, JSX } from 'react'
import type { TileRepair } from '@wordsolv/solver-core'
import { useI18n } from '../i18n'
import { solveRowOf, type GameAction } from '../state/gameReducer'
import { isClosed, Rows, type BoardProps } from './Board'
import { Sheet } from './Sheet'
import { colourName } from './Tiles'

const MAX_WORDS = 300

/** Everything about one board: its rows, the words that still fit, and help when none does. */
export function BoardSheet({ session, board, summary, quiet, conflict, repairs, dispatch, onEditRow, onClose }: Omit<BoardProps, 'onOpen'> & {
  repairs: TileRepair[]
  dispatch: Dispatch<GameAction>
  onClose: () => void
}): JSX.Element {
  const { t } = useI18n()
  const { state } = session
  const solved = solveRowOf(state, board)
  const none = conflict !== null || summary?.candidatesLeft === 0
  return (
    <Sheet title={state.boardCount > 1 ? t('board.n', { n: board + 1 }) : t('board.fits')} onClose={onClose}>
      {state.guesses.length > 0 && !isClosed(state, board) && (
        <div className="board big" style={{ '--len': state.wordLength } as React.CSSProperties}>
          <Rows session={session} board={board} conflict={conflict} onEditRow={onEditRow} showNext={false} />
        </div>
      )}
      {solved !== -1 ? (
        <p>{t('board.solved', { word: state.guesses[solved] })}</p>
      ) : isClosed(state, board) ? (
        <p>{t('board.closedHint')}</p>
      ) : !summary && quiet ? (
        <p>{t('board.quiet')}</p>
      ) : !summary ? (
        <p>{t(session.uncoloured ? 'board.waiting' : 'game.thinking')}</p>
      ) : none ? (
        <div data-testid="board-conflict">
          <p>{t(repairs.length > 0 ? 'board.conflict' : 'board.conflictHard')}</p>
          <ul className="fixes">
            {repairs.slice(0, 3).map((r) => (
              <li key={`${r.guessIndex}-${r.pos}-${r.to}`}>
                <button
                  data-testid="repair"
                  onClick={() => {
                    dispatch({ type: 'setTile', board, row: r.guessIndex, pos: r.pos, colour: r.to })
                    onClose()
                  }}
                >
                  {t('board.fix', {
                    word: state.guesses[r.guessIndex],
                    n: r.pos + 1,
                    letter: state.guesses[r.guessIndex][r.pos],
                    to: colourName(r.to, t),
                  })}
                </button>
              </li>
            ))}
          </ul>
          <p className="dim">{t('board.missing')}</p>
        </div>
      ) : (
        <>
          {state.boardCount > 1 && <h3>{t('board.fits')}</h3>}
          {summary.tier === 2 && <p className="dim">{t('board.rare')}</p>}
          <p className="words" data-testid="board-words">
            {summary.candidates.slice(0, MAX_WORDS).join(', ')}
            {summary.candidates.length > MAX_WORDS && ` ${t('board.more', { n: summary.candidates.length - MAX_WORDS })}`}
          </p>
        </>
      )}
    </Sheet>
  )
}
