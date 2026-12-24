import { GREEN, scoreGuess, type Pattern } from './pattern'
import type { GameState } from './types'

/** True iff `word` (as hypothetical answer) reproduces every observed feedback. */
export function matchesAll(word: string, guesses: string[], feedback: Pattern[]): boolean {
  for (let i = 0; i < guesses.length; i++) {
    if (scoreGuess(guesses[i], word) !== feedback[i]) return false
  }
  return true
}

export function filterCandidates(words: readonly string[], guesses: string[], feedback: Pattern[]): string[] {
  const out: string[] = []
  for (const w of words) if (matchesAll(w, guesses, feedback)) out.push(w)
  return out
}

/** Hard mode: a new word has to keep the green letters of `guess` in their place and to use its yellow ones. */
export function keepsHints(word: string, guess: string, pattern: Pattern): boolean {
  const unused = [...word]
  for (let i = 0; i < guess.length; i++, pattern = Math.floor(pattern / 3)) {
    const colour = pattern % 3
    if (colour === GREEN && word[i] !== guess[i]) return false
    if (colour === 0) continue
    const at = unused.indexOf(guess[i])
    if (at === -1) return false
    unused.splice(at, 1)
  }
  return true
}

/** Which words may be played now, or null if all. */
export function allowedIn(state: GameState): ((word: string) => boolean) | null {
  if (!state.hard || state.boardCount > 1) return null
  const { feedback } = state.boards[0]
  return (word) => state.guesses.every((g, i) => keepsHints(word, g, feedback[i]))
}
