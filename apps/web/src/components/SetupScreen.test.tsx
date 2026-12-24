import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { SettingsContext } from '../App'
import { I18nProvider } from '../i18n'
import { loadSessions, newSession, saveSession } from '../state/sessionStore'
import type { Session, Settings } from '../state/types'
import { SetupScreen } from './SetupScreen'

beforeEach(() => localStorage.clear())

function renderScreen(
  onOpen: (s: Session) => void = () => {},
  onOpenSemantic: () => void = () => {},
  onResume: (id: string) => void = () => {},
): void {
  const mockSettings: Settings = {
    uiLang: 'en',
    theme: 'auto',
    glyphs: false,
    modeOverride: 'auto',
  }

  render(
    <SettingsContext.Provider value={{ settings: mockSettings, update: () => {} }}>
      <I18nProvider lang="en">
        <SetupScreen onOpen={onOpen} onResume={onResume} onOpenSemantic={onOpenSemantic} />
      </I18nProvider>
    </SettingsContext.Provider>,
  )
}

it('starts a new game with the chosen config', () => {
  const onOpen = vi.fn()
  renderScreen(onOpen)
  fireEvent.change(screen.getByLabelText('Word language'), { target: { value: 'ru' } })
  fireEvent.change(screen.getByLabelText('Boards'), { target: { value: '4' } })
  fireEvent.click(screen.getByTestId('setup-new-game'))
  const session = onOpen.mock.calls[0][0] as Session
  expect(session.state).toMatchObject({ language: 'ru', wordLength: 5, boardCount: 4, maxGuesses: 9 })
})

it('lists saved sessions and resumes one', () => {
  const saved = newSession('en', 5, 1, undefined, 'auto')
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
  fireEvent.change(screen.getByLabelText('Max guesses'), { target: { value: limit } })
  fireEvent.click(screen.getByTestId('setup-new-game'))
  expect(onOpen).not.toHaveBeenCalled()
  expect(screen.getByRole('alert').textContent).toContain('50')
})

it('brings a deleted game back', () => {
  const saved = newSession('en', 5, 1, undefined, 'auto')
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
