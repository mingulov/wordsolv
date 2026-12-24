import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { SettingsContext } from '../App'
import { I18nProvider } from '../i18n'
import { loadSessions, newSession, saveSession } from '../state/sessionStore'
import { defaultSettings } from '../state/settingsStore'
import type { Session, Settings } from '../state/types'
import { SetupScreen } from './SetupScreen'

beforeEach(() => localStorage.clear())

function renderScreen(
  onOpen: (s: Session) => void = () => {},
  onOpenSemantic: () => void = () => {},
  onResume: (id: string) => void = () => {},
  last?: Settings['last'],
  update: (patch: Partial<Settings>) => void = () => {},
): void {
  const mockSettings: Settings = {
    ...defaultSettings(),
    uiLang: 'en',
  }

  render(
    <SettingsContext.Provider value={{ settings: { ...mockSettings, last }, update }}>
      <I18nProvider lang="en">
        <SetupScreen onOpen={onOpen} onResume={onResume} onOpenSemantic={onOpenSemantic} />
      </I18nProvider>
    </SettingsContext.Provider>,
  )
}

it('starts a usual game with one tap', () => {
  const onOpen = vi.fn()
  renderScreen(onOpen)
  fireEvent.click(screen.getByTestId('start-en-5x4'))
  expect((onOpen.mock.calls[0][0] as Session).state).toMatchObject({ language: 'en', wordLength: 5, boardCount: 4, maxGuesses: 9 })
})

it('starts another kind of game and remembers it', () => {
  const onOpen = vi.fn()
  const update = vi.fn()
  renderScreen(onOpen, undefined, undefined, undefined, update)
  fireEvent.click(screen.getByTestId('language-ru'))
  fireEvent.click(screen.getByTestId('length-6'))
  fireEvent.change(screen.getByTestId('boards'), { target: { value: '8' } })
  fireEvent.change(screen.getByTestId('limit'), { target: { value: '15' } })
  fireEvent.click(screen.getByTestId('setup-new-game'))
  const kind = { language: 'ru', wordLength: 6, boardCount: 8, maxGuesses: 15 }
  expect((onOpen.mock.calls[0][0] as Session).state).toMatchObject(kind)
  expect(update).toHaveBeenCalledWith({ last: kind })
})

it('offers the last kind of game first, and to continue an unfinished one', () => {
  const saved = newSession({ language: 'en', wordLength: 5, boardCount: 1 })
  saveSession(saved)
  const onResume = vi.fn()
  renderScreen(undefined, undefined, onResume, { language: 'ru', wordLength: 6, boardCount: 8 })
  expect(screen.getAllByTestId(/^start-/).map((e) => e.dataset.testid)).toEqual(['start-ru-6x8', 'start-en-5x4', 'start-en-5x1'])
  fireEvent.click(screen.getByTestId('continue'))
  expect(onResume).toHaveBeenCalledWith(saved.id)
})

it('lists saved sessions and resumes one', () => {
  const saved = newSession({ language: 'en', wordLength: 5, boardCount: 1 })
  saveSession(saved)
  const onResume = vi.fn()
  renderScreen(undefined, undefined, onResume)
  fireEvent.click(screen.getByTestId(`session-${saved.id}`))
  expect(onResume).toHaveBeenCalledWith(saved.id)
})

it('offers a control to switch to the semantic family, unrelated to starting a Wordle game', () => {
  const onOpen = vi.fn()
  const onOpenSemantic = vi.fn()
  renderScreen(onOpen, onOpenSemantic)
  fireEvent.click(screen.getByTestId('setup-open-semantic'))
  expect(onOpenSemantic).toHaveBeenCalledOnce()
  expect(onOpen).not.toHaveBeenCalled()
})

it.each(['0', '51', '2.5', '-3', '9999'])('refuses a limit of %s guesses', (limit) => {
  const onOpen = vi.fn()
  renderScreen(onOpen)
  fireEvent.change(screen.getByTestId('limit'), { target: { value: limit } })
  fireEvent.click(screen.getByTestId('setup-new-game'))
  expect(onOpen).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toContain('50')
})

it('brings a deleted game back', () => {
  const saved = newSession({ language: 'en', wordLength: 5, boardCount: 1 })
  saveSession(saved)
  renderScreen()
  fireEvent.click(screen.getByTestId(`delete-${saved.id}`))
  expect(loadSessions()).toEqual([])
  expect(screen.queryByTestId(`session-${saved.id}`)).toBeNull()
  fireEvent.click(screen.getByTestId('notice-action'))
  expect(loadSessions().map((s) => s.id)).toEqual([saved.id])
  expect(screen.getByTestId(`session-${saved.id}`)).toBeTruthy()
})

it('explains games it cannot show', () => {
  const entry = (state: string): object => ({ id: state, name: 'x', state, mode: 'auto', updatedAt: 1 })
  localStorage.setItem('wordsolv:sessions', JSON.stringify({ storageVersion: 1, sessions: [entry('{"schemaVersion":2}'), entry('{}')] }))
  renderScreen()
  expect(screen.getByTestId('store-newer')).toBeTruthy()
  expect(screen.getByTestId('store-damaged').textContent).toContain('1')
})

it('offers hard mode, boards that open one after another, and practice', async () => {
  const onOpen = vi.fn()
  const update = vi.fn()
  vi.stubGlobal('fetch', async () => new Response('#wordsolv-dict v1 en 5 3\ncrane\nslate\nmoist\n'))
  renderScreen(onOpen, undefined, undefined, undefined, update)
  expect(screen.queryByTestId('hard')).toBeNull() // four boards
  fireEvent.click(screen.getByTestId('one-by-one'))
  expect(screen.getByTestId('limit').getAttribute('placeholder')).toBe('10')
  fireEvent.click(screen.getByTestId('setup-new-game'))
  expect(onOpen.mock.calls[0][0].state).toMatchObject({ boardCount: 4, open: 1, maxGuesses: 10 })
  expect(update).toHaveBeenLastCalledWith({ last: { language: 'en', wordLength: 5, boardCount: 4, oneByOne: true } })

  fireEvent.change(screen.getByTestId('boards'), { target: { value: '1' } })
  fireEvent.click(screen.getByTestId('hard'))
  fireEvent.click(screen.getByTestId('practice'))
  fireEvent.click(screen.getByTestId('setup-new-game'))
  await vi.waitFor(() => expect(onOpen).toHaveBeenCalledTimes(2))
  const { state, answers } = onOpen.mock.calls[1][0] as Session
  expect(state).toMatchObject({ boardCount: 1, hard: true })
  expect(state.open).toBeUndefined()
  expect(['crane', 'slate', 'moist']).toContain(answers![0])
  expect(update).toHaveBeenLastCalledWith({ last: { language: 'en', wordLength: 5, boardCount: 1, hard: true, practice: true } })
  vi.unstubAllGlobals()
})

it('says so when a practice game cannot get its words', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
  const onOpen = vi.fn()
  renderScreen(onOpen, undefined, undefined, { language: 'en', wordLength: 5, boardCount: 1, practice: true })
  fireEvent.click(screen.getByTestId('start-en-5x1-practice'))
  await vi.waitFor(() => expect(document.body.textContent).toContain('dictionary could not be loaded'))
  expect(onOpen).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
})
