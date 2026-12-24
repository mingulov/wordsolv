import { allGreen, scoreGuess, solvedWordOf, type GameState } from '@wordsolv/solver-core'
import type { Session } from './types'

export const MAX_GUESSES = 50

export interface GameUIState {
  session: Session
  /** The game before each undo, newest last. Emptied by any other change. */
  undone: Session[]
}

export type GameAction =
  /** `colours`: per board, the colours to start with (only for a single word). */
  | { type: 'commitGuess'; words: string[]; colours?: number[] }
  /** The colours of the oldest uncoloured row are right. */
  | { type: 'finishColouring' }
  /** An older row was edited, and that is finished. */
  | { type: 'finishEditing' }
  /** Take the words without colours back. */
  | { type: 'cancelColouring' }
  | { type: 'cycleTile'; board: number; row: number; pos: number }
  | { type: 'setTile'; board: number; row: number; pos: number; colour: number }
  | { type: 'addGuess' }
  | { type: 'undoLastGuess' }
  | { type: 'redo' }
  /** Another window changed this game. */
  | { type: 'replace'; session: Session }

export function solveRowOf(state: GameState, board: number): number {
  return state.boards[board].feedback.indexOf(allGreen(state.wordLength))
}

/** Rows strictly after a board's solving row are auto-derived and locked. */
export function isRowDerived(state: GameState, board: number, row: number): boolean {
  const sr = solveRowOf(state, board)
  return sr !== -1 && row > sr
}

/** Rows the user should check; a solved board needs no check. */
export function recheckRowsOf(session: Session, board: number): number[] {
  return solveRowOf(session.state, board) === -1 ? (session.recheck?.[board] ?? []) : []
}

/** The row that waits for its colours, or null. */
export function rowToColour(session: Session): number | null {
  return session.uncoloured ? session.state.guesses.length - session.uncoloured : null
}

function copyOf(session: Session): Session {
  const { state } = session
  return {
    ...session,
    state: { ...state, guesses: [...state.guesses], boards: state.boards.map((b) => ({ feedback: [...b.feedback] })) },
    recheck: { ...session.recheck },
    covered: { ...session.covered },
  }
}

/** Rows of a board whose colours the user has confirmed. On a board that is just opening they are asked for one by one. */
function confirmedRows({ state, uncoloured = 0, opening }: Session, board: number): number {
  return state.guesses.length - (opening && board !== state.open! - 1 ? 0 : uncoloured)
}

/** Give a row new colours. Rows after an all-green row show derived colours; their own ones are kept in `covered`. */
function setRow(session: Session, board: number, row: number, pattern: number): void {
  const { state } = session
  const { feedback } = state.boards[board]
  const covered = session.covered?.[board] ?? {}
  const known = confirmedRows(session, board)
  const derived: number[] = [] // confirmed while the board was solved, so they never had colours of their own
  const before = solveRowOf(state, board)
  for (let r = before + 1; before !== -1 && r < feedback.length; r++) {
    if (r in covered) feedback[r] = covered[r]
    else if (r >= known) feedback[r] = 0 // will be asked for
    else derived.push(r)
  }

  feedback[row] = pattern

  const solve = solveRowOf(state, board)
  const hidden: Record<number, number> = {}
  for (let r = solve + 1; solve !== -1 && r < feedback.length; r++) {
    if (!derived.includes(r) && r < known) hidden[r] = feedback[r]
    feedback[r] = scoreGuess(state.guesses[r], state.guesses[solve])
  }
  session.covered![board] = hidden
  const check = [...(session.recheck?.[board] ?? []), ...derived.filter((r) => solve === -1 || r < solve)]
  session.recheck![board] = [...new Set(check)].filter((r) => r !== row)
}

function dropLastRow(session: Session): void {
  const { state } = session
  state.guesses.pop()
  const row = state.guesses.length
  for (let b = 0; b < state.boardCount; b++) {
    state.boards[b].feedback.pop()
    if (session.recheck?.[b]) session.recheck[b] = session.recheck[b].filter((r) => r !== row)
    if (session.covered?.[b]) {
      const { [row]: _, ...rest } = session.covered[b]
      session.covered[b] = rest
    }
  }
}

/** Boards that open one after another: when all open ones are solved, the next one opens and its colours are asked for. */
function openNext(session: Session): void {
  const { state } = session
  if (!state.open || session.uncoloured) return
  const first = state.boards.findIndex((_, b) => solveRowOf(state, b) === -1)
  const open = first === -1 ? state.boardCount : first + 1
  if (open > state.open && first !== -1 && !session.answers) {
    session.uncoloured = state.guesses.length
    session.opening = true
  }
  state.open = open
}

