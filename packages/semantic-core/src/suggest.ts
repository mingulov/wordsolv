import { rankCandidates, resolvePriorLambda, scoreCandidates, type FitObservation } from './fit'
import { nextProbes } from './probe'
import type { RankCache } from './ranks'
import { isSuggestable, type SuggestableMask } from './suggestable'
import type { VectorSet } from './vectors'
import type { ProviderProfile, SemanticResult, SemanticState, SemanticSuggestion } from './types'

export interface SuggestInput {
  state: SemanticState
  vectors: VectorSet
  profile: ProviderProfile
  ladder: string[]
  cache: RankCache
  limit?: number
  /**
   * Optional "may we proactively suggest this?" bitmap (`bin/build-candidates.py`).
   * When present, pool words whose bit is 0 are skipped by the **fit** branch only —
   * they are still scored normally if the player typed one as an observation, still
   * count toward `bestRank`/regime, and never touch probe suggestions (probes are
   * already noun-whitelisted). Callers must have already checked
   * `suggestable.dictHash` against `vectors.hash` themselves; this function does not
   * re-check it. Omitting this field keeps behaviour exactly as before it existed.
   */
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
  // Only observations at or below `informativeRankLimit` count toward the
  // per-N `priorLambdaSchedule` lookup below — the schedule was calibrated
  // against this count, not against every observation ever made (a real
  // session accumulates far guesses that must not inflate it into silently
  // selecting the high-N lambda; see `ProviderProfile.informativeRankLimit`).
  let informativeCount = 0

  for (const obs of state.observations) {
    if (obs.feedback.kind !== 'rank') continue
    const rank = obs.feedback.rank
    if (bestRank === null || rank < bestRank) bestRank = rank
    const index = vectors.index.get(obs.word)
    if (index === undefined) {
      unvectorised.push(obs.word)
    } else {
      observations.push({ index, rank })
      if (rank <= profile.informativeRankLimit) informativeCount++
    }
  }

  const solved = bestRank === 1
  const regime: 'explore' | 'exploit' =
    !solved && bestRank !== null && bestRank <= profile.exploreThreshold ? 'exploit' : 'explore'

  if (solved) return { regime: 'exploit', bestRank, suggestions: [], unvectorised }

  const used = new Set<string>([...state.observations.map((o) => o.word), ...state.rejected])
  const excluded = new Set<number>()
  for (const word of used) {
    const index = vectors.index.get(word)
    if (index !== undefined) excluded.add(index)
  }

  const lead = state.observations.length + state.rejected.length < PROBES_LEAD_FOR
  const share = regime === 'exploit' ? 0 : Math.max(1, Math.round(limit * (lead ? PROBES_LEADING : PROBES_FOLLOWING)))
  const probes = nextProbes(ladder, used, share).map((word): SemanticSuggestion => ({ word, score: 0, source: 'probe' }))

  const scores = scoreCandidates(vectors, cache, observations, resolvePriorLambda(profile, informativeCount))
  // Unsuitable words are only kept out of the suggestions: if the player typed one, it still counts as an observation.
  const mask = input.suggestable
  if (mask) for (let i = 0; i < Math.min(vectors.words.length, mask.count); i++) if (!isSuggestable(mask, i)) excluded.add(i)
  for (const { word } of probes) if (vectors.index.has(word)) excluded.add(vectors.index.get(word)!)
  const fit = rankCandidates(scores, excluded, limit - probes.length)
    .map((index): SemanticSuggestion => ({ word: vectors.words[index], score: scores[index], source: 'fit' }))

  const suggestions = lead ? [...probes, ...fit] : [...fit, ...probes]
  return { regime, bestRank, suggestions, unvectorised }
}
