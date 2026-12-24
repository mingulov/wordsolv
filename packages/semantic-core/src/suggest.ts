import { rankCandidates, scoreCandidates, type FitObservation } from './fit'
import { nextProbes } from './probe'
import type { Profile } from './profile'
import { agreement, type RankCache } from './ranks'
import { isSuggestable, type SuggestableMask } from './suggestable'
import type { VectorSet } from './vectors'
import type { SemanticResult, SemanticState, SemanticSuggestion } from './types'

export interface SuggestInput {
  state: SemanticState
  vectors: VectorSet
  profile: Profile
  ladder: string[]
  cache: RankCache
  limit?: number
  /** Words that the game refused in earlier games. */
  refused?: readonly string[]
  /** Which words may be suggested; without it, all. A word that the user typed counts in any case. */
  suggestable?: SuggestableMask
}

const DEFAULT_LIMIT = 10

/**
 * While no guess is near, the suggestions are partly fixed probe words, which show the way for any answer. They lead
 * for the first words; then the best-fitting words do. In simulated games with recorded puzzles (first suggestion always
 * played), ten probes and then the fit solved 29 to 33 of 40 within 20 words, and probes to the end 17 to 20. Leading
 * with the fit from the start is no better, and much worse if the real numbers differ more from our model than measured.
 */
const PROBES_LEAD_FOR = 10
const PROBES_LEADING = 0.5
const PROBES_FOLLOWING = 0.3

export function suggest(input: SuggestInput): SemanticResult {
  const { state, vectors, profile, ladder, cache } = input
  const limit = input.limit ?? DEFAULT_LIMIT

  const observations: FitObservation[] = []
  const unvectorised: string[] = []
  let bestRank: number | null = null
  for (const obs of state.observations) {
    const rank = obs.feedback.rank
    if (bestRank === null || rank < bestRank) bestRank = rank
    const index = vectors.index.get(obs.word)
    if (index === undefined) unvectorised.push(obs.word)
    else observations.push({ index, rank })
  }

  const solved = bestRank === 1
  const regime: 'explore' | 'exploit' =
    !solved && bestRank !== null && bestRank <= profile.exploreThreshold ? 'exploit' : 'explore'

  if (solved) {
    const answer = state.observations.find((o) => o.feedback.rank === 1)!.word
    const agrees = agreement(vectors, cache, answer, state.observations)
    return { regime: 'exploit', bestRank, suggestions: [], unvectorised, ...(agrees !== null && { agreement: agrees }) }
  }

  const used = new Set<string>([...state.observations.map((o) => o.word), ...state.rejected, ...(input.refused ?? [])])
  const excluded = new Set<number>()
  for (const word of used) {
    const index = vectors.index.get(word)
    if (index !== undefined) excluded.add(index)
  }

  const lead = state.observations.length + state.rejected.length < PROBES_LEAD_FOR
  const share = regime === 'exploit' ? 0 : Math.max(1, Math.round(limit * (lead ? PROBES_LEADING : PROBES_FOLLOWING)))
  const probes = nextProbes(ladder, used, share).map((word): SemanticSuggestion => ({ word, score: 0, source: 'probe' }))

  const scores = scoreCandidates(vectors, cache, observations, profile.priorLambda)
  // Unsuitable words are only kept out of the suggestions: if the player typed one, it still counts as an observation.
  const mask = input.suggestable
  if (mask) for (let i = 0; i < Math.min(vectors.words.length, mask.count); i++) if (!isSuggestable(mask, i)) excluded.add(i)
  for (const { word } of probes) if (vectors.index.has(word)) excluded.add(vectors.index.get(word)!)
  const fit = rankCandidates(scores, excluded, limit - probes.length)
    .map((index): SemanticSuggestion => ({ word: vectors.words[index], score: scores[index], source: 'fit' }))

  const suggestions = lead ? [...probes, ...fit] : [...fit, ...probes]
  return { regime, bestRank, suggestions, unvectorised }
}
