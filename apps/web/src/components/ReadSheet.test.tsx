import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { scoreGuess } from '@wordsolv/solver-core'
import type { ReadResult } from '@wordsolv/screen-reader'
import { beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n'
import { en } from '../i18n/en'
import { newSession } from '../state/sessionStore'
import type { Session } from '../state/types'
import type { ReadReply } from '../worker/reader.worker'
import { ReadSheet } from './ReadSheet'

const replies: ReadReply[] = []
vi.mock('../state/pictures', () => ({ readPicture: vi.fn(async () => replies.shift()) }))
beforeEach(() => { replies.length = 0 })

const WORDS = ['crane', 'moist', 'plumb']
const read = (answers: string[], words = WORDS, patch: Partial<ReadResult> = {}): ReadReply => ({
  result: {
    language: 'en', wordLength: 5, score: 0, coloursSure: true, words: words.map((word) => ({ word, sure: true })),
    boards: answers.map((a) => words.slice(0, words.includes(a) ? words.indexOf(a) + 1 : undefined).map((w) => scoreGuess(w, a))), ...patch,
  },
})
function saved(answers: string[], words: string[], extra: Partial<Session> = {}): Session {
  const s = newSession({ language: 'en', wordLength: 5, boardCount: answers.length })
  s.state.guesses = [...words]
  s.state.boards = answers.map((a) => ({ feedback: words.map((w) => scoreGuess(w, a)) }))
  return { ...s, ...extra }
}
const picture = new Blob(['x'], { type: 'image/png' })

async function show(games: Session[] = [], pictures = [picture]): Promise<{ onNew: ReturnType<typeof vi.fn>; onUpdate: ReturnType<typeof vi.fn> }> {
  const onNew = vi.fn(), onUpdate = vi.fn()
  render(
    <I18nProvider lang="en">
      <ReadSheet pictures={pictures} games={games} onNew={onNew} onUpdate={onUpdate} onClose={() => {}} />
    </I18nProvider>,
  )
  await waitFor(() => expect(screen.queryByText(en['read.reading'])).toBeNull())
  return { onNew, onUpdate }
}

it('opens a new game with what was read, corrected by the user', async () => {
  replies.push(read(['gawky', 'moist'], ['crane', 'moisl', 'plumb'], { words: [{ word: 'crane', sure: true }, { word: 'moisl', sure: false }, { word: 'plumb', sure: true }] }))
  const { onNew } = await show()
  expect(screen.getByTestId('read-word-1').className).toContain('suspect')
  fireEvent.change(screen.getByTestId('read-word-1'), { target: { value: 'Moist' } })
  expect(screen.getByTestId('read-word-1').className).not.toContain('suspect')
  fireEvent.click(screen.getByTestId('read-0-0-0')) // gray → yellow
  fireEvent.click(screen.getByTestId('read-new'))
  const { state } = onNew.mock.calls[0][0] as Session
  expect(state.guesses).toEqual(WORDS)
  expect(state.boards[0].feedback[0]).toBe(scoreGuess('crane', 'gawky') + 1)
})

it('cannot be used while a word is incomplete', async () => {
  replies.push(read(['gawky']))
  await show()
  fireEvent.change(screen.getByTestId('read-word-0'), { target: { value: 'cran' } })
  expect(screen.queryByTestId('read-new')).toBeNull()
  expect(screen.getByRole('alert')).toBeTruthy()
})

it('updates the game that the picture continues, also if its last word has no colours yet', async () => {
  const other = saved(['blown', 'fetch'], WORDS.slice(0, 2))
  const open = saved(['gawky', 'plumb'], WORDS.slice(0, 2), { uncoloured: 1 })
  open.state.maxGuesses = 12
  open.state.boards.forEach((b) => (b.feedback[1] = 0))
  replies.push(read(['gawky', 'plumb']))
  const { onUpdate } = await show([other, open])
  fireEvent.click(screen.getByTestId('read-update'))
  const updated = onUpdate.mock.calls[0][0] as Session
  expect(updated).toMatchObject({ id: open.id, state: { guesses: WORDS, maxGuesses: 12 } })
  expect(updated.uncoloured).toBeUndefined()
})

it('does not offer an update for another game that began with the same words', async () => {
  replies.push(read(['gawky', 'plumb']))
  await show([saved(['blown', 'fetch'], WORDS.slice(0, 2))])
  expect(screen.getByTestId('read-new')).toBeTruthy()
  expect(screen.queryByTestId('read-update')).toBeNull()
})

it('joins several pictures, and leaves out one of another game', async () => {
  replies.push(read(['gawky', 'fetch']), read(['fetch', 'blown']), read(['blown'], ['slate', 'crony']))
  const { onNew } = await show([], [picture, picture, picture])
  expect(screen.getByTestId('read-problem').textContent).toBe(en['read.different'])
  fireEvent.click(screen.getByTestId('read-new'))
  expect((onNew.mock.calls[0][0] as Session).state.boardCount).toBe(3)
})

it('swaps yellow and green if the colours mean something else', async () => {
  replies.push(read(['crank'], ['crane'], { coloursSure: false }))
  await show()
  expect(screen.getByTestId('read-colours')).toBeTruthy()
  const colours = (): string => [0, 1, 2, 3, 4].map((p) => screen.getByTestId(`read-0-0-${p}`).dataset.colour).join('')
  expect(colours()).toBe('22220')
  fireEvent.click(screen.getByTestId('read-swap'))
  expect(colours()).toBe('11110')
})

it('marks rows that a picture did not show', async () => {
  const reply = read(['gawky', 'fetch']) as { result: ReadResult }
  reply.result.boards[1].length = 1
  replies.push(reply)
  const { onNew } = await show()
  fireEvent.click(screen.getByTestId('read-new'))
  expect((onNew.mock.calls[0][0] as Session).recheck).toEqual({ 1: [1, 2] })
})

it('says loudly that boards have too few rows, and can drop a word that was only typed', async () => {
  const reply = read(['gawky', 'fetch']) as { result: ReadResult }
  reply.result.boards[1].length = 2
  replies.push(reply)
  const { onNew } = await show()
  expect(screen.getByTestId('read-missing').textContent).toContain('2')
  fireEvent.click(screen.getByTestId('read-drop'))
  expect(screen.queryByTestId('read-missing')).toBeNull()
  fireEvent.click(screen.getByTestId('read-new'))
  const { state, recheck } = onNew.mock.calls[0][0] as Session
  expect(state.guesses).toEqual(WORDS.slice(0, 2))
  expect(recheck).toBeUndefined()
})

it('does not suspect anything in a normal picture', async () => {
  replies.push(read(['bumpy', 'moist']))
  await show()
  expect(screen.queryByTestId('read-missing')).toBeNull()
  expect(screen.queryByTestId('read-drop')).toBeNull()
})

it('an update keeps hard mode, and never touches a practice game or boards that open one after another', async () => {
  const hard = saved(['gawky'], WORDS.slice(0, 2))
  hard.state.hard = true
  const practice = saved(['gawky'], WORDS.slice(0, 1), { answers: ['gawky'] })
  replies.push(read(['gawky']))
  const { onUpdate } = await show([practice, hard])
  fireEvent.click(screen.getByTestId('read-update'))
  expect(onUpdate.mock.calls[0][0]).toMatchObject({ id: hard.id, state: { hard: true, guesses: WORDS } })
  cleanup()
  const stepwise = saved(['gawky', 'plumb'], WORDS.slice(0, 1))
  stepwise.state.open = 1
  replies.push(read(['gawky', 'plumb']))
  await show([stepwise])
  expect(screen.queryByTestId('read-update')).toBeNull()
})

it('says why a picture cannot be used, and offers another try', async () => {
  replies.push({ result: null })
  await show()
  expect(screen.getByTestId('read-problem').textContent).toBe(en['read.nothing'])
  replies.push({ error: 'network' })
  await act(async () => { fireEvent.change(screen.getByTestId('read-again'), { target: { files: [picture] } }) })
  expect(screen.getByTestId('read-problem').textContent).toBe(en['error.network'])
})
