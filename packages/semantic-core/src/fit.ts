import type { RankCache } from './ranks'
import type { VectorSet } from './vectors'

export interface FitObservation {
  /** Index of the observed word in the pool. */
  index: number
  /** Rank the provider returned for it. */
  rank: number
}

/**
 * How badly every word fits as the answer; lower is better. For each known word: the squared difference between the
 * logarithms of its number in the game and in our model, divided by the number, because near words tell much more.
 *
 * Frequent words get a bonus. It is added after the fit was divided by its mean: far words make the fit of all candidates
 * small and similar, and a bonus of a fixed size would then decide alone (in a real game it put the answer at place 1,327
 * of our list instead of 1).
 */
export function scoreCandidates(
  vs: VectorSet,
  cache: RankCache,
  observations: FitObservation[],
  priorLambda: number,
): Float64Array {
  const count = vs.words.length
  const out = new Float64Array(count)

  for (const obs of observations) {
    const ranks = cache.get(obs.index)
    const logObserved = Math.log(obs.rank)
    const weight = 1 / obs.rank
    for (let c = 0; c < count; c++) {
      const diff = Math.log(ranks[c]) - logObserved
      out[c] += diff * diff * weight
    }
  }

  if (priorLambda !== 0) {
    let sum = 0
    for (let c = 0; c < count; c++) sum += out[c]
    const mean = sum / count
    const scale = Number.isFinite(mean) && mean > 0 ? mean : 1
    for (let c = 0; c < count; c++) out[c] = out[c] / scale + priorLambda * Math.log(c + 1)
  }
  return out
}

/** Indices of the best-scoring candidates, ascending by loss, skipping `exclude`. */
export function rankCandidates(scores: Float64Array, exclude: Set<number>, limit: number): number[] {
  const order: number[] = []
  for (let c = 0; c < scores.length; c++) if (!exclude.has(c)) order.push(c)
  order.sort((a, b) => scores[a] - scores[b] || a - b)
  return order.slice(0, limit)
}
