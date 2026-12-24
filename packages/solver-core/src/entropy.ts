import { bookLookup, type OpeningBook } from './book'
import { answerWeight, boardView, type Dictionary } from './dictionary'
import { allowedIn } from './filter'
import { GREEN, YELLOW } from './pattern'
import { solvedWordOf, type GameState, type SolverOptions, type Suggestion } from './types'

/** Bonus for a guess that might itself be the answer on a board (beyond its entropy). */
export const SOLVE_BONUS = 1.2
/** Extra weight for boards with many candidates and few guesses left. */
export const URGENCY_WEIGHT = 0.6

export function weightsFor(candidates: string[], dict: Dictionary): Float64Array {
  const w = new Float64Array(candidates.length)
  for (let i = 0; i < candidates.length; i++) {
    const idx = dict.index.get(candidates[i])
    w[i] = answerWeight(idx ?? dict.words.length, dict.t1Count)
  }
  return w
}

const MAX_LEN = 11
/** Distinct for every letter of one alphabet: a-z or а-я (no ё). */
const letterCode = (word: string, i: number): number => word.charCodeAt(i) & 63
const lettersOf = new WeakMap<string[], Uint8Array>()

/** Letter codes of all `words`, back to back. Cached: the pair loop below must not touch strings. */
function encoded(words: string[], len: number): Uint8Array {
  let codes = lettersOf.get(words)
  if (!codes) {
    codes = new Uint8Array(words.length * len)
    for (let w = 0, at = 0; w < words.length; w++)
      for (let i = 0; i < len; i++) codes[at++] = letterCode(words[w], i)
    lettersOf.set(words, codes)
  }
  return codes
}

// Scratch space, reused so that scoring allocates nothing. `mass` and `left` are all zero between calls.
/** Weight per pattern id. */
const mass = new Float64Array(3 ** MAX_LEN)
/** Pattern ids in first-seen order: the order of the sum below decides its last bit. */
const seen = new Int32Array(3 ** MAX_LEN)
/** Answer letters not matched yet, by letter code. */
const left = new Uint8Array(64)
const g = new Uint8Array(MAX_LEN)

/** Shannon entropy (bits) of the weighted pattern distribution of `guess` over `candidates`. */
export function entropyOf(guess: string, candidates: string[], weights: Float64Array): number {
  const len = guess.length
  const answers = encoded(candidates, len)
  for (let i = 0; i < len; i++) g[i] = letterCode(guess, i)
  let distinct = 0
  let total = 0
  for (let i = 0, at = 0; i < candidates.length; i++, at += len) {
    // Same rule as `scoreGuess`, inlined over letter codes.
    for (let k = 0; k < len; k++) if (answers[at + k] !== g[k]) left[answers[at + k]]++
    let p = 0
    for (let k = 0, base = 1; k < len; k++, base *= 3) {
      if (answers[at + k] === g[k]) p += GREEN * base
      else if (left[g[k]] > 0) { left[g[k]]--; p += YELLOW * base }
    }
    for (let k = 0; k < len; k++) left[answers[at + k]] = 0
    if (mass[p] === 0) seen[distinct++] = p
    mass[p] += weights[i]
    total += weights[i]
  }
  let h = 0
  for (let i = 0; i < distinct; i++) {
    const pr = mass[seen[i]] / total
    mass[seen[i]] = 0
    h -= pr * Math.log2(pr)
  }
  return h
}

export interface BoardCandidates {
  candidates: string[]
  weights: Float64Array
  /** Sum of `weights`. */
  total: number
  /** Dictionary index -> weight, for the candidates only. */
  weightOf: Map<number, number>
  tier: 1 | 2
  solvedWord: string | null
}

