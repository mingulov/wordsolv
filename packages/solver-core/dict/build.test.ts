import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDictAsset } from '../src/dictionary'
import { buildDictionaries } from './build'

const asset = (name: string) =>
  parseDictAsset(readFileSync(join(import.meta.dirname, 'assets', name), 'utf8'))

it('the word lists from other projects are exactly the ones that were recorded', () => {
  const raw = join(import.meta.dirname, 'raw')
  const recorded = readFileSync(join(raw, 'checksums.txt'), 'utf8').trim().split('\n').map((line) => line.split(/\s+/))
  for (const [sum, name] of recorded) expect(createHash('sha256').update(readFileSync(join(raw, name))).digest('hex'), name).toBe(sum)
  const ours = ['checksums.txt', 'en_extra.txt', 'ru_extra.txt', 'ru_refused.txt']
  expect(recorded.map(([, name]) => name).sort()).toEqual(readdirSync(raw).filter((f) => !ours.includes(f)).sort())
})

describe('built dictionary assets', () => {
  it('are up to date with the word lists', () => {
    const built = buildDictionaries()
    expect(built.size).toBe(16)
    for (const [name, text] of built) expect(text === readFileSync(join(import.meta.dirname, 'assets', name), 'utf8'), `${name}: run dict/build.ts`).toBe(true)
  })
  it('exist for every language and length with sane sizes', () => {
    for (const lang of ['en', 'ru'] as const) {
      for (let len = 4; len <= 8; len++) {
        const d = asset(`${lang}-${len}.txt`)
        expect(d.language).toBe(lang)
        expect(d.wordLength).toBe(len)
        expect(d.t1Count).toBeGreaterThanOrEqual(300)
        expect(d.words.length).toBeGreaterThanOrEqual(1000)
        expect(new Set(d.words).size).toBe(d.words.length) // no duplicates
        for (const w of d.words.slice(0, 50)) expect(w).toHaveLength(len)
      }
    }
  })
  it('ru-5 covers the primary target with realistic volume', () => {
    const d = asset('ru-5.txt')
    expect(d.words.length).toBeGreaterThanOrEqual(3000)
    expect(d.words.length).toBeLessThanOrEqual(4000)
    expect(d.words.some((w) => w.includes('ё'))).toBe(false) // ё normalized away
  })
  it('real answers of the games come first, words that the games refuse come last', () => {
    const raw = (name: string) => readFileSync(join(import.meta.dirname, 'raw', name), 'utf8').split('\n').filter(Boolean)
    for (const lang of ['ru', 'en'] as const)
      for (const word of raw(`${lang}_extra.txt`)) {
        const d = asset(`${lang}-${word.length}.txt`)
        expect(d.words.indexOf(word), word).toBeGreaterThanOrEqual(0)
        expect(d.words.indexOf(word), word).toBeLessThan(d.t1Count)
      }
    for (const len of [4, 5, 6]) {
      const refused = raw('ru_refused.txt').filter((w) => w.length === len)
      expect(asset(`ru-${len}.txt`).words.slice(-refused.length).sort()).toEqual(refused.sort())
    }
  })
  it('t1 is frequency-ordered common words (spot check)', () => {
    const en5 = asset('en-5.txt')
    const idx = (w: string) => en5.words.indexOf(w)
    expect(idx('about')).toBeGreaterThanOrEqual(0)
    expect(idx('about')).toBeLessThan(en5.t1Count)
  })
})
