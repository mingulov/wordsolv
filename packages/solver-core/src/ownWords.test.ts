import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { dictHashOf, parseMove0 } from './book'
import { boardView, parseDictAsset, withOwnWords } from './dictionary'
import { unknownWords } from './gamefile'
import { scoreGuess } from './pattern'
import { rateGuesses } from './rate'
import { suggest } from './solver'
import { defaultOptions, newGame } from './types'

const assets = join(import.meta.dirname, '..', 'dict', 'assets')
const ru5 = parseDictAsset(readFileSync(join(assets, 'ru-5.txt'), 'utf8'))
const file = readFileSync(join(assets, 'ru-5.m0.bin'))
const move0 = parseMove0(file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer, ru5)!

function played(answers: string[], words: string[]) {
  const state = newGame('ru', 5, answers.length)
  for (const w of words) {
    state.guesses.push(w)
    state.boards.forEach((b, i) => b.feedback.push(scoreGuess(w, answers[i])))
  }
  return state
}

describe('what the game of this user taught us', () => {
  it('a refused word is never suggested, not even first or at the end', () => {
    const state = played(['лимон'], ['терка'])
    const best = suggest(state, ru5).suggestions.map((s) => s.word)
    const dict = withOwnWords(ru5, ['терка', ...best], [])
    expect(suggest(newGame('ru', 5, 4), dict).suggestions.map((s) => s.word)).not.toContain('терка')
    const now = suggest(state, dict)
    expect(now.suggestions).toHaveLength(10)
    for (const w of best) expect(now.suggestions.map((s) => s.word)).not.toContain(w)
    expect(rateGuesses(state, dict, defaultOptions())[0].bestWord).not.toBe('терка')
  })

  it('a refused word is no possible answer, unless nothing else fits', () => {
    const words = ['терка']
    const { feedback } = played(['лимон'], words).boards[0]
    const fits = boardView(ru5, words, feedback).candidates
    expect(fits).toContain('лимон')
    expect(boardView(withOwnWords(ru5, ['лимон'], []), words, feedback).candidates).toEqual(fits.filter((w) => w !== 'лимон'))
    expect(boardView(withOwnWords(ru5, fits, []), words, feedback).candidates).toContain('лимон')
  })

  it('a word that was an answer once can be one again', () => {
    expect(ru5.index.has('кринж')).toBe(false)
    const dict = withOwnWords(ru5, [], ['кринж', 'терка', 'слишком'])
    const state = played(['кринж'], ['терка', 'пилон'])
    expect(suggest(state, ru5).boards[0].candidates).not.toContain('кринж')
    expect(suggest(state, dict).boards[0].candidates).toContain('кринж')
    expect(unknownWords(played(['кринж'], ['кринж']), dict)).toEqual([])
    expect(dict.words.length).toBe(ru5.words.length + 1)
  })

  it('the book for the empty board still belongs to the dictionary', () => {
    const dict = withOwnWords(ru5, ['силон'], ['кринж'])
    expect(dictHashOf(dict)).toBe(dictHashOf(ru5))
    const { suggestions } = suggest(newGame('ru', 5, 2), dict, defaultOptions(), { dictHash: dictHashOf(ru5), move0 })
    for (const s of suggestions) expect(s.score).toBeGreaterThan(1)
  })

  it('changes nothing without such words', () => {
    expect(withOwnWords(ru5, [], ['терка'])).toBe(ru5)
  })
})
