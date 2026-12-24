import type { GameState, GuessRating, SolveResult, TileRepair } from '@wordsolv/solver-core'

export interface SuggestRequest {
  id: number
  type: 'suggest'
  state: GameState
  /** See `withOwnWords`. */
  refused: string[]
  learned: string[]
  /** See `SolverOptions`. */
  firstWord?: string
  dictUrl: string
  m0Url: string
}

export interface ProgressReply { id: number; type: 'progress'; message: 'loading-dictionary' }

/** The advice, sent as soon as it is known. */
export interface ResultReply {
  id: number
  type: 'result'
  result: SolveResult
  contradictions: { board: number; guessIndex: number }[]
  unknownGuesses: string[]
}

/** What takes longer and nobody waits for; not sent if a newer request arrives meanwhile. */
export interface DetailsReply { id: number; type: 'details'; ratings: GuessRating[]; repairs: TileRepair[] }

export interface ErrorReply {
  id: number
  type: 'error'
  /** `network`: the dictionary could not be loaded. */
  message: 'network' | 'engine'
}

export type WorkerReply = ProgressReply | ResultReply | DetailsReply | ErrorReply

/** The advice for one position. `ratings` are null until they are calculated. */
export interface Reply extends Omit<ResultReply, 'id' | 'type'> {
  ratings: GuessRating[] | null
  repairs: TileRepair[]
}
