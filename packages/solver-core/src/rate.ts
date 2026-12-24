import type { OpeningBook } from './book'
import type { Dictionary } from './dictionary'
import { boardCandidatesOf, scoreAllWords, scoreWordAgainst } from './entropy'
import { allowedIn } from './filter'
import { exactBest, nextOpener } from './solver'
import type { GameState, SolverOptions, Suggestion } from './types'

export interface GuessRating {
  word: string
  /** 1-ply entropy-phase score of the played word at that turn. */
  score: number
  bestWord: string
  /** Which phase of the solver recommends `bestWord`. */
  bestFrom: Suggestion['source']
  /** The same score of `bestWord`. null for an endgame word, which is chosen in another way, so it cannot be compared. */
  bestScore: number | null
  /** Σ candidates over boards unsolved before the row. */
  candidatesBefore: number
  /** Same boards after the row; a board solved BY the row counts 1. */
  candidatesAfter: number
}

function prefixOf(state: GameState, rows: number): GameState {
  return {
    ...state,
    guesses: state.guesses.slice(0, rows),
    boards: state.boards.map((b) => ({ feedback: b.feedback.slice(0, rows) })),
  }
}

/** Rating for one played row, or null when the prefix before it is contradicted. */
export function rateGuessRow(
  state: GameState,
  row: number,
  dict: Dictionary,
  opts: SolverOptions,
  book: OpeningBook | null = null,
): GuessRating | null {
  const prefix = prefixOf(state, row)
  const { scored, boards } = scoreAllWords(prefix, dict, book)
  if (boards.some((bc) => bc.solvedWord === null && bc.candidates.length === 0)) return null

  const unsolved = boards
    .map((bc, b) => ({ bc, b }))
    .filter(({ bc }) => bc.solvedWord === null && bc.candidates.length > 0)
  const guessesLeft = prefix.maxGuesses - prefix.guesses.length
  const word = state.guesses[row]
  const mine =
    scored.find((s) => s.word === word) ?? scoreWordAgainst(word, undefined, unsolved, guessesLeft)

  const openerNext = nextOpener(prefix, dict, opts)
  const exact = openerNext === null ? exactBest(boards, guessesLeft, dict, opts, allowedIn(prefix)) : null
  const best = openerNext ?? exact?.word ?? scored[0].word
  const bestFrom = openerNext ? 'opener' : exact ? 'endgame' : 'entropy'

  const after = boardCandidatesOf(prefixOf(state, row + 1), dict)
  let candidatesAfter = 0
  for (const { b } of unsolved)
    candidatesAfter += after[b].solvedWord !== null ? 1 : after[b].candidates.length

  return {
    word,
    score: mine.score,
    bestWord: best,
    bestFrom,
    bestScore: bestFrom === 'endgame' ? null : scored.find((s) => s.word === best)?.score ?? null,
    candidatesBefore: unsolved.reduce((n, { bc }) => n + bc.candidates.length, 0),
    candidatesAfter,
  }
}

/** Ratings for every played row, stopping at the first contradicted prefix. */
export function rateGuesses(
  state: GameState,
  dict: Dictionary,
  opts: SolverOptions,
  book: OpeningBook | null = null,
): GuessRating[] {
  const out: GuessRating[] = []
  for (let row = 0; row < state.guesses.length; row++) {
    const r = rateGuessRow(state, row, dict, opts, book)
    if (r === null) break
    out.push(r)
  }
  return out
}
