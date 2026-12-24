import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { rankCandidates, scoreCandidates, type FitObservation } from './fit'
import { CONTEXTNO_RU } from './profile'
import { RankCache } from './ranks'
import { normalizeWord } from './types'
import { parseVectors } from './vectors'

const dict = join(import.meta.dirname, '..', 'dict')

/** The quality gate: with eight known words, the answer is in the top ten for 39 of the 40 recorded puzzles. */
it('finds the answer of recorded puzzles', () => {
  const vectors = parseVectors(new Uint8Array(readFileSync(join(dict, 'assets', 'ru.vec.bin'))))
  const puzzles = JSON.parse(readFileSync(join(dict, 'recorded', 'neighbours.json'), 'utf8')) as Record<string, string[]>
  const cache = new RankCache(vectors, CONTEXTNO_RU.rankUniverse)
  const missed: string[] = []
  for (const [answer, near] of Object.entries(puzzles)) {
    const known: FitObservation[] = []
    for (let i = 1; i < near.length && known.length < 8; i += 37) {
      const index = vectors.index.get(normalizeWord(near[i]))
      if (index !== undefined) known.push({ index, rank: i + 1 })
    }
    const top = rankCandidates(scoreCandidates(vectors, cache, known, CONTEXTNO_RU.priorLambda), new Set(), 10)
    if (!top.includes(vectors.index.get(normalizeWord(answer))!)) missed.push(answer)
  }
  expect(Object.keys(puzzles)).toHaveLength(40)
  expect(missed.length, missed.join(', ')).toBeLessThanOrEqual(4)
})
