import { newGame, scoreGuess, type GameState } from '@wordsolv/solver-core'
import { isSolved, type ReadResult } from './read'

export interface ReadGame {
  state: GameState
  /** board → rows that the picture did not show, although the board is not solved */
  missing: Record<number, number[]>
}

/**
 * Boards that are not solved and still have fewer rows than there are words. That never happens in a game, so something was
 * read wrongly (parts of one board as several, or a word that is only typed as a row), or the picture is cut off.
 */
export function shortBoards({ words, boards, wordLength }: ReadResult): number[] {
  return boards.flatMap((rows, b) => (rows.length < words.length && !isSolved(rows, wordLength) ? [b] : []))
}

/** The position in a picture. Rows after a solved one are not in the picture: they follow from the solved word. */
export function gameOf({ language, wordLength, words, boards }: ReadResult, maxGuesses?: number): ReadGame {
  const guesses = words.map((w) => w.word)
  const state = newGame(language, wordLength, boards.length)
  const missing: Record<number, number[]> = {}
  state.guesses = guesses
  state.maxGuesses = Math.max(maxGuesses ?? state.maxGuesses, guesses.length)
  state.boards = boards.map((rows, b) => {
    const solved = isSolved(rows, wordLength) ? guesses[rows.length - 1] : null
    if (!solved && rows.length < guesses.length) missing[b] = guesses.slice(rows.length).map((_, i) => rows.length + i)
    return { feedback: guesses.map((g, r) => rows[r] ?? (solved ? scoreGuess(g, solved) : 0)) }
  })
  return { state, missing }
}

/**
 * Is `next` a later (or corrected) position of the game `open`? The words alone do not tell: many people always start
 * with the same ones. A few different colours are fine, they are mistakes in one of the two.
 */
export function continuesGame(open: GameState, next: GameState): boolean {
  if (open.language !== next.language || open.wordLength !== next.wordLength || open.boardCount !== next.boardCount) return false
  if (open.guesses.length === 0) return true
  if (open.guesses.length > next.guesses.length || open.guesses.some((g, r) => g !== next.guesses[r])) return false
  let same = 0
  const tiles = open.boardCount * open.guesses.length * open.wordLength
  open.boards.forEach(({ feedback }, b) => feedback.forEach((p, r) => {
    for (let i = 0; i < open.wordLength; i++) if (Math.floor(p / 3 ** i) % 3 === Math.floor(next.boards[b].feedback[r] / 3 ** i) % 3) same++
  }))
  return same >= tiles * 0.9
}
