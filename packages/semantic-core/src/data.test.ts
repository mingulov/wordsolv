import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { parsePaste } from './gamefile'
import { assertProbeLadderMatches, parseProbeLadder } from './probe'
import { CONTEXTNO_RU } from './profile'
import { isSuggestable, parseSuggestable } from './suggestable'
import { normalizeWord } from './types'
import { parseVectors } from './vectors'

// The shipped data files.
const dict = join(import.meta.dirname, '..', 'dict')
const vectors = parseVectors(new Uint8Array(readFileSync(join(dict, 'assets', 'ru.vec.bin'))))
const mask = parseSuggestable(new Uint8Array(readFileSync(join(dict, 'assets', 'ru.suggestable.bin'))))
const ladder = parseProbeLadder(readFileSync(join(dict, 'assets', 'ru.probes.json'), 'utf8'))
const refused = readFileSync(join(dict, 'refused.txt'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'))
const suggestable = (word: string): boolean => vectors.index.has(word) && isSuggestable(mask, vectors.index.get(word)!)

it('belongs together', () => {
  assertProbeLadderMatches(ladder, vectors.hash)
  expect(mask).toMatchObject({ dictHash: vectors.hash, count: vectors.words.length })
})

it('never suggests words that the game refuses, fragments, abbreviations or names', () => {
  expect(refused.length).toBeGreaterThan(20)
  for (const word of [...refused, 'км', 'руб', 'етербург', 'саша', 'ростов', 'яндекс']) {
    expect(suggestable(word), word).toBe(false)
    expect(ladder.probes, word).not.toContain(word)
  }
})

it('can suggest every word that the game is known to accept', () => {
  const lists = JSON.parse(readFileSync(join(dict, 'recorded', 'neighbours.json'), 'utf8')) as Record<string, string[]>
  const words = Object.entries(lists).flat(2).map(normalizeWord).filter((w) => vectors.index.has(w) && !refused.includes(w))
  expect(words.length).toBeGreaterThan(5000)
  expect(words.filter((w) => !suggestable(w))).toEqual([])
})

it('starts only with probe words that the game is known to accept', () => {
  const games = readdirSync(join(dict, 'recorded', 'games')).map((f) => parsePaste(readFileSync(join(dict, 'recorded', 'games', f), 'utf8'), CONTEXTNO_RU.id).state)
  const accepted = new Set(games.flatMap((g) => g.observations.map((o) => o.word)))
  expect(games).toHaveLength(5)
  expect(ladder.probes.filter((w) => !accepted.has(w))).toEqual([])
  for (const word of games.flatMap((g) => g.rejected)) expect(refused, word).toContain(word)
})
