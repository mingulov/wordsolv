import type { SemanticResult, SemanticState } from '@wordsolv/semantic-core'

export interface SemanticAssetUrls {
  vectors: string
  probes: string
  profiles: string
  suggestable: string
}

export interface SemanticRequest {
  id: number
  state: SemanticState
  limit: number
  urls: SemanticAssetUrls
}

export type SemanticReply = { id: number } & (
  | { result: SemanticResult }
  /** `network`: the data could not be loaded. */
  | { error: 'network' | 'engine' }
  /** Bytes of the big data file received so far. */
  | { loaded: number }
)
