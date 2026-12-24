import type { SemanticResult, SemanticState } from '@wordsolv/semantic-core'

export interface SemanticAssetUrls {
  vectors: string
  probes: string
  suggestable: string
}

export interface SemanticRequest {
  id: number
  state: SemanticState
  /** Words that the game refused earlier. */
  refused: string[]
  limit: number
  urls: SemanticAssetUrls
}

export type SemanticReply = { id: number } & (
  | { result: SemanticResult }
  /** `network`: the data could not be loaded. */
  | { error: 'network' | 'engine' }
  /** Bytes of the big data file received so far. */
  | { loaded: number }
  /** The browser has no room for the data, so every visit downloads it again. */
  | { notKept: true }
)
