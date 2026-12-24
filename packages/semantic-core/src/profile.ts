/** What the solver has to know about one game site. The numbers are explained in ../BENCHMARKS.md. */
export interface Profile {
  /** Part of saved games, so it can never change. */
  id: string
  /** About how many words the game knows. Its numbers are places in a list of this length. */
  rankUniverse: number
  /** How strongly frequent words are preferred; 0 = not at all. */
  priorLambda: number
  /** From this number on, only words close to the best ones are suggested. */
  exploreThreshold: number
}

/** контекстно.рф */
export const CONTEXTNO_RU: Profile = { id: 'contextno-ru', rankUniverse: 21_000, priorLambda: 0.06, exploreThreshold: 500 }
