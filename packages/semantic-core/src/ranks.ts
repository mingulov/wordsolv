import type { Observation } from './types'
import { similarityTo, type VectorSet } from './vectors'

/**
 * The place of every word in the list of words near `wordIndex`, among the `rankUniverse` most frequent words (about as
 * many as the game knows; the pool is sorted by frequency).
 *
 * Strictly, the solver needs the opposite: the place of the known word in the list of every candidate. The two differ a
 * little, but this one can be calculated once per known word instead of once per candidate.
 */
export function predictedRanks(vs: VectorSet, wordIndex: number, rankUniverse: number): Int32Array {
  const count = vs.words.length
  const sims = similarityTo(vs, wordIndex, new Float32Array(count))

  const universe = Math.min(rankUniverse, count)
  const sorted = sims.slice(0, universe)
  sorted.sort()                      // ascending
  // reverse in place -> descending
  for (let a = 0, b = universe - 1; a < b; a++, b--) {
    const t = sorted[a]
    sorted[a] = sorted[b]
    sorted[b] = t
  }

  const out = new Int32Array(count)
  for (let c = 0; c < count; c++) {
    // number of universe words strictly more similar than c
    let lo = 0
    let hi = universe
    const s = sims[c]
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (sorted[mid] > s) lo = mid + 1
      else hi = mid
    }
    out[c] = lo + 1
  }
  return out
}

const MIN_WORDS_TO_JUDGE = 20

/**
 * How well the numbers of a finished game agree with our model, from -1 to 1: the rank correlation of both orders.
 * Recorded games have 0.63 to 0.96, numbers of an unrelated model about 0. Null if there are too few words to tell.
 */
export function agreement(vs: VectorSet, cache: RankCache, answer: string, observations: readonly Observation[]): number | null {
  const secret = vs.index.get(answer)
  if (secret === undefined) return null
  const predicted = cache.get(secret)
  const pairs = observations.flatMap(({ word, feedback }): [number, number][] => {
    const index = vs.index.get(word)
    return index === undefined || index === secret ? [] : [[feedback.rank, predicted[index]]]
  })
  const n = pairs.length
  if (n < MIN_WORDS_TO_JUDGE) return null
  const places = (side: 0 | 1): number[] => {
    const place: number[] = []
    pairs.map((_, i) => i).sort((a, b) => pairs[a][side] - pairs[b][side]).forEach((i, at) => { place[i] = at })
    return place
  }
  const [theirs, ours] = [places(0), places(1)]
  const distance = theirs.reduce((sum, p, i) => sum + (p - ours[i]) ** 2, 0)
  return 1 - (6 * distance) / (n * (n * n - 1))
}

/** Memoises predicted ranks per observed word. Adding a guess costs one matvec + one sort. */
export class RankCache {
  private readonly entries = new Map<number, Int32Array>()

  constructor(
    private readonly vs: VectorSet,
    private readonly rankUniverse: number,
  ) {}

  /**
   * Returns the cached ranks for `wordIndex`, computing and memoising them on first access.
   * The returned array is owned by the cache (not copied) — callers must not mutate it,
   * or every future `get(wordIndex)` will return the corrupted array.
   */
  get(wordIndex: number): Int32Array {
    const hit = this.entries.get(wordIndex)
    if (hit) return hit
    const computed = predictedRanks(this.vs, wordIndex, this.rankUniverse)
    this.entries.set(wordIndex, computed)
    return computed
  }

  get size(): number {
    return this.entries.size
  }
}