/** Open the next board if it is time: in a game from a text, or in one that was left before its editing was finished. */
export function ready(session: Session): Session {
  if (!session.state.open || session.uncoloured) return session
  const next = copyOf(session)
  openNext(next)
  return next.state.open === session.state.open ? session : tidy(next)
}

/** The game without what the user has not confirmed yet: new words, or a board that is just opening. */
export function confirmed(session: Session): GameState {
  const { state, opening } = session
  if (opening) return { ...state, open: state.open! - 1 }
  const rows = confirmedRows(session, 0)
  return { ...state, guesses: state.guesses.slice(0, rows), boards: state.boards.map((b) => ({ feedback: b.feedback.slice(0, rows) })) }
}

/** Drop empty extra fields, so that they are not saved. */
function tidy(session: Session): Session {
  for (const [b, rows] of Object.entries(session.recheck!)) if (rows.length === 0) delete session.recheck![Number(b)]
  for (const [b, rows] of Object.entries(session.covered!)) if (Object.keys(rows).length === 0) delete session.covered![Number(b)]
  if (Object.keys(session.recheck!).length === 0) delete session.recheck
  if (Object.keys(session.covered!).length === 0) delete session.covered
  const { state } = session
  if (state.boards.every((_, b) => solveRowOf(state, b) !== -1)) delete session.uncoloured // nothing left to confirm
  if (!session.uncoloured) delete session.opening
  return session
}

export function gameReducer(prev: GameUIState, action: GameAction): GameUIState {
  if (action.type === 'replace') return { session: ready(action.session), undone: [] }

  const session = copyOf(prev.session)
  const { state } = session
  const done = (undone: Session[] = []): GameUIState => ({ session: tidy({ ...session, updatedAt: Date.now() }), undone })
  const setTile = (board: number, row: number, pos: number, colour: (old: number) => number): GameUIState => {
    if (isRowDerived(state, board, row)) return prev
    const pattern = state.boards[board].feedback[row]
    const old = Math.floor(pattern / 3 ** pos) % 3
    setRow(session, board, row, pattern + (colour(old) - old) * 3 ** pos)
    return done()
  }

  switch (action.type) {
    case 'commitGuess':
      if (session.answers && state.guesses.length + action.words.length <= state.maxGuesses) {
        for (const word of action.words) {
          state.guesses.push(word)
          session.answers.forEach((answer, b) => state.boards[b].feedback.push(scoreGuess(word, solvedWordOf(state, b) ?? answer)))
        }
        openNext(session)
        return done()
      }
      if (session.uncoloured || state.guesses.length + action.words.length > state.maxGuesses) return prev
      for (const word of action.words) {
        state.guesses.push(word)
        for (let b = 0; b < state.boardCount; b++) {
          const solved = solvedWordOf(state, b)
          state.boards[b].feedback.push(solved ? scoreGuess(word, solved) : (action.colours?.[b] ?? 0))
        }
      }
      // Not `done()`: colours that were filled in need a confirmation, even if they solve everything.
      return { session: { ...tidy({ ...session, updatedAt: Date.now() }), uncoloured: action.words.length }, undone: [] }
    case 'finishColouring':
      if (!session.uncoloured) return prev
      // On a board that has just opened, the words after the right one follow from it.
      if (session.opening && solveRowOf(state, state.open! - 1) !== -1) session.uncoloured = 1
      if (--session.uncoloured === 0) delete session.uncoloured
      openNext(session)
      return done()
    case 'finishEditing':
      if (!state.open) return prev
      openNext(session)
      return done()
    case 'cancelColouring':
      if (!session.uncoloured) return prev
      for (let n = session.uncoloured; n > 0; n--) dropLastRow(session)
      delete session.uncoloured
      openNext(session)
      return done()
    case 'cycleTile':
      return setTile(action.board, action.row, action.pos, (old) => (old + 1) % 3)
    case 'setTile': {
      const next = setTile(action.board, action.row, action.pos, () => action.colour)
      if (next !== prev) openNext(next.session)
      return next
    }
    case 'addGuess':
      if (state.maxGuesses >= MAX_GUESSES) return prev
      state.maxGuesses++
      return done()
    case 'undoLastGuess':
      if (state.guesses.length === 0) return prev
      dropLastRow(session)
      if (session.opening) {
        state.open!-- // `openNext` opens it again if the boards before it are still solved
        delete session.uncoloured
      } else if (session.uncoloured && --session.uncoloured === 0) delete session.uncoloured
      openNext(session)
      return done([...prev.undone, prev.session])
    case 'redo': {
      const back = prev.undone.at(-1)
      if (!back) return prev
      return { session: { ...back, updatedAt: Date.now() }, undone: prev.undone.slice(0, -1) }
    }
  }
}
