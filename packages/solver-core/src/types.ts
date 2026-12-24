import { normalizeWord } from './dictionary'
import { allGreen, type Pattern } from './pattern'

export type Language = 'en' | 'ru'

export interface BoardState { feedback: Pattern[] }

export interface GameState {
  schemaVersion: 1
  language: Language
  wordLength: number
  boardCount: number
  maxGuesses: number
  /** Hard mode, only with one board: a word has to use all hints so far (`keepsHints`). */
  hard?: boolean
  /** Only in a game whose boards open one after another: how many are open. The colours of the others are not known. */
  open?: number
  guesses: string[]
  boards: BoardState[]
}

export interface Suggestion {
  word: string
  score: number
  /** `own`: the user's own first word, see `SolverOptions.firstWord`. */
  source: 'opener' | 'own' | 'entropy' | 'endgame'
  /** Board indexes where this word is still a possible answer. */
  isCandidateFor: number[]
}

export interface BoardSummary {
  candidatesLeft: number
  tier: 1 | 2
  solvedWord: string | null
  candidates: string[]
}

export interface SolveResult {
  suggestions: Suggestion[]
  boards: BoardSummary[]
}

export interface SolverOptions {
  topN: number
  /**
   * Engage the exact endgame search only while the joint candidate product across
   * unsolved boards is at most this. Calibrated (`bin/calibrate-endgame.ts`), not
   * guessed: above ~100 the search almost never finishes, and a search that does
   * not finish returns null and falls through to entropy having burnt its whole
   * time budget for nothing. See BENCHMARKS.md "Endgame calibration".
   */
  endgameJointLimit: number
  timeBudgetMs: number
  /**
   * Deterministic cap on endgame search nodes. Counted at the cartesian-product leaf,
   * where the work actually happens — a per-guess counter bounds nothing. This is a
   * backstop, not the gate: `endgameJointLimit` is what decides engagement, and the
   * default sits above every search that was observed to complete inside that limit.
   */
  endgameNodeBudget: number
  /**
   * Skip the fixed-opener phase; used by offline tooling to evaluate play
   * without openers.json influence.
   */
  disableOpeners?: boolean
  /** The user's own first word, suggested instead of the fixed one unless the game refuses it. */
  firstWord?: string
}

/** Both come from the measured sweep in BENCHMARKS.md "Endgame calibration" — do not adjust them by feel. */
const ENDGAME_JOINT_LIMIT = 100
const ENDGAME_NODE_BUDGET = 1_200_000

export function defaultOptions(): SolverOptions {
  return { topN: 10, endgameJointLimit: ENDGAME_JOINT_LIMIT, endgameNodeBudget: ENDGAME_NODE_BUDGET, timeBudgetMs: 1500 }
}

export function defaultMaxGuesses(boardCount: number): number {
  return boardCount === 1 ? 6 : boardCount + 5
}

export function newGame(language: Language, wordLength: number, boardCount: number, maxGuesses?: number, hard = false): GameState {
  return {
    schemaVersion: 1,
    language,
    wordLength,
    boardCount,
    maxGuesses: maxGuesses ?? defaultMaxGuesses(boardCount),
    ...(hard && boardCount === 1 && { hard }),
    guesses: [],
    boards: Array.from({ length: boardCount }, () => ({ feedback: [] })),
  }
}

/** The part of a game that advice can be about: the open boards, and the guesses left for them if every other one takes one. */
export function openPart(state: GameState): GameState {
  const { open = state.boardCount, ...rest } = state
  if (open === state.boardCount) return state.open === undefined ? state : rest
  const maxGuesses = Math.max(state.guesses.length + 1, state.maxGuesses - (state.boardCount - open))
  return { ...rest, boardCount: open, boards: state.boards.slice(0, open), maxGuesses }
}

export function solvedWordOf(state: GameState, board: number): string | null {
  const done = allGreen(state.wordLength)
  const i = state.boards[board].feedback.indexOf(done)
  return i === -1 ? null : state.guesses[i]
}

export function serializeGameState(state: GameState): string {
  return JSON.stringify(state)
}

/** The kinds of game that dictionaries, files and saved games may have. */
export const WORD_LENGTHS = [4, 5, 6, 7, 8, 9, 10, 11] as const
export const MAX_BOARDS = 32

/** Reads a saved game and refuses everything that the rest of the engine could not work with. */
export function parseGameState(json: string): GameState {
  const raw: unknown = JSON.parse(json)
  const check = (ok: boolean, what: string): void => {
    if (!ok) throw new Error(`GameState: bad ${what}`)
  }
  check(typeof raw === 'object' && raw !== null, 'value')
  const o = raw as GameState
  check(o.schemaVersion === 1, `schemaVersion ${String(o.schemaVersion)}`)
  check(o.language === 'en' || o.language === 'ru', 'language')
  check(Array.isArray(o.boards) && o.boards.length === o.boardCount && o.boardCount >= 1 && o.boardCount <= MAX_BOARDS, 'boards')
  check((WORD_LENGTHS as readonly number[]).includes(o.wordLength), 'wordLength')
  check(typeof o.maxGuesses === 'number', 'maxGuesses')
  check(o.open === undefined || (Number.isInteger(o.open) && o.open >= 1 && o.open <= o.boardCount), 'open')
  check(o.hard === undefined || typeof o.hard === 'boolean', 'hard')
  const isWord = (g: unknown): boolean => typeof g === 'string' && g.length === o.wordLength && normalizeWord(o.language, g) === g
  check(Array.isArray(o.guesses) && o.guesses.every(isWord), 'guesses')
  const isPattern = (f: unknown): boolean => Number.isInteger(f) && (f as number) >= 0 && (f as number) <= allGreen(o.wordLength)
  for (const b of o.boards)
    check(Array.isArray(b?.feedback) && b.feedback.length === o.guesses.length && b.feedback.every(isPattern), 'feedback')
  return o
}
