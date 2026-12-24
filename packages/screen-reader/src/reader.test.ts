import { newGame, scoreGuess, stringToPattern, type GameState } from '@wordsolv/solver-core'
import { describe, expect, it } from 'vitest'
import { hueOf, meaningsOf } from './colours'
import { combine, continuesGame, gameOf, shortBoards, type ReadResult } from '.'

const rgb = (hex: string): { r: number; g: number; b: number } => ({ r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4), 16) })
const WORDS = ['терка', 'пилон', 'судья', 'лампа']
const rowsOf = (answer: string, words = WORDS): number[] => {
  const end = words.indexOf(answer)
  return (end === -1 ? words : words.slice(0, end + 1)).map((w) => scoreGuess(w, answer))
}
const read = (answers: string[], words = WORDS, patch: Partial<ReadResult> = {}): ReadResult => ({
  language: 'ru', wordLength: 5, words: words.map((word) => ({ word, sure: true })), boards: answers.map((a) => rowsOf(a, words)), coloursSure: true, score: 0, ...patch,
})

describe('colours', () => {
  it('knows the colours of the usual games', () => {
    expect(['787c7e', '3a3a3c', 'cbd5e1', 'ffffff', '6aaa64', '11a39c', 'c9b458', 'f0b429', 'f5793a', '85c0f9'].map((c) => hueOf(rgb(c))))
      .toEqual(['grey', 'grey', 'grey', 'white', 'green', 'green', 'yellow', 'yellow', 'orange', 'blue'])
  })
  it('what a colour means depends on the others', () => {
    const digits = (...hues: Parameters<typeof meaningsOf>[0] extends Set<infer H> ? H[] : never): number[] => hues.map((h) => meaningsOf(new Set(hues))[0][h])
    expect(digits('grey', 'yellow', 'green')).toEqual([0, 1, 2])
    expect(digits('grey', 'blue', 'orange')).toEqual([0, 1, 2])
    expect(digits('grey', 'white', 'yellow')).toEqual([0, 1, 2])
    expect(meaningsOf(new Set(['grey', 'yellow']))).toHaveLength(2) // cannot be decided by the colours alone
  })
})

describe('combine', () => {
  it('joins the boards of several pictures and drops those that are on two of them', () => {
    const all = ['ветер', 'книга', 'город', 'рыбак', 'школа', 'песок']
    expect(combine([read(all.slice(0, 4)), read(all.slice(2))])?.boards).toEqual(read(all).boards)
    expect(combine([read(all.slice(0, 2)), read(all.slice(2))])?.boards).toEqual(read(all).boards)
  })
  it('takes the word that was read clearly, and the longer list', () => {
    const blurred = read(['ветер'], WORDS.slice(0, 2), { words: [{ word: 'терка', sure: true }, { word: 'питон', sure: false }] })
    expect(combine([blurred, read(['книга'])])?.words.map((w) => w.word)).toEqual(WORDS)
  })
  it('does not take boards for the same one because of a single equal row', () => {
    const all = ['ветер', 'книга', 'город', 'слива', 'школа', 'песок', 'рыбак', 'лодка']
    const one = (answers: string[]): ReadResult => read(answers, ['терка'])
    all[4] = all[3] // the first word has the same colours on boards 4 and 5
    expect(combine([one(all.slice(0, 4)), one(all.slice(4))])?.boards).toHaveLength(8)
    expect(combine([one(all.slice(0, 6)), one(all.slice(4))])?.boards).toHaveLength(8)
  })
  it('knows the same boards one word later', () => {
    const four = ['ветер', 'книга', 'город', 'пилон']
    for (const pair of [[WORDS.slice(0, 1), WORDS.slice(0, 2)], [WORDS, WORDS.slice(0, 3)]])
      expect(combine(pair.map((words) => read(four, words)))?.boards).toEqual(read(four, pair[0].length > pair[1].length ? pair[0] : pair[1]).boards)
  })
  it('refuses pictures of different games', () => {
    expect(combine([read(['ветер']), read(['книга'], ['терка', 'пилон', 'весна'])])).toBeNull()
    expect(combine([read(['ветер']), read(['книга'], WORDS, { language: 'en' })])).toBeNull()
    expect(combine([])).toBeNull()
  })
})

describe('the game in a picture', () => {
  it('fills in the rows after a solved one, which games do not show', () => {
    const { state, missing } = gameOf(read(['пилон', 'книга']))
    expect(state.guesses).toEqual(WORDS)
    expect(state.boards.map((b) => b.feedback)).toEqual(['пилон', 'книга'].map((a) => WORDS.map((w) => scoreGuess(w, a))))
    expect(missing).toEqual({})
    expect(state.maxGuesses).toBe(7)
  })
  it('names rows that are not in the picture', () => {
    const result = read(['ветер', 'книга'])
    result.boards[1].length = 2
    expect(gameOf(result).missing).toEqual({ 1: [2, 3] })
    expect(shortBoards(result)).toEqual([1])
    expect(shortBoards(read(['пилон', 'книга']))).toEqual([]) // a solved board has fewer rows
    expect(gameOf(result).state.boards[1].feedback).toHaveLength(4)
  })
  it('never has more words than allowed', () => {
    expect(gameOf(read(['ветер'], [...WORDS, ...WORDS])).state.maxGuesses).toBe(8)
    expect(gameOf(read(['ветер']), 9).state.maxGuesses).toBe(9)
  })
})

describe('is it the open game?', () => {
  const game = (answers: string[], words = WORDS): GameState => gameOf(read(answers, words)).state
  const answers = ['ветер', 'книга', 'город', 'рыбак']
  it('yes, if the words go on and the colours agree', () => {
    expect(continuesGame(game(answers, WORDS.slice(0, 3)), game(answers))).toBe(true)
    expect(continuesGame(newGame('ru', 5, 4), game(answers))).toBe(true)
  })
  it('yes, with one wrong tile in the open game', () => {
    const open = game(answers, WORDS.slice(0, 3))
    open.boards[0].feedback[0] = stringToPattern('GGXXX')
    expect(continuesGame(open, game(answers))).toBe(true)
  })
  it('no, if another game began with the same words', () => {
    expect(continuesGame(game(['школа', 'песок', 'огонь', 'трава'], WORDS.slice(0, 3)), game(answers))).toBe(false)
  })
  it('no, if the picture is older or of another kind', () => {
    expect(continuesGame(game(answers), game(answers, WORDS.slice(0, 3)))).toBe(false)
    expect(continuesGame(newGame('ru', 5, 2), game(answers))).toBe(false)
  })
})
