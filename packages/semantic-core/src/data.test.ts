import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { assertProbeLadderMatches, parseProbeLadder } from './probe'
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
  const gold = join(import.meta.dirname, '../../../docs/superpowers/specs/assets/contextno-gold-40x300.json')
  const lists = JSON.parse(readFileSync(gold, 'utf8')) as Record<string, string[]>
  const words = Object.entries(lists).flat(2).map(normalizeWord).filter((w) => vectors.index.has(w) && !refused.includes(w))
  expect(words.length).toBeGreaterThan(5000)
  expect(words.filter((w) => !suggestable(w))).toEqual([])
})
