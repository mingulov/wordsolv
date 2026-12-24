import type { JSX } from 'react'
import { useState, type Dispatch } from 'react'
import { recheckRowsOf, type GameAction } from '../state/gameReducer'
import type { Session } from '../state/types'
import type { ResultReply } from '../worker/protocol'
import { BoardCard } from './BoardCard'

interface Props {
  session: Session
  dispatch: Dispatch<GameAction>
  reply: ResultReply | null
}

export function BoardsGrid({ session, dispatch, reply }: Props): JSX.Element {
  const { state } = session
  const compact = state.boardCount > 4
  const [expandedBoard, setExpandedBoard] = useState(0)
  return (
    <div className={`boards${compact ? ' compact' : ''}`}>
      {state.boards.map((_, b) => (
        <BoardCard
          key={b}
          state={state}
          board={b}
          dispatch={dispatch}
          recheckRows={recheckRowsOf(session, b)}
          summary={reply?.result.boards[b] ?? null}
          contradiction={reply?.contradictions.find((c) => c.board === b)?.guessIndex ?? null}
          expanded={!compact || expandedBoard === b}
          onToggle={() => setExpandedBoard(b)}
          repairs={reply?.repairs.filter((r) => r.board === b) ?? []}
        />
      ))}
    </div>
  )
}