export function boardCandidatesOf(state: GameState, dict: Dictionary): BoardCandidates[] {
  // Boards with the same feedback so far (all of them at move 0) share one object.
  const shared = new Map<string, BoardCandidates>()
  return state.boards.map((board, b) => {
    const solved = solvedWordOf(state, b)
    if (solved) {
      return {
        candidates: [],
        weights: new Float64Array(0),
        total: 0,
        weightOf: new Map(),
        tier: 1 as const,
        solvedWord: solved,
      }
    }
    const key = board.feedback.join()
    const same = shared.get(key)
    if (same) return same
    const view = boardView(dict, state.guesses, board.feedback)
    const weights = weightsFor(view.candidates, dict)
    let total = 0
    const weightOf = new Map<number, number>()
    for (let i = 0; i < weights.length; i++) {
      total += weights[i]
      weightOf.set(dict.index.get(view.candidates[i])!, weights[i])
    }
    const bc: BoardCandidates = { ...view, weights, total, weightOf, solvedWord: null }
    shared.set(key, bc)
    return bc
  })
}

export interface ScoredWord { word: string; idx: number; score: number; isCandidateFor: number[] }

/** Supplies a word's entropy in place of a live `entropyOf` call. */
export type EntropyLookup = (wordIdx: number) => number

/**
 * Score of one word against a set of unsolved boards (urgency × entropy + solve bonus).
 * On the last guess, information is worth nothing: the score is the expected number of boards that the word solves.
 */
export function scoreWordAgainst(
  word: string,
  wordIdx: number | undefined,
  unsolved: { bc: BoardCandidates; b: number }[],
  guessesLeft: number,
  hLookup: EntropyLookup | null = null,
): { score: number; isCandidateFor: number[] } {
  let score = 0
  const isCandidateFor: number[] = []
  let h = 0
  for (let slot = 0; slot < unsolved.length; slot++) {
    const { bc, b } = unsolved[slot]
    const w = wordIdx === undefined ? undefined : bc.weightOf.get(wordIdx)
    if (w !== undefined) isCandidateFor.push(b)
    if (guessesLeft === 1) {
      if (w !== undefined) score += w / bc.total
      continue
    }
    const urgency = 1 + (URGENCY_WEIGHT * Math.log2(bc.candidates.length + 1)) / Math.max(1, guessesLeft)
    if (slot === 0 || bc !== unsolved[slot - 1].bc) {
      h = hLookup && wordIdx !== undefined
        ? hLookup(wordIdx)
        : entropyOf(word, bc.candidates, bc.weights)
    }
    score += urgency * h
    if (w !== undefined) score += SOLVE_BONUS * (w / bc.total)
  }
  return { score, isCandidateFor }
}

/** All dictionary words that may be played, scored 1-ply against `state`, sorted best-first. */
export function scoreAllWords(
  state: GameState,
  dict: Dictionary,
  book?: OpeningBook | null,
): { scored: ScoredWord[]; boards: BoardCandidates[] } {
  const boards = boardCandidatesOf(state, dict)
  const guessesLeft = state.maxGuesses - state.guesses.length
  const unsolved = boards
    .map((bc, b) => ({ bc, b }))
    .filter(({ bc }) => bc.solvedWord === null && bc.candidates.length > 0)
  const hLookup = bookLookup(state, dict, book ?? null)
  const allowed = allowedIn(state)
  const scored: ScoredWord[] = []
  for (let idx = 0; idx < dict.words.length; idx++) {
    const g = dict.words[idx]
    if (allowed && !allowed(g)) continue
    const { score, isCandidateFor } = scoreWordAgainst(g, idx, unsolved, guessesLeft, hLookup)
    if (dict.refused?.has(g) && isCandidateFor.length === 0) continue
    scored.push({ word: g, idx, score, isCandidateFor })
  }
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx)
  return { scored, boards }
}

export function suggestEntropy(
  state: GameState,
  dict: Dictionary,
  opts: SolverOptions,
  book?: OpeningBook | null,
): Suggestion[] {
  const { scored } = scoreAllWords(state, dict, book)
  return scored.slice(0, opts.topN).map((s) => ({
    word: s.word,
    score: s.score,
    source: 'entropy' as const,
    isCandidateFor: s.isCandidateFor,
  }))
}
