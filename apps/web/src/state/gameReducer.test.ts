import { scoreGuess, stringToPattern } from '@wordsolv/solver-core'
import { expect, it } from 'vitest'
import { confirmed, gameReducer, isRowDerived, MAX_GUESSES, ready, rowToColour, solveRowOf, type GameUIState } from './gameReducer'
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
  return { session: newSession({ language: 'en', wordLength: 3, boardCount: boards, maxGuesses: 8 }), undone: [] }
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

it('starts with the colours that are certain, but still asks to confirm them', () => {
  const s = gameReducer(fresh(), { type: 'commitGuess', words: ['bat'], colours: [stringToPattern('GGG'), stringToPattern('XGX')] })
  expect(s.session.state.boards.map((b) => b.feedback[0])).toEqual([stringToPattern('GGG'), stringToPattern('XGX')])
  expect(s.session.uncoloured).toBe(1)
  const all = gameReducer(fresh(1), { type: 'commitGuess', words: ['bat'], colours: [stringToPattern('GGG')] })
  expect(all.session.uncoloured).toBe(1)
})

it('a repair sets one tile, and undo removes the word', () => {
  let s = play(fresh(1), 'bat')
  s = gameReducer(s, { type: 'setTile', board: 0, row: 0, pos: 1, colour: 2 })
  expect(s.session.state.boards[0].feedback[0]).toBe(stringToPattern('XGX'))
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

const green = (word: string): number => scoreGuess(word, word)
/** Give the oldest uncoloured row its colours on one board, and confirm it. */
function colour(s: GameUIState, board: number, answer: string): GameUIState {
  const row = rowToColour(s.session)!
  const pattern = scoreGuess(s.session.state.guesses[row], answer)
  for (let pos = 0; pos < 3; pos++) s = gameReducer(s, { type: 'setTile', board, row, pos, colour: Math.floor(pattern / 3 ** pos) % 3 })
  return gameReducer(s, { type: 'finishColouring' })
}

it('boards that open one after another: the next one asks for the colours of all words', () => {
  let s: GameUIState = { session: newSession({ language: 'en', wordLength: 3, boardCount: 3, oneByOne: true }), undone: [] }
  const add = (word: string): void => { s = gameReducer(s, { type: 'commitGuess', words: [word] }) }
  expect(s.session.state).toMatchObject({ open: 1, maxGuesses: 9 })
  add('bat')
  s = colour(s, 0, 'cat')
  expect(s.session.state.open).toBe(1)
  add('cat')
  s = colour(s, 0, 'cat')
  expect(s.session).toMatchObject({ uncoloured: 2, opening: true, state: { open: 2 } })
  s = colour(s, 1, 'tab')
  expect(s.session.state.open).toBe(2)
  s = colour(s, 1, 'tab')
  expect(s.session.uncoloured).toBeUndefined()
  expect(s.session.opening).toBeUndefined()

  // Undo while a board opens: the word that opened it goes, and the board closes again.
  add('tab')
  s = colour(s, 1, 'tab')
  expect(s.session).toMatchObject({ uncoloured: 3, state: { open: 3 } })
  s = gameReducer(s, { type: 'undoLastGuess' })
  expect(s.session.state).toMatchObject({ open: 2, guesses: ['bat', 'cat'] })
  expect(s.session.uncoloured).toBeUndefined()
  expect(s.session.opening).toBeUndefined()

})

it('a board whose word was already played is done at once when it opens', () => {
  let s: GameUIState = { session: newSession({ language: 'en', wordLength: 3, boardCount: 3, oneByOne: true }), undone: [] }
  s = gameReducer(s, { type: 'commitGuess', words: ['bat', 'cat'] })
  s = colour(s, 0, 'cat')
  s = colour(s, 0, 'cat')
  s = colour(s, 1, 'bat')
  expect(s.session).toMatchObject({ uncoloured: 2, opening: true, state: { open: 3 } })
  expect([0, 1, 2].map((b) => solveRowOf(s.session.state, b))).toEqual([1, 0, -1])
})

it('passing green while an old row is edited opens nothing before the editing is finished', () => {
  let s: GameUIState = { session: newSession({ language: 'en', wordLength: 3, boardCount: 2, oneByOne: true }), undone: [] }
  s = gameReducer(s, { type: 'commitGuess', words: ['bat'] })
  s = gameReducer(s, { type: 'finishColouring' })
  for (let pos = 0; pos < 3; pos++) s = tap(s, 0, 0, pos, 2)
  expect(s.session.state.open).toBe(1)
  s = gameReducer(s, { type: 'finishEditing' })
  expect(s.session).toMatchObject({ uncoloured: 1, state: { open: 2 } })
})

it('a practice game knows the colours', () => {
  const session = newSession({ language: 'en', wordLength: 3, boardCount: 2, oneByOne: true, practice: true }, ['cat', 'tab'])
  let s: GameUIState = { session, undone: [] }
  s = gameReducer(s, { type: 'commitGuess', words: ['cat'] })
  expect(s.session.state.boards.map((b) => b.feedback[0])).toEqual([green('cat'), scoreGuess('cat', 'tab')])
  expect(s.session.uncoloured).toBeUndefined()
  expect(s.session.state.open).toBe(2)
  s = gameReducer(s, { type: 'undoLastGuess' })
  expect(s.session.state.open).toBe(1)
})

const solve = (s: GameUIState, board: number, row: number): GameUIState =>
  [0, 1, 2].reduce((next, pos) => gameReducer(next, { type: 'setTile', board, row, pos, colour: 2 }), s)
const oneByOne = (boards = 2): GameUIState => ({ session: newSession({ language: 'en', wordLength: 3, boardCount: boards, maxGuesses: 8, oneByOne: true }), undone: [] })

it('words whose colours were never asked for need a check when the board is not solved after all', () => {
  let s = gameReducer(fresh(), { type: 'commitGuess', words: ['bat', 'cat', 'tab'] })
  s = solve(s, 0, 0)
  for (let i = 0; i < 3; i++) s = gameReducer(s, { type: 'finishColouring' })
  s = tap(s, 0, 0, 0)
  expect(s.session.recheck).toEqual({ 0: [1, 2] })
})

it('words that still wait for their colours start gray after a passing all-green row', () => {
  let s = gameReducer(fresh(), { type: 'commitGuess', words: ['bat', 'cat', 'tab'] })
  s = tap(solve(s, 0, 0), 0, 0, 0)
  expect(s.session.state.boards[0].feedback.slice(1)).toEqual([0, 0])
  expect(s.session.recheck).toBeUndefined()
  expect(s.session.uncoloured).toBe(3)
})

it('one after another: Cancel of the remaining words opens the next board', () => {
  let s = solve(gameReducer(oneByOne(), { type: 'commitGuess', words: ['bat', 'cat'] }), 0, 0)
  s = gameReducer(gameReducer(s, { type: 'finishColouring' }), { type: 'cancelColouring' })
  expect(s.session).toMatchObject({ opening: true, uncoloured: 1, state: { open: 2, guesses: ['bat'] } })
})

it('one after another: Undo goes on asking for the colours of the new board', () => {
  let s = play(play(oneByOne(), 'bat'), 'cat')
  s = gameReducer(solve(s, 0, 0), { type: 'finishEditing' }) // an older row was the right word
  expect(s.session).toMatchObject({ opening: true, uncoloured: 2, state: { open: 2 } })
  s = gameReducer(s, { type: 'undoLastGuess' })
  expect(s.session).toMatchObject({ opening: true, uncoloured: 1, state: { open: 2, guesses: ['bat'] } })
  s = gameReducer(s, { type: 'undoLastGuess' })
  expect(s.session.state).toMatchObject({ open: 1, guesses: [] })
  expect(s.session.uncoloured).toBeUndefined()
})

it('one after another: a game that was left in the middle opens the next board when it is loaded', () => {
  const s = solve(play(oneByOne(), 'bat'), 0, 0)
  s.session.state.open = 1 // from a text, or left before the editing was finished
  delete s.session.opening
  delete s.session.uncoloured
  expect(ready(s.session)).toMatchObject({ opening: true, uncoloured: 1, state: { open: 2 } })
  const other = play(fresh(), 'bat').session
  expect(ready(other)).toBe(other)
})

it('knows the part of a game whose colours are confirmed', () => {
  const s = gameReducer(play(fresh(), 'bat'), { type: 'commitGuess', words: ['cat'] })
  expect(confirmed(s.session)).toMatchObject({ guesses: ['bat'], boards: [{ feedback: [0] }, { feedback: [0] }] })
  const opening = gameReducer(solve(gameReducer(oneByOne(), { type: 'commitGuess', words: ['bat'] }), 0, 0), { type: 'finishColouring' })
  expect(opening.session.opening).toBe(true)
  expect(confirmed(opening.session)).toMatchObject({ guesses: ['bat'], open: 1, boards: [{ feedback: [26] }, {}] })
})
