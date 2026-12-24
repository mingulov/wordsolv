import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { agreement, parsePaste, parseVectors, CONTEXTNO_RU, RankCache } from './index'

const dict = join(import.meta.dirname, '..', 'dict')

it('tells games of our model from games of another one', () => {
  const vs = parseVectors(new Uint8Array(readFileSync(join(dict, 'assets', 'ru.vec.bin'))))
  const cache = new RankCache(vs, CONTEXTNO_RU.rankUniverse)
  for (const file of readdirSync(join(dict, 'recorded', 'games'))) {
    const text = readFileSync(join(dict, 'recorded', 'games', file), 'utf8')
    const answer = /answer: (\S+)/.exec(text)![1]
    const { observations } = parsePaste(text, CONTEXTNO_RU.id).state
    expect(agreement(vs, cache, answer, observations), answer).toBeGreaterThan(0.6)
    // The same words with the numbers of another game.
    const ranks = observations.map((o) => o.feedback.rank)
    const mixed = observations.map((o, i) => ({ ...o, feedback: { kind: 'rank' as const, rank: ranks[(i * 37 + 11) % ranks.length] } }))
    expect(agreement(vs, cache, answer, mixed), answer).toBeLessThan(0.35)
    expect(agreement(vs, cache, answer, observations.slice(0, 15))).toBeNull() // too few to tell
    expect(agreement(vs, cache, 'непонятно', observations)).toBeNull()
  }
})
