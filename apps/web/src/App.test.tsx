import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from './App'
import { CrashPage } from './components/CrashPage'
import { loadSessions } from './state/sessionStore'
import { loadSettings } from './state/settingsStore'

// The screens' own workers have their own tests; here we only care where App routes to.
vi.mock('./worker/useSemanticSolver', () => ({
  useSemanticSolver: () => ({ result: null, busy: false, error: null }),
}))
vi.mock('./worker/useSolver', () => ({
  useSolver: () => ({ reply: null, replyState: null, busy: false, progress: null, error: null, requestSuggest: () => {} }),
}))

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/')
})
afterEach(() => vi.restoreAllMocks())

it('renders the app shell with setup screen', () => {
  render(<App />)
  expect(screen.getByTestId('setup-new-game')).toBeTruthy()
})

it('opens Contexto and returns', async () => {
  render(<App />)
  fireEvent.click(screen.getByTestId('setup-open-semantic'))
  expect(screen.queryByTestId('setup-new-game')).toBeNull()
  fireEvent.click(screen.getByTestId('semantic-back'))
  expect(await screen.findByTestId('setup-new-game')).toBeTruthy()
  expect(screen.queryByTestId('semantic-back')).toBeNull()
})

it('a reload returns to the open game, and Back to the list', async () => {
  render(<App />)
  fireEvent.click(screen.getByTestId('setup-new-game'))
  expect(screen.getByTestId('game-back')).toBeTruthy()
  cleanup()
  render(<App />)
  expect(screen.getByTestId('game-back')).toBeTruthy()
  history.back()
  expect(await screen.findByTestId('setup-new-game')).toBeTruthy()
})

it('opens the saved copy, not the one the list was made from', async () => {
  render(<App />)
  fireEvent.click(screen.getByTestId('setup-new-game'))
  const { id } = loadSessions()[0]
  fireEvent.click(screen.getByTestId('game-back'))
  const row = await screen.findByTestId(`session-${id}`)
  const raw = localStorage.getItem('wordsolv:sessions')!
  localStorage.setItem('wordsolv:sessions', raw.replace('"maxGuesses\\":9', '"maxGuesses\\":12'))
  fireEvent.click(row)
  expect(document.body.textContent).toContain('12')
})

it('keeps the settings that another window changed', () => {
  render(<App />)
  const elsewhere = { ...loadSettings(), refused: { 'ru-5': ['силон'] }, theme: 'dark' as const }
  localStorage.setItem('wordsolv:settings', JSON.stringify(elsewhere)) // before this window heard of it
  fireEvent.click(screen.getByTestId('setup-new-game'))
  expect(loadSettings().refused).toEqual({ 'ru-5': ['силон'] })
  expect(loadSettings().last).toBeTruthy()

  localStorage.setItem('wordsolv:settings', JSON.stringify({ ...loadSettings(), theme: 'light' }))
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'wordsolv:settings' })))
  expect(document.documentElement.dataset.theme).toBe('light')
})

it('shows the list when the game in the address does not exist', async () => {
  history.replaceState(null, '', '/#/game/gone')
  render(<App />)
  expect(screen.getByTestId('setup-new-game')).toBeTruthy()
  await waitFor(() => expect(location.hash).toBe(''))
})

it('a game can be played while storage is blocked', () => {
  for (const method of ['getItem', 'setItem', 'removeItem'] as const)
    vi.spyOn(Storage.prototype, method).mockImplementation(() => { throw new Error('blocked') })
  render(<App />)
  fireEvent.click(screen.getByTestId('setup-new-game'))
  expect(screen.getByTestId('storage-warning')).toBeTruthy()
})

it('a crash shows a way out instead of a blank page', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const Broken = (): never => { throw new Error('boom') }
  render(<CrashPage><Broken /></CrashPage>)
  expect(screen.getByTestId('crash-reload')).toBeTruthy()
  expect(screen.getByTestId('crash-download')).toBeTruthy()
  expect(screen.getByText(/boom/)).toBeTruthy()
})
