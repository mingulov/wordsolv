import type { GameState, Language } from '@wordsolv/solver-core'

export interface Session {
  id: string
  name: string
  state: GameState
  updatedAt: number
  // The fields below are optional so that older versions of the app can still read a saved game.
  /** How many of the newest words have no confirmed colours yet: their rows must not be used for advice. */
  uncoloured?: number
  /** board → rows to check, because the board turned out not to be solved when they were played */
  recheck?: Record<number, number[]>
  /** board → row → colours hidden by an earlier all-green row; they return if that row changes */
  covered?: Record<number, Record<number, number>>
  /** A practice game: the words that this app has chosen. */
  answers?: string[]
  /** The next board has just opened, so all words get their colours on it. */
  opening?: boolean
}

export interface GameKind {
  language: Language
  wordLength: number
  boardCount: number
  /** Only if it differs from the usual number. */
  maxGuesses?: number
  /** Only with one board. */
  hard?: boolean
  /** Only with several boards: they open one after another. */
  oneByOne?: boolean
  /** This app chooses the words. */
  practice?: boolean
}

/** What a new game has to be like to be of the same kind. */
export function kindOf({ state, answers }: Session): GameKind {
  const { language, wordLength, boardCount, hard, open } = state
  return { language, wordLength, boardCount, ...(hard && { hard }), ...(open && { oneByOne: true }), ...(answers && { practice: true }) }
}

export interface Settings {
  uiLang: 'en' | 'ru'
  theme: 'auto' | 'light' | 'dark'
  glyphs: boolean
  /** `<language>-<length>` → the words the user always starts with */
  openings: Record<string, string[]>
  /** The same keys → words that the user's game does not accept */
  refused: Record<string, string[]>
  /** The same keys → answers of the user's games that are missing in our dictionary */
  learned: Record<string, string[]>
  /** Words that Contexto does not know */
  contextoRefused: string[]
  /** The kind of game started last. */
  last?: GameKind
}

export function dictUrlFor(state: Pick<GameState, 'language' | 'wordLength'>): string {
  return `${import.meta.env.BASE_URL}dict/${state.language}-${state.wordLength}.txt`
}

export function m0UrlFor(state: Pick<GameState, 'language' | 'wordLength'>): string {
  return `${import.meta.env.BASE_URL}dict/${state.language}-${state.wordLength}.m0.bin`
}

export type { Language }
