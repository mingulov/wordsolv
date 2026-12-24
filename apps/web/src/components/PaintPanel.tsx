import type { Dispatch, JSX } from 'react'
import type { TileRepair } from '@wordsolv/solver-core'
import { useI18n } from '../i18n'
import { isRowDerived, type GameAction } from '../state/gameReducer'
import type { Session } from '../state/types'
import { colourAt, colourName } from './Tiles'

interface Props {
  session: Session
  row: number
  repairs: TileRepair[]
  dispatch: Dispatch<GameAction>
  onDone: () => void
  /** Only for a word that was just entered. */
  onCancel?: () => void
}

/** Large tiles to set the colours of one word on every board that is not solved yet. */
export function PaintPanel({ session, row, repairs, dispatch, onDone, onCancel }: Props): JSX.Element {
  const { t } = useI18n()
  const { state, uncoloured = 0, opening } = session
  const word = state.guesses[row]
  const open = state.open ?? state.boardCount
  const boards = opening ? [open - 1] : state.boards.flatMap((_, b) => (b >= open || isRowDerived(state, b, row) ? [] : [b]))
  // Several words entered at once are coloured one after another; count the ones already done, too.
  const steps = (onCancel || opening) && uncoloured > 0 ? state.guesses.length : 1
  return (
    <section className={`paint${boards.length > 4 ? ' many' : ''}`} data-testid="paint" aria-label={t('paint.title', { word })}>
      <h2>{t('paint.title', { word: word.toUpperCase() })}</h2>
      <p>{opening && `${t('paint.opened', { n: open })} `}{steps > 1 && uncoloured > 1 ? t('paint.step', { a: row + 1, b: steps }) : t('paint.hint')}</p>
      <div className="paint-boards" style={{ '--len': state.wordLength } as React.CSSProperties}>
        {boards.map((b) => (
          <div className="paint-row" key={b}>
            {state.boardCount > 1 && <em aria-label={t('board.n', { n: b + 1 })}>{b + 1}</em>}
            {Array.from(word, (ch, pos) => {
              const colour = colourAt(state.boards[b].feedback[row], pos)
              const suspect = repairs.some((r) => r.board === b && r.guessIndex === row && r.pos === pos)
              return (
                <button
                  key={pos}
                  className={`tile t${colour}${suspect ? ' suspect' : ''}`}
                  data-testid={`tile-${b}-${row}-${pos}`}
                  data-colour={colour}
                  aria-label={`${ch} — ${colourName(colour, t)}`}
                  onClick={() => dispatch({ type: 'cycleTile', board: b, row, pos })}
                >
                  {ch}
                </button>
              )
            })}
          </div>
        ))}
      </div>
      <div className="actions">
        {onCancel && <button className="btn" data-testid="colouring-cancel" onClick={onCancel}>{t('paint.cancel')}</button>}
        <button className="btn primary" data-testid="colouring-done" onClick={onDone}>{t('paint.done')}</button>
      </div>
    </section>
  )
}
