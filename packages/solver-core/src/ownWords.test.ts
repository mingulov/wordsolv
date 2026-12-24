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

describe('the own first word of a user', () => {
  const first = (firstWord: string | undefined, dict = ru5, state = newGame('ru', 5, 4)) =>
    suggest(state, dict, { ...defaultOptions(), firstWord }).suggestions

  it('comes first, and the other good words follow', () => {
    expect(first(undefined)[0]).toMatchObject({ word: 'терка', source: 'opener' })
    const words = first('парок')
    expect(words[0]).toMatchObject({ word: 'парок', source: 'own', isCandidateFor: [0, 1, 2, 3] })
    expect(words).toHaveLength(10)
    expect(words.filter((s) => s.word === 'парок')).toHaveLength(1)
    expect(first('терка')[0].source).toBe('opener') // the same as ours
    expect(first('ыыыыы')[0]).toMatchObject({ word: 'ыыыыы', isCandidateFor: [] }) // their choice, even if we don't know it
  })

  it('is not suggested if the game refuses it, and changes nothing later in the game', () => {
    expect(first('парок', withOwnWords(ru5, ['парок'], []))[0].word).toBe('терка')
    const state = played(['лимон'], ['терка'])
    expect(first('парок', ru5, state)).toEqual(first(undefined, ru5, state))
  })
})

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

  it('a refused word is no possible answer, not even when only rare words are left', () => {
    const words = ['терка', 'пилон', 'судья']
    const state = played(['палец'], words)
    const { feedback } = state.boards[0]
    expect(boardView(ru5, words, feedback)).toEqual({ candidates: ['палец'], tier: 1 })
    const dict = withOwnWords(ru5, ['палец'], [])
    const rare = boardView(dict, words, feedback)
    expect(rare.tier).toBe(2)
    expect(rare.candidates).toContain('палех')
    expect(rare.candidates).not.toContain('палец')
    expect(suggest(state, dict).suggestions.map((s) => s.word)).not.toContain('палец')
    // If no other word fits, then the answer is a word that we don't know.
    expect(boardView(withOwnWords(ru5, ['палец', ...rare.candidates], []), words, feedback).candidates).toEqual([])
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
