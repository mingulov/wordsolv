import { beforeEach, expect, it, vi } from 'vitest'
import { newSemanticState, type SemanticState } from '@wordsolv/semantic-core'
import { loadSemanticSession, mergePaste, saveSemanticSession } from './semanticSession'

const KEY = 'wordsolv.semantic.v1'

beforeEach(() => localStorage.clear())

function game(ranks: Record<string, number>, rejected: string[] = []): SemanticState {
  const observations = Object.entries(ranks).map(([word, rank]) => ({ word, feedback: { kind: 'rank' as const, rank } }))
  return { schemaVersion: 1, providerId: 'contextno-ru', observations, rejected }
}

it('returns a fresh empty state when storage is empty', () => {
  const state = loadSemanticSession()
  expect(state).toEqual({ schemaVersion: 1, providerId: 'contextno-ru', observations: [], rejected: [] })
})

it('round-trips a saved state', () => {
  const state: SemanticState = {
    schemaVersion: 1, providerId: 'contextno-ru',
    observations: [{ word: 'вода', feedback: { kind: 'rank', rank: 299 } }],
    rejected: ['смартфон'],
  }
  saveSemanticSession(state)
  expect(loadSemanticSession()).toEqual(state)
})

// This is one of the task's explicitly-required regression scenarios: a
// corrupt localStorage entry must reset to empty state, never throw and
// crash the screen.
it('resets to a fresh empty state instead of throwing on unparsable JSON', () => {
  localStorage.setItem(KEY, 'not json{{{')
  expect(() => loadSemanticSession()).not.toThrow()
  expect(loadSemanticSession()).toEqual({ schemaVersion: 1, providerId: 'contextno-ru', observations: [], rejected: [] })
})

it('sets damaged data aside', () => {
  localStorage.setItem(KEY, '{"schemaVersion":1}')
  expect(loadSemanticSession().observations).toEqual([])
  expect(localStorage.getItem('wordsolv:quarantine')).toBe('{"schemaVersion":1}')
})

it('sets a game of an unknown provider aside: nothing could be suggested for it', () => {
  localStorage.setItem(KEY, '{"schemaVersion":1,"providerId":"other","observations":[],"rejected":["слово"]}')
  expect(loadSemanticSession()).toEqual(newSemanticState('contextno-ru'))
  expect(localStorage.getItem('wordsolv:quarantine')).toContain('слово')
})

it('never overwrites data of a newer app version', () => {
  const future = JSON.stringify({ schemaVersion: 2, anything: 1 })
  localStorage.setItem(KEY, future)
  expect(loadSemanticSession().observations).toEqual([])
  expect(saveSemanticSession(game({ вода: 3 }))).toBe('newer')
  expect(localStorage.getItem(KEY)).toBe(future)
})

it('does not overwrite what another window saved in the meantime', () => {
  loadSemanticSession()
  expect(saveSemanticSession(game({ вода: 3 }))).toBe('ok')
  localStorage.setItem(KEY, JSON.stringify(game({ вода: 3, снег: 2 })))
  expect(saveSemanticSession(game({ вода: 3, лес: 9 }))).toEqual(game({ вода: 3, снег: 2 }))
  expect(saveSemanticSession(game({ вода: 3, снег: 2, лес: 9 }))).toBe('ok')
})

it('says when it cannot save', () => {
  loadSemanticSession()
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('quota exceeded')
  })
  expect(saveSemanticSession(game({}))).toBe('failed')
  spy.mockRestore()
})

it('merges a partial paste into the game', () => {
  const { state, added, replaced } = mergePaste(game({ вода: 300, снег: 200 }, ['смартфон']), game({ снег: 200, лес: 40, смартфон: 7 }, ['вода']))
  expect(state).toEqual(game({ снег: 200, лес: 40, смартфон: 7 }, ['вода']))
  expect({ added, replaced }).toEqual({ added: 1, replaced: false })
})

it('a paste that contradicts the game is another game', () => {
  const other = game({ вода: 5, снег: 9, лес: 40 })
  expect(mergePaste(game({ вода: 300, снег: 200 }), other)).toEqual({ state: other, added: 3, replaced: true })
  // one different number is a correction
  expect(mergePaste(game({ вода: 300, снег: 200 }), game({ вода: 30 })).state).toEqual(game({ снег: 200, вода: 30 }))
})
