import { MOVE1_MAX_LEN, type GameState, type Language } from '@wordsolv/solver-core'
import type { SolveMode } from '../worker/protocol'

export interface Session {
  id: string
  name: string
  state: GameState
  mode: SolveMode
  updatedAt: number
  // The fields below are optional so that older versions of the app can still read a saved game.
  /** How many of the newest words have no confirmed colours yet: their rows must not be used for advice. */
  uncoloured?: number
  /** board → rows to check, because the board turned out not to be solved when they were played */
  recheck?: Record<number, number[]>
  /** board → row → colours hidden by an earlier all-green row; they return if that row changes */
  covered?: Record<number, Record<number, number>>
}

export interface GameKind {
  language: Language
  wordLength: number
  boardCount: number
  /** Only if it differs from the usual number. */
  maxGuesses?: number
}

export interface Settings {
  uiLang: 'en' | 'ru'
  theme: 'auto' | 'light' | 'dark'
  glyphs: boolean
  /** `<language>-<length>` → the words the user always starts with */
  openings: Record<string, string[]>
  /** The kind of game started last. */
  last?: GameKind
}

export function configKey(state: GameState): string {
  return `${state.language}-${state.wordLength}x${state.boardCount}`
}

export function dictUrlFor(state: GameState): string {
  return `${import.meta.env.BASE_URL}dict/${state.language}-${state.wordLength}.txt`
}

export function m0UrlFor(state: GameState): string {
  return `${import.meta.env.BASE_URL}dict/${state.language}-${state.wordLength}.m0.bin`
}

/** null when this config has no move-1 book (word lengths above MOVE1_MAX_LEN). */
export function m1UrlFor(state: GameState): string | null {
  if (state.wordLength > MOVE1_MAX_LEN) return null
  return `${import.meta.env.BASE_URL}dict/${state.language}-${state.wordLength}.m1.bin.gz`
}

export type { Language }
