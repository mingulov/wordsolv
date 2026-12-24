import { scoreGuess, stringToPattern } from '@wordsolv/solver-core'
import { expect, it } from 'vitest'
import { gameReducer, isRowDerived, MAX_GUESSES, rowToColour, solveRowOf, type GameUIState } from './gameReducer'
import { newSession } from './sessionStore'

/** Enter a word and confirm its colours. */
function play(s: GameUIState, word: string): GameUIState {
  return gameReducer(gameReducer(s, { type: 'commitGuess', words: [word] }), { type: 'finishColouring' })
}

function tap(s: GameUIState, board: number, row: number, pos: number, times = 1): GameUIState {
  for (let i = 0; i < times; i++) s = gameReducer(s, { type: 'cycleTile', board, row, pos })
  return s
}

function fresh(boards = 2): GameUIState {
  return { session: newSession('en', 3, boards, 8, 'auto'), undone: [] }
}

it('commitGuess pushes all-gray for open boards and exact scores for solved ones', () => {
  let s = fresh()
  s = play(s, 'bat')
  expect(s.session.state.guesses).toEqual(['bat'])
  expect(s.session.state.boards[0].feedback).toEqual([0])
  // solve board 0 with 'bat' (make row all-green): cycle each pos to green (2 taps each)
  for (let pos = 0; pos < 3; pos++)
    for (let i = 0; i < 2; i++) s = gameReducer(s, { type: 'cycleTile', board: 0, row: 0, pos })
  expect(solveRowOf(s.session.state, 0)).toBe(0)
  s = play(s, 'cat')
  // board 0 solved by 'bat' -> derived score for 'cat' vs 'bat'
  expect(s.session.state.boards[0].feedback[1]).toBe(scoreGuess('cat', 'bat'))
  expect(isRowDerived(s.session.state, 0, 1)).toBe(true)
  // derived rows are locked
  const before = s.session.state.boards[0].feedback[1]
  s = gameReducer(s, { type: 'cycleTile', board: 0, row: 1, pos: 0 })
  expect(s.session.state.boards[0].feedback[1]).toBe(before)
})

it('un-solving flags later rows for recheck and makes them editable', () => {
  let s = fresh()
  s = play(s, 'bat')
  for (let pos = 0; pos < 3; pos++)
    for (let i = 0; i < 2; i++) s = gameReducer(s, { type: 'cycleTile', board: 0, row: 0, pos })
  s = play(s, 'cat')
  // edit the solving row -> board no longer solved
  s = gameReducer(s, { type: 'cycleTile', board: 0, row: 0, pos: 0 })
  expect(solveRowOf(s.session.state, 0)).toBe(-1)
  expect(s.session.recheck?.[0]).toEqual([1])
  expect(isRowDerived(s.session.state, 0, 1)).toBe(false)
  // editing the flagged row clears its recheck mark
  s = gameReducer(s, { type: 'cycleTile', board: 0, row: 1, pos: 1 })
  expect(s.session.recheck?.[0]).toBeUndefined()
})

it('copyRowFrom copies and can auto-solve with derived recompute', () => {
  let s = fresh()
  s = play(s, 'bat')
  for (let pos = 0; pos < 3; pos++)
    for (let i = 0; i < 2; i++) s = gameReducer(s, { type: 'cycleTile', board: 0, row: 0, pos })
  s = play(s, 'cat')
  // board 1 row 0: copy from board 0 (all green) -> board 1 becomes solved at row 0
  s = gameReducer(s, { type: 'copyRowFrom', board: 1, row: 0, srcBoard: 0 })
  expect(solveRowOf(s.session.state, 1)).toBe(0)
  expect(s.session.state.boards[1].feedback[1]).toBe(scoreGuess('cat', 'bat'))
})

it('copyRowFrom un-solves the row when the source pattern is not all-green', () => {
  let s = fresh()
  s = play(s, 'bat')
  for (let pos = 0; pos < 3; pos++)
    for (let i = 0; i < 2; i++) s = gameReducer(s, { type: 'cycleTile', board: 0, row: 0, pos })
  expect(solveRowOf(s.session.state, 0)).toBe(0)
  s = play(s, 'cat')
  // board 1 row 0 is all-gray (unsolved); copying it onto board 0's solving row should un-solve board 0
  s = gameReducer(s, { type: 'copyRowFrom', board: 0, row: 0, srcBoard: 1 })
  expect(solveRowOf(s.session.state, 0)).toBe(-1)
  expect(s.session.recheck?.[0]).toEqual([1])
})

