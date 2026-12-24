import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDictAsset } from './dictionary'
import { keepsHints } from './filter'
import { parseGameFile, serializeGameFile } from './gamefile'
import { scoreGuess, stringToPattern } from './pattern'
import { rateGuesses } from './rate'
import { simulateGames } from './simulate'
import { suggest } from './solver'
import { defaultOptions, newGame, parseGameState, serializeGameState } from './types'

const en5 = parseDictAsset(readFileSync(join(import.meta.dirname, '..', 'dict', 'assets', 'en-5.txt'), 'utf8'))

function played(answer: string, words: string[], hard: boolean) {
  const state = newGame('en', 5, 1, 6, hard)
  for (const w of words) {
    state.guesses.push(w)
    state.boards[0].feedback.push(scoreGuess(w, answer))
  }
  return state
}

describe('hard mode', () => {
  it('a word must keep green letters in their place and use the yellow ones', () => {
    const colours = (s: string) => stringToPattern(s.replace(/[+*-]/g, (c) => ({ '+': 'G', '*': 'Y', '-': 'X' })[c]!))
    expect(keepsHints('crate', 'crane', colours('+++-+'))).toBe(true)
    expect(keepsHints('trace', 'crane', colours('+++-+'))).toBe(false) // c is not in its place
    expect(keepsHints('slate', 'tears', colours('***-*'))).toBe(true)
    expect(keepsHints('stare', 'tears', colours('***--'))).toBe(true) // gray letters may be used again
    expect(keepsHints('blame', 'tears', colours('***--'))).toBe(false) // no t
    expect(keepsHints('eager', 'eerie', colours('+*---'))).toBe(true) // needs two e
    expect(keepsHints('ember', 'eerie', colours('+*---'))).toBe(true)
    expect(keepsHints('earth', 'eerie', colours('+*---'))).toBe(false)
  })

  // _atch: match, catch, hatch, watch, patch, batch, latch
  const trap = ['slate', 'patch']
  it('suggests only words that keep all hints, also at the end of a game', () => {
    for (const words of [['slate'], trap]) {
      const state = played('watch', words, true)
      const { suggestions } = suggest(state, en5)
      expect(suggestions.length).toBeGreaterThan(0)
      for (const s of suggestions)
        words.forEach((w, i) => expect(keepsHints(s.word, w, state.boards[0].feedback[i]), `${s.word} after ${w}`).toBe(true))
    }
    // Without hard mode another word is better here: it tests several first letters at once.
    expect(suggest(played('watch', trap, false), en5).suggestions[0].word).not.toMatch(/atch$/)
  })

  it('compares a played word with the best allowed one', () => {
    const state = played('watch', [...trap, 'match'], true)
    const rating = rateGuesses(state, en5, defaultOptions())[2]
    expect(rating.bestWord).toMatch(/atch$/)
  })

  it('has no effect with several boards', () => {
    const state = newGame('en', 5, 2, 7, true)
    expect(state.hard).toBeUndefined()
  })

  it('is kept in saved games and files', () => {
    const state = played('watch', trap, true)
    expect(parseGameState(serializeGameState(state)).hard).toBe(true)
    const file = serializeGameFile(state)
    expect(file).toContain('hard yes')
    expect(parseGameFile(file).state).toEqual(state)
    expect(parseGameFile(file.replace('hard yes', 'hard no')).state.hard).toBeUndefined()
    expect(() => parseGameFile(file.replace('hard yes', 'hard maybe'))).toThrow('hard must be yes or no')
    expect(parseGameFile('lang en\nlen 5\nboards 2\nhard yes').warnings).toEqual(['hard mode is only for one board; ignored'])
    expect(parseGameFile('lang en\nlen 4\nboards 1\nhard +--*').state.guesses).toEqual(['hard']) // the word
  })

  it('is played by the simulation, and never breaks its own rule', () => {
    const hard = simulateGames(en5, 1, 40, 3, (s, d) => {
      const r = suggest(s, d)
      s.guesses.forEach((w, i) => expect(keepsHints(r.suggestions[0].word, w, s.boards[0].feedback[i])).toBe(true))
      return r
    }, { hard: true })
    expect(hard.wins).toBeGreaterThanOrEqual(37)
  })
})
