import { scoreGuess, type GameState, type Suggestion } from '@wordsolv/solver-core'
import type { Reply } from '../worker/protocol'
import { solveRowOf } from './gameReducer'

/** The colours of `guess` that are the same for every word that still fits; the others start gray. */
export function certainColours(guess: string, candidates: readonly string[]): number {
  if (candidates.length === 0) return 0
  let certain = Array.from(guess, () => true)
  const first = scoreGuess(guess, candidates[0])
  const digit = (pattern: number, pos: number): number => Math.floor(pattern / 3 ** pos) % 3
  for (const word of candidates) {
    const pattern = scoreGuess(guess, word)
    if (pattern !== first) certain = certain.map((ok, pos) => ok && digit(pattern, pos) === digit(first, pos))
  }
  return certain.reduce((sum, ok, pos) => sum + (ok ? digit(first, pos) * 3 ** pos : 0), 0)
}

/** Letters that cannot be in any unsolved word: played, and never yellow or green on an unsolved board. */
export function deadLetters(state: GameState): Set<string> {
  const dead = new Set<string>()
  const alive = new Set<string>()
  state.boards.forEach(({ feedback }, b) => {
    if (solveRowOf(state, b) !== -1) return
    feedback.forEach((pattern, row) => {
      Array.from(state.guesses[row]).forEach((ch, pos) => (Math.floor(pattern / 3 ** pos) % 3 ? alive : dead).add(ch))
    })
  })
  for (const ch of alive) dead.delete(ch)
  return dead
}

/** Advice without words that tell nothing new and cannot be an answer. */
export function usefulSuggestions(reply: Reply, played: readonly string[]): Suggestion[] {
  return reply.result.suggestions.filter(
    (s) => !played.includes(s.word) && (s.isCandidateFor.length > 0 || s.source !== 'entropy' || s.score > 0.01),
  )
}

export type Reason =
  | { kind: 'opening' | 'own' | 'narrow' }
  /** `sure`: nothing else fits on these boards. */
  | { kind: 'answer'; boards: number[]; sure: boolean }

export function reasonFor(s: Suggestion, reply: Reply): Reason {
  const { boards } = reply.result
  const sure = s.isCandidateFor.filter((b) => boards[b].candidatesLeft === 1)
  if (sure.length > 0) return { kind: 'answer', boards: sure, sure: true }
  if (s.source === 'opener') return { kind: 'opening' }
  if (s.source === 'own') return { kind: 'own' }
  if (s.isCandidateFor.length > 0) return { kind: 'answer', boards: s.isCandidateFor, sure: false }
  return { kind: 'narrow' }
}