it('setRowAllGray and undoLastGuess', () => {
  let s = fresh(1)
  s = play(s, 'bat')
  s = gameReducer(s, { type: 'cycleTile', board: 0, row: 0, pos: 1 })
  expect(s.session.state.boards[0].feedback[0]).toBe(stringToPattern('XYX'))
  s = gameReducer(s, { type: 'setRowAllGray', board: 0, row: 0 })
  expect(s.session.state.boards[0].feedback[0]).toBe(0)
  s = gameReducer(s, { type: 'undoLastGuess' })
  expect(s.session.state.guesses).toEqual([])
  expect(s.session.state.boards[0].feedback).toEqual([])
})

it('a new word waits for its colours, and no other word can be entered before that', () => {
  let s = gameReducer(fresh(), { type: 'commitGuess', words: ['bat'] })
  expect(s.session.uncoloured).toBe(1)
  expect(gameReducer(s, { type: 'commitGuess', words: ['cat'] }).session.state.guesses).toEqual(['bat'])
  s = gameReducer(s, { type: 'finishColouring' })
  expect(s.session.uncoloured).toBeUndefined()
})

it('solving the last board needs no confirmation', () => {
  let s = gameReducer(fresh(1), { type: 'commitGuess', words: ['bat'] })
  for (let pos = 0; pos < 3; pos++) s = tap(s, 0, 0, pos, 2)
  expect(s.session.uncoloured).toBeUndefined()
})

it('passing through an all-green row keeps the colours of later rows', () => {
  let s = play(play(play(fresh(1), 'bat'), 'cat'), 'hat')
  s = tap(tap(s, 0, 0, 0, 2), 0, 0, 1, 2)
  s = tap(tap(s, 0, 1, 1, 1), 0, 2, 2, 2)
  const colours = [...s.session.state.boards[0].feedback]
  s = tap(s, 0, 0, 2, 2)
  expect(solveRowOf(s.session.state, 0)).toBe(0)
  expect(s.session.state.boards[0].feedback[1]).toBe(scoreGuess('cat', 'bat'))
  s = tap(s, 0, 0, 2, 1)
  expect(s.session.state.boards[0].feedback).toEqual(colours)
  expect(s.session.recheck).toBeUndefined()
})

it('only words entered after the board was solved need a check when it is not solved after all', () => {
  let s = play(play(fresh(), 'bat'), 'cat')
  s = tap(s, 0, 1, 0, 1)
  for (let pos = 0; pos < 3; pos++) s = tap(s, 0, 0, pos, 2)
  s = play(s, 'hat')
  s = tap(s, 0, 0, 0, 1)
  expect(s.session.state.boards[0].feedback[1]).toBe(stringToPattern('YXX'))
  expect(s.session.recheck?.[0]).toEqual([2])
})

it('an undone word can be brought back until something else changes', () => {
  const s = tap(play(fresh(), 'bat'), 1, 0, 0, 1)
  const undone = gameReducer(s, { type: 'undoLastGuess' })
  expect(undone.session.state.guesses).toEqual([])
  const back = gameReducer(undone, { type: 'redo' })
  expect(back.session.state).toEqual(s.session.state)
  expect(back.undone).toEqual([])
  expect(play(undone, 'cat').undone).toEqual([])
})

it('one more guess can be added, up to the limit', () => {
  const s = gameReducer(fresh(), { type: 'addGuess' })
  expect(s.session.state.maxGuesses).toBe(9)
  s.session.state.maxGuesses = MAX_GUESSES
  expect(gameReducer(s, { type: 'addGuess' }).session.state.maxGuesses).toBe(MAX_GUESSES)
})

it('several words can be entered at once and are coloured one after another', () => {
  const s = gameReducer(fresh(), { type: 'commitGuess', words: ['bat', 'cat', 'hat'] })
  expect(rowToColour(s.session)).toBe(0)
  const next = gameReducer(tap(s, 0, 0, 1), { type: 'finishColouring' })
  expect(rowToColour(next.session)).toBe(1)
  expect(rowToColour(gameReducer(next, { type: 'undoLastGuess' }).session)).toBe(1)
  const cancelled = gameReducer(next, { type: 'cancelColouring' })
  expect(cancelled.session.state.guesses).toEqual(['bat'])
  expect(rowToColour(cancelled.session)).toBeNull()
  expect(gameReducer(fresh(), { type: 'commitGuess', words: Array(9).fill('bat') }).session.state.guesses).toEqual([])
})
