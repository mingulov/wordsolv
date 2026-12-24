import type { OpeningBook } from './book'
import { type Dictionary } from './dictionary'
import { endgameSearch } from './endgame'
import { boardCandidatesOf, suggestEntropy, type BoardCandidates } from './entropy'
import { allowedIn } from './filter'
import openersJson from './openers.json' with { type: 'json' }
import { defaultOptions, type GameState, type SolveResult, type SolverOptions, type Suggestion } from './types'

const openers = openersJson as Record<string, string[]>

export function openerKey(state: GameState): string {
  return `${state.language}-${state.wordLength}x${state.boardCount}`
}

/** The next word of the fixed opening, or null if the game has left it. */
export function nextOpener(state: GameState, dict: Dictionary, opts: SolverOptions): string | null {
  const words = opts.disableOpeners ? undefined : openers[openerKey(state)]
  const word = words?.[state.guesses.length]
  return word && !dict.refused?.has(word) && state.guesses.every((g, i) => g === words![i]) ? word : null
}

function validate(state: GameState): void {
  for (const g of state.guesses) {
    if (g.length !== state.wordLength) throw new Error(`guess "${g}" violates word length ${state.wordLength}`)
  }
  for (const b of state.boards) {
    if (b.feedback.length !== state.guesses.length)
      throw new Error(`board feedback length ${b.feedback.length} != guesses ${state.guesses.length}`)
  }
}

/** The exact best word when few enough combinations of answers are left, or null. */
export function exactBest(
  boards: BoardCandidates[],
  guessesLeft: number,
  dict: Dictionary,
  opts: SolverOptions,
  allowed: ((word: string) => boolean) | null = null,
): { word: string; winProb: number } | null {
  // With one guess the ordinary score is exact, and it knows which words are common. With none there is nothing to search.
  if (guessesLeft <= 1) return null
  const active = boards.filter((bc) => bc.solvedWord === null)
  let joint = 1
  for (const bc of active) {
    joint *= Math.max(1, bc.candidates.length)
    if (joint > opts.endgameJointLimit) return null
  }
  return endgameSearch(active.map((bc) => bc.candidates), guessesLeft, dict, opts, allowed)
}

export function suggest(
  state: GameState,
  dict: Dictionary,
  opts: SolverOptions = defaultOptions(),
  book: OpeningBook | null = null,
): SolveResult {
  validate(state)
  const boards = boardCandidatesOf(state, dict)
  const summaries = boards.map((bc) => ({
    candidatesLeft: bc.candidates.length,
    tier: bc.tier,
    solvedWord: bc.solvedWord,
    candidates: bc.candidates,
  }))
  const unsolved = boards.filter((bc) => bc.solvedWord === null)
  if (unsolved.length === 0) return { suggestions: [], boards: summaries }

  // Phase 1: the user's own first word, or the fixed opener sequence while the game has followed it exactly.
  const ours = nextOpener(state, dict, opts)
  const { firstWord } = opts
  const word = firstWord && state.guesses.length === 0 && !dict.refused?.has(firstWord) ? firstWord : ours
  if (word) {
    const opener: Suggestion = {
      word,
      score: 0,
      source: word === ours ? 'opener' : 'own',
      isCandidateFor: boards.flatMap((bc, b) => (bc.candidates.includes(word) ? [b] : [])),
    }
    const rest = suggestEntropy(state, dict, opts, book).filter((s) => s.word !== word)
    return { suggestions: [opener, ...rest.slice(0, opts.topN - 1)], boards: summaries }
  }

  // Phase 2: exact endgame when the joint space is small enough.
  const eg = exactBest(boards, state.maxGuesses - state.guesses.length, dict, opts, allowedIn(state))
  if (eg) {
    const rest = suggestEntropy(state, dict, opts, book).filter((s) => s.word !== eg.word)
    const top: Suggestion = {
      word: eg.word,
      score: eg.winProb,
      source: 'endgame',
      isCandidateFor: boards.flatMap((bc, b) => (bc.candidates.includes(eg.word) ? [b] : [])),
    }
    return { suggestions: [top, ...rest.slice(0, opts.topN - 1)], boards: summaries }
  }

  // Phase 3: entropy.
  return { suggestions: suggestEntropy(state, dict, opts, book), boards: summaries }
}
