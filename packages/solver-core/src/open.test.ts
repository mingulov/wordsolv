import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDictAsset } from './dictionary'
import { parseGameFile, serializeGameFile } from './gamefile'
import { scoreGuess } from './pattern'
import { simulateGames } from './simulate'
import { suggest } from './solver'
import { newGame, openPart, parseGameState, serializeGameState } from './types'

const ru5 = parseDictAsset(readFileSync(join(import.meta.dirname, '..', 'dict', 'assets', 'ru-5.txt'), 'utf8'))

describe('boards that open one after another', () => {
  const state = { ...newGame('ru', 5, 3), open: 2 }
  state.guesses.push('терка', 'пилон')
  for (const [b, answer] of ['пилон', 'судья'].entries()) state.boards[b].feedback.push(scoreGuess('терка', answer), scoreGuess('пилон', answer))
  state.boards[2].feedback.push(0, 0) // unknown

  it('advice uses only the open boards, and keeps a guess for every closed one', () => {
    const part = openPart(state)
    expect(part).toMatchObject({ boardCount: 2, maxGuesses: state.maxGuesses - 1 })
    expect(part.open).toBeUndefined()
    expect(suggest(part, ru5).boards).toHaveLength(2)
    expect(openPart(newGame('ru', 5, 3)).boardCount).toBe(3)
  })

  it('files show only the open boards', () => {
    const file = serializeGameFile(state)
    expect(file).toContain('open 2\n')
    expect(file).toMatch(/^терка \S{5} \S{5}$/m)
    expect(parseGameFile(file).state).toEqual(state)
    expect(() => parseGameFile(file.replace('open 2', 'open 4'))).toThrow('open')
    expect(parseGameState(serializeGameState(state))).toEqual(state)
    expect(() => parseGameState(JSON.stringify({ ...state, open: 4 }))).toThrow('open')
  })

  it('can be played', () => {
    const r = simulateGames(ru5, 4, 12, 5, suggest, { oneByOne: true })
    expect(r.wins).toBeGreaterThanOrEqual(11)
  })
})
