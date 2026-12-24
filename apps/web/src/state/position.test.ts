import { patternToString, scoreGuess, stringToPattern, type Suggestion } from '@wordsolv/solver-core'
import { expect, it } from 'vitest'
import type { Reply } from '../worker/protocol'
import { newSession } from './sessionStore'
import { certainColours, deadLetters, reasonFor, usefulSuggestions } from './position'

const word = (w: string, score: number, isCandidateFor: number[] = [], source: Suggestion['source'] = 'entropy'): Suggestion =>
  ({ word: w, score, source, isCandidateFor })

function reply(suggestions: Suggestion[], left: number[]): Reply {
  const boards = left.map((candidatesLeft) => ({ candidatesLeft, tier: 1 as const, solvedWord: null, candidates: [] }))
  return { result: { suggestions, boards } } as unknown as Reply
}

it('fills in only the colours on which all remaining words agree', () => {
  expect(certainColours('финиш', ['финиш'])).toBe(scoreGuess('финиш', 'финиш'))
  // «шериф» and «шашки»: both contain ш, neither has it last; they differ in ф and и
  expect(patternToString(certainColours('пышка', ['мишка', 'фишка']), 5)).toBe('XXGGG')
  expect(certainColours('финиш', [])).toBe(0)
})

it('a letter is dead only if no unsolved board has it', () => {
  const s = newSession({ language: 'ru', wordLength: 5, boardCount: 2 }).state
  s.guesses = ['терка']
  s.boards[0].feedback = [stringToPattern('XXXXX')]
  s.boards[1].feedback = [stringToPattern('XYXXX')]
  expect([...deadLetters(s)].sort()).toEqual(['а', 'к', 'р', 'т'])
  s.boards[1].feedback = [stringToPattern('GGGGG')]
  expect(deadLetters(s).has('е')).toBe(true)
})

it('drops words that tell nothing and words that were played', () => {
  const r = reply([word('финиш', 1, [0]), word('шериф', 0.5), word('абвгд', 0), word('терка', 2), word('штраф', 0, [0])], [3])
  expect(usefulSuggestions(r, ['терка']).map((s) => s.word)).toEqual(['финиш', 'шериф', 'штраф'])
})

it('gives a reason for a word', () => {
  const r = reply([], [1, 4, 9])
  expect(reasonFor(word('финиш', 1, [0, 1]), r)).toEqual({ kind: 'answer', boards: [0], sure: true })
  expect(reasonFor(word('мишка', 1, [1, 2]), r)).toEqual({ kind: 'answer', boards: [1, 2], sure: false })
  expect(reasonFor(word('шериф', 1), r)).toEqual({ kind: 'narrow' })
  expect(reasonFor(word('терка', 0, [2], 'opener'), r)).toEqual({ kind: 'opening' })
  expect(reasonFor(word('парок', 0, [2], 'own'), r)).toEqual({ kind: 'own' })
})
