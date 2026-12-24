import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SettingsContext } from '../App'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n'
import { loadSession, newSession, saveSession } from '../state/sessionStore'
import type { Session, Settings } from '../state/types'
import type { WorkerReply } from '../worker/protocol'
import { GameScreen } from './GameScreen'

// A stand-in for the real solver Worker, same shape as
// `worker/useSolver.test.tsx`'s FakeWorker: GameScreen spawns its worker via
// the real `useSolver` hook (`new Worker(...)`), so stubbing the global
// `Worker` constructor drives the real GameScreen render/effect code —
// including the banner condition under test — without a real Web Worker.
class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage: ((e: MessageEvent<WorkerReply>) => void) | null = null
  onerror: ((e: unknown) => void) | null = null
  posted: unknown[] = []
  constructor() {
    FakeWorker.instances.push(this)
  }
  postMessage(m: unknown): void {
    this.posted.push(m)
  }
  terminate(): void {}
  emit(reply: WorkerReply): void {
    this.onmessage?.({ data: reply } as MessageEvent<WorkerReply>)
  }
}

beforeEach(() => {
  localStorage.clear()
  FakeWorker.instances = []
  vi.stubGlobal('Worker', FakeWorker)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

function renderGame(session: Session, modeOverride: Settings['modeOverride'] = 'auto'): { unmount: () => void } {
  const settings: Settings = { uiLang: 'en', theme: 'auto', glyphs: false, modeOverride }
  return render(
    <SettingsContext.Provider value={{ settings, update: () => {} }}>
      <I18nProvider lang="en">
        <GameScreen session={session} onExit={() => {}} onImported={() => {}} />
      </I18nProvider>
    </SettingsContext.Provider>,
  )
}

/** Waits for GameScreen's debounced initial `requestSuggest` to spawn the worker, then replies. */
async function deliverLiteReply(): Promise<void> {
  await waitFor(() => expect(FakeWorker.instances).toHaveLength(1))
  const worker = FakeWorker.instances[0]
  const posted = worker.posted[worker.posted.length - 1] as { id: number }
  act(() => {
    worker.emit({
      id: posted.id,
      type: 'result',
      result: { suggestions: [], boards: [] },
      effectiveMode: 'lite',
      contradictions: [],
      unknownGuesses: [],
      ratings: [],
      repairs: [],
    })
  })
}

it('does not show the deep-fallback banner for an Auto session that resolves to lite', async () => {
  const session = newSession('en', 5, 1, undefined, 'auto')
  renderGame(session, 'auto')

  await deliverLiteReply()

  await waitFor(() => expect(screen.queryByText(en['game.liteFallback'])).toBeNull())
})

it('shows the deep-fallback banner when the user explicitly chose Deep and got lite back', async () => {
  const session = newSession('en', 5, 1, undefined, 'deep')
  renderGame(session, 'auto') // modeOverride 'auto' defers to the session's own mode ('deep')

  await deliverLiteReply()

  await waitFor(() => expect(screen.getByText(en['game.liteFallback'])).toBeTruthy())
})

/** A one-board game with these words, all of them gray. */
function gameWith(words: string[], maxGuesses = 6): Session {
  const session = newSession('en', 5, 1, maxGuesses, 'auto')
  session.state.guesses = words
  session.state.boards[0].feedback = words.map(() => 0)
  return session
}

function enter(word: string): void {
  fireEvent.change(screen.getByTestId('guess-input'), { target: { value: word } })
  fireEvent.click(screen.getByTestId('guess-commit'))
}

const posted = (): { id: number; state: Session['state'] }[] =>
  FakeWorker.instances.flatMap((w) => w.posted) as { id: number; state: Session['state'] }[]

it('undo does not use the answer that belongs to the longer game', async () => {
  renderGame(gameWith(['crane', 'moist']))
  await waitFor(() => expect(posted()).toHaveLength(1))
  act(() => {
    FakeWorker.instances[0].emit({
      id: posted()[0].id,
      type: 'result',
      result: { suggestions: [], boards: [{ candidatesLeft: 0, tier: 1, solvedWord: null, candidates: [] }] },
      effectiveMode: 'lite',
      contradictions: [{ board: 0, guessIndex: 1 }],
      unknownGuesses: [],
      ratings: [],
      repairs: [{ board: 0, guessIndex: 1, pos: 0, from: 0, to: 1, candidatesAfter: 3 }] as never,
    })
  })
  expect(screen.getByTestId('repair-hint-0').textContent).toContain('moist')
  fireEvent.click(screen.getByTestId('game-undo'))
  expect(screen.queryByTestId('repair-hint-0')).toBeNull()
  expect(screen.getByTestId('tile-0-0-0')).toBeTruthy()
  fireEvent.click(screen.getByTestId('game-redo'))
  expect(screen.getByTestId('tile-0-1-0')).toBeTruthy()
})

it('asks for advice only after the colours of a new word are confirmed', async () => {
  renderGame(gameWith([]))
  await waitFor(() => expect(posted()).toHaveLength(1))
  enter('crane')
  expect(screen.queryByTestId('guess-input')).toBeNull()
  await new Promise((r) => setTimeout(r, 500)) // longer than the delay before a request
  expect(posted()).toHaveLength(1)
  fireEvent.click(screen.getByTestId('colouring-done'))
  await waitFor(() => expect(posted()).toHaveLength(2))
  expect(posted()[1].state.guesses).toEqual(['crane'])
  expect(screen.getByTestId('guess-input')).toBeTruthy()
})

it('keeps a tap even if the app is closed right after it', () => {
  const session = gameWith(['crane'])
  const { unmount } = renderGame(session)
  fireEvent.click(screen.getByTestId('tile-0-0-0'))
  unmount()
  expect(loadSession(session.id)?.state.boards[0].feedback).toEqual([1])
})

it('is not out of guesses before the last word is coloured, and then offers one more', () => {
  renderGame(gameWith(['crane'], 2))
  enter('moist')
  expect(screen.queryByTestId('game-banner')).toBeNull()
  fireEvent.click(screen.getByTestId('colouring-done'))
  expect(screen.getByTestId('game-banner').textContent).toContain(en['game.gameOver'])
  fireEvent.click(screen.getByTestId('add-guess'))
  expect(screen.getByTestId('guess-input')).toBeTruthy()
})

it('shows what another window saved instead of overwriting it', () => {
  const session = gameWith(['crane'])
  saveSession(session)
  renderGame(session)
  const theirs = gameWith(['crane', 'moist'])
  saveSession({ ...theirs, id: session.id, updatedAt: session.updatedAt + 1000 })
  fireEvent.click(screen.getByTestId('tile-0-0-0'))
  expect(loadSession(session.id)?.state.guesses).toEqual(['crane', 'moist'])
  expect(screen.getByTestId('tile-0-1-0')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain(en['game.otherWindow'])
})

it('follows changes that another window makes', () => {
  const session = gameWith(['crane'])
  saveSession(session)
  renderGame(session)
  saveSession({ ...gameWith(['crane', 'moist']), id: session.id, updatedAt: session.updatedAt + 1000 })
  act(() => void window.dispatchEvent(new StorageEvent('storage')))
  expect(screen.getByTestId('tile-0-1-0')).toBeTruthy()
})
