import { scoreGuess } from '@wordsolv/solver-core'
import { expect, it } from 'vitest'
import { importText } from './importText'
import { gameInLink, linkTo } from './link'
import { newSession } from './sessionStore'

it('a link contains the whole game', () => {
  const { state } = newSession({ language: 'ru', wordLength: 5, boardCount: 4, oneByOne: true })
  for (const word of ['терка', 'пилон', 'судья']) {
    state.guesses.push(word)
    state.boards.forEach((b, i) => b.feedback.push(i < 1 ? scoreGuess(word, 'норка') : 0))
  }
  const link = new URL(linkTo(state))
  expect(link.origin).toBe(location.origin)
  expect(link.hash).toMatch(/^#\/load\/[\w-]+$/) // nothing that a messenger could change
  const loaded = importText(gameInLink(link.hash)!)
  expect('session' in loaded && loaded.session.state).toEqual(state)
})

it('knows other addresses and damaged links', () => {
  expect(gameInLink('#/game/1')).toBeNull()
  expect(gameInLink('')).toBeNull()
  expect(gameInLink('#/load/%%%')).toBe('')
})
