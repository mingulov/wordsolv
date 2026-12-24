import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { BoardSummary, TileRepair } from '@wordsolv/solver-core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SettingsContext } from '../App'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n'
import { loadSession, newSession, saveSession } from '../state/sessionStore'
import { defaultSettings } from '../state/settingsStore'
import type { Session, Settings } from '../state/types'
import type { Reply, WorkerReply } from '../worker/protocol'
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

function renderGame(session: Session, update: (patch: Partial<Settings>) => void = () => {}, onOpen: (s: Session) => void = () => {}, own: Partial<Settings> = {}): { unmount: () => void } {
  const settings: Settings = { ...defaultSettings(), uiLang: 'en', openings: { 'en-5': ['crane', 'moist'] }, refused: { 'en-5': ['aalii'] }, ...own }
  return render(
    <SettingsContext.Provider value={{ settings, update }}>
      <I18nProvider lang="en">
        <GameScreen session={session} onExit={() => {}} onOpen={onOpen} />
      </I18nProvider>
    </SettingsContext.Provider>,
  )
}

/** A one-board game with these words, all of them gray. */
function gameWith(words: string[], maxGuesses = 6): Session {
  const session = newSession({ language: 'en', wordLength: 5, boardCount: 1, maxGuesses })
  session.state.guesses = words
  session.state.boards[0].feedback = words.map(() => 0)
  return session
}

function type(word: string): void {
  for (const ch of word) fireEvent.click(screen.getByTestId(`kb-${ch}`))
}

function enter(word: string): void {
  type(word)
  fireEvent.click(screen.getByTestId('guess-commit'))
}

const summary = (candidates: string[]): BoardSummary => ({ candidatesLeft: candidates.length, tier: 1, solvedWord: null, candidates })

/** Answer the newest request. */
async function answer(reply: Partial<Reply>): Promise<void> {
  const before = posted().length
  await waitFor(() => expect(posted().length).toBeGreaterThan(before === 0 ? 0 : before - 1))
  const { id } = posted().at(-1)!
  const { ratings = [], repairs = [], ...advice } = reply
  act(() => {
    FakeWorker.instances[0].emit({
      id, type: 'result', result: { suggestions: [], boards: [summary(['crane', 'moist'])] }, contradictions: [], unknownGuesses: [], ...advice,
    })
    FakeWorker.instances[0].emit({ id, type: 'details', ratings: ratings ?? [], repairs })
  })
}

const posted = (): { id: number; state: Session['state'] }[] =>
  FakeWorker.instances.flatMap((w) => w.posted) as { id: number; state: Session['state'] }[]

const repair = { board: 0, guessIndex: 1, pos: 0, from: 0, to: 1, candidatesAfter: 3 } as TileRepair

it('undo does not use the answer that belongs to the longer game', async () => {
  renderGame(gameWith(['crane', 'moist']))
  await answer({ result: { suggestions: [], boards: [summary([])] }, contradictions: [{ board: 0, guessIndex: 1 }], repairs: [repair] })
  expect(screen.getByTestId('row-0-1').className).toContain('conflict')
  fireEvent.click(screen.getByTestId('game-undo'))
  expect(screen.queryByTestId('row-0-1')).toBeNull()
  expect(screen.getByTestId('row-0-0')).toBeTruthy()
  fireEvent.click(screen.getByTestId('game-redo'))
  expect(screen.getByTestId('row-0-1')).toBeTruthy()
})

it('explains a contradiction and corrects it with one tap', async () => {
  const session = gameWith(['crane', 'moist'])
  renderGame(session)
  await answer({ result: { suggestions: [], boards: [summary([])] }, contradictions: [{ board: 0, guessIndex: 1 }], repairs: [repair] })
  expect(screen.getByTestId('no-match')).toBeTruthy()
  fireEvent.click(screen.getByTestId('board-0'))
  expect(screen.getByTestId('board-conflict').textContent).toContain(en['board.missing'])
  fireEvent.click(screen.getByTestId('repair'))
  expect(loadSession(session.id)?.state.boards[0].feedback).toEqual([0, 1])
})

it('one tap enters an advised word; Cancel takes it back into the entry field', async () => {
  renderGame(gameWith([]))
  await answer({ result: { suggestions: [{ word: 'moist', score: 1, source: 'entropy', isCandidateFor: [0] }], boards: [summary(['moist'])] } })
  fireEvent.click(screen.getByTestId('suggestion-0'))
  // the only word that fits: its colours are filled in, but the user has to confirm them
  expect(screen.getByTestId('tile-0-0-0').dataset.colour).toBe('2')
  expect(screen.queryByTestId('game-banner')).toBeNull()
  fireEvent.click(screen.getByTestId('colouring-cancel'))
  expect(screen.getByTestId('entry').textContent).toBe('moist')
  expect(screen.queryByTestId('row-0-0')).toBeNull()
})

it('advice for an older position cannot be used', async () => {
  renderGame(gameWith(['crane']))
  await answer({ result: { suggestions: [{ word: 'moist', score: 1, source: 'entropy', isCandidateFor: [0] }], boards: [summary(['moist', 'joist'])] } })
  expect((screen.getByTestId('suggestion-0') as HTMLButtonElement).disabled).toBe(false)
  fireEvent.click(screen.getByTestId('row-0-0'))
  fireEvent.click(screen.getByTestId('tile-0-0-0'))
  fireEvent.click(screen.getByTestId('colouring-done'))
  expect((screen.getByTestId('suggestion-0') as HTMLButtonElement).disabled).toBe(true)
})

it('enters my first words at once and asks for the colours one after another', () => {
  renderGame(gameWith([]))
  fireEvent.click(screen.getByTestId('my-openings'))
  expect(screen.getByTestId('tile-0-0-0').textContent).toBe('c')
  fireEvent.click(screen.getByTestId('colouring-done'))
  expect(screen.getByTestId('tile-0-1-0').textContent).toBe('m')
  fireEvent.click(screen.getByTestId('colouring-done'))
  expect(screen.queryByTestId('paint')).toBeNull()
  expect(screen.queryByTestId('my-openings')).toBeNull()
})

it('advises my own first word, and does not show it twice if it is the only one', async () => {
  const mine = { result: { suggestions: [{ word: 'slate', score: 0, source: 'own' as const, isCandidateFor: [0] }], boards: [summary(['slate', 'moist'])] } }
  const { unmount } = renderGame(gameWith([]), undefined, undefined, { openings: { 'en-5': ['slate', 'crony'] } })
  await answer(mine)
  expect(posted().at(-1)).toMatchObject({ firstWord: 'slate' })
  expect(screen.getByTestId('suggestion-0').textContent).toBe(`slate${en['advice.own']}`)
  expect(screen.getByTestId('my-openings').textContent).toContain('slate, crony')
  unmount()
  FakeWorker.instances = []
  renderGame(gameWith([]), undefined, undefined, { openings: { 'en-5': ['slate'] } })
  await answer(mine)
  expect(screen.queryByTestId('my-openings')).toBeNull()
})

it('changes my first words, and refuses words of another length', () => {
  const update = vi.fn()
  renderGame(gameWith([]), update)
  fireEvent.click(screen.getByTestId('game-menu'))
  fireEvent.click(screen.getByTestId('menu-openings'))
  const field = screen.getByTestId('openings-text') as HTMLInputElement
  expect(field.value).toBe('crane moist')
  fireEvent.change(field, { target: { value: 'slate four' } })
  fireEvent.click(screen.getByTestId('openings-save'))
  expect(screen.getByRole('alert')).toBeTruthy()
  expect(update).not.toHaveBeenCalled()
  fireEvent.change(field, { target: { value: ' Slate, crony ' } })
  fireEvent.click(screen.getByTestId('openings-save'))
  expect(update).toHaveBeenCalledWith({ openings: { 'en-5': ['slate', 'crony'] }, refused: { 'en-5': ['aalii'] }, learned: { 'en-5': [] } })
})

it('a word that is in the list already needs a second Enter', () => {
  renderGame(gameWith(['crane']))
  enter('crane')
  expect(screen.queryByTestId('paint')).toBeNull()
  expect(screen.getByText(en['entry.again'].replace('{word}', 'crane'))).toBeTruthy()
  fireEvent.click(screen.getByTestId('guess-commit'))
  expect(screen.getByTestId('paint')).toBeTruthy()
})

it('takes letters from a real keyboard in any layout', () => {
  renderGame(gameWith([]))
  fireEvent.keyDown(document.body, { key: 'с', code: 'KeyC' }) // a Cyrillic layout
  fireEvent.keyDown(document.body, { key: 'r', code: 'KeyR' })
  fireEvent.keyDown(document.body, { key: 'x', code: 'KeyX' })
  fireEvent.keyDown(document.body, { key: 'Backspace' })
  expect(screen.getByTestId('entry').textContent).toBe('cr')
})

it('shows errors in plain words and tries again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  renderGame(gameWith([]))
  await waitFor(() => expect(posted()).toHaveLength(1))
  act(() => FakeWorker.instances[0].emit({ id: posted()[0].id, type: 'error', message: 'network' }))
  expect(screen.getByRole('alert').textContent).toBe(en['error.network'])
  fireEvent.click(screen.getByTestId('game-retry'))
  expect(posted()).toHaveLength(2)
})

it('asks for advice only after the colours of a new word are confirmed', async () => {
  renderGame(gameWith([]))
  await waitFor(() => expect(posted()).toHaveLength(1))
  enter('crane')
  expect(screen.queryByTestId('entry')).toBeNull()
  await new Promise((r) => setTimeout(r, 500)) // longer than the delay before a request
  expect(posted()).toHaveLength(1)
  fireEvent.click(screen.getByTestId('colouring-done'))
  await waitFor(() => expect(posted()).toHaveLength(2))
  expect(posted()[1].state.guesses).toEqual(['crane'])
  expect(screen.getByTestId('entry')).toBeTruthy()
})

it('keeps a tap even if the app is closed right after it', () => {
  const session = gameWith(['crane'])
  const { unmount } = renderGame(session)
  fireEvent.click(screen.getByTestId('row-0-0'))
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
  expect(screen.getByTestId('entry')).toBeTruthy()
})

it('shows what another window saved instead of overwriting it', () => {
  const session = gameWith(['crane'])
  saveSession(session)
  renderGame(session)
  const theirs = gameWith(['crane', 'moist'])
  saveSession({ ...theirs, id: session.id, updatedAt: session.updatedAt + 1000 })
  fireEvent.click(screen.getByTestId('row-0-0'))
  fireEvent.click(screen.getByTestId('tile-0-0-0'))
  expect(loadSession(session.id)?.state.guesses).toEqual(['crane', 'moist'])
  expect(screen.getByTestId('row-0-1')).toBeTruthy()
  expect(screen.getByText(en['game.otherWindow'])).toBeTruthy()
})

it('follows changes that another window makes', () => {
  const session = gameWith(['crane'])
  saveSession(session)
  renderGame(session)
  saveSession({ ...gameWith(['crane', 'moist']), id: session.id, updatedAt: session.updatedAt + 1000 })
  act(() => void window.dispatchEvent(new StorageEvent('storage')))
  expect(screen.getByTestId('row-0-1')).toBeTruthy()
})

it('a practice game marks the colours itself and shows advice only on request', async () => {
  const session: Session = { ...newSession({ language: 'en', wordLength: 5, boardCount: 1, maxGuesses: 2 }), answers: ['crane'] }
  renderGame(session)
  expect(screen.queryByTestId('picture')).toBeNull()
  enter('trace')
  expect(screen.queryByTestId('paint')).toBeNull()
  expect(screen.getByTestId('row-0-0').textContent).toBe('trace')
  expect(Array.from(screen.getByTestId('row-0-0').children, (c) => c.className)).toEqual(['tile t0', 'tile t2', 'tile t2', 'tile t1', 'tile t2'])
  await answer({ result: { suggestions: [{ word: 'crane', score: 1, source: 'entropy', isCandidateFor: [0] }], boards: [summary(['crane'])] } })
  expect(document.body.textContent).not.toContain('crane')
  fireEvent.click(screen.getByTestId('hint'))
  expect(screen.getByTestId('suggestion-0').textContent).toContain('crane')
  enter('grace')
  expect(screen.getByTestId('game-banner').textContent).toContain('Not found: crane')
  expect(screen.queryByTestId('add-guess')).toBeNull()
})

it('advice is asked only for boards that are open', async () => {
  renderGame(newSession({ language: 'en', wordLength: 5, boardCount: 3, oneByOne: true }))
  await vi.waitFor(() => expect(posted().at(-1)?.state).toMatchObject({ boardCount: 1, maxGuesses: 7 }))
  expect(screen.getByTestId('board-1').textContent).toContain('closed')
  fireEvent.click(screen.getByTestId('board-1'))
  expect(document.body.textContent).toContain('This board opens when')
})

it('after Cancel, a word that the game refuses can be remembered', () => {
  const update = vi.fn()
  renderGame(gameWith([]), update)
  enter('squiz')
  fireEvent.click(screen.getByTestId('colouring-cancel'))
  expect(update).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTestId('notice-action'))
  expect(screen.getByTestId('entry').textContent).toBe('')
  expect(update).toHaveBeenLastCalledWith({ refused: { 'en-5': ['aalii', 'squiz'] } })
  fireEvent.click(screen.getByText('Undo'))
  expect(update).toHaveBeenLastCalledWith({ refused: { 'en-5': ['aalii'] } })
})

it('a refused word that gets colours after all was accepted', () => {
  const update = vi.fn()
  renderGame(gameWith([]), update)
  enter('aalii')
  fireEvent.click(screen.getByTestId('colouring-cancel'))
  expect(screen.queryByTestId('notice-action')).toBeNull() // known already
  fireEvent.click(screen.getByTestId('guess-commit'))
  fireEvent.click(screen.getByTestId('colouring-done'))
  expect(update).toHaveBeenLastCalledWith({ refused: { 'en-5': [] } })
})

it('does not enter a first word that the game refuses', () => {
  renderGame(gameWith([]), undefined, undefined, { openings: { 'en-5': ['aalii', 'moist'] } })
  fireEvent.click(screen.getByTestId('my-openings'))
  expect(screen.getByTestId('tile-0-0-0').textContent).toBe('m')
})

it('remembers an answer that was missing in the dictionary, once', async () => {
  const update = vi.fn()
  const solvedBy = (word: string): Partial<Reply> =>
    ({ unknownGuesses: [word], result: { suggestions: [], boards: [{ candidatesLeft: 0, tier: 1, solvedWord: word, candidates: [] }] } })
  renderGame(gameWith(['crane']), update)
  enter('rizzz')
  for (let pos = 0; pos < 5; pos++) for (let tap = 0; tap < 2; tap++) fireEvent.click(screen.getByTestId(`tile-0-1-${pos}`))
  await vi.waitFor(() => expect(posted().at(-1)).toMatchObject({ refused: ['aalii'], learned: [], state: { guesses: ['crane', 'rizzz'] } }))
  expect(update).not.toHaveBeenCalled()
  await answer(solvedBy('rizzz'))
  expect(update).toHaveBeenLastCalledWith({ learned: { 'en-5': ['rizzz'] } })
  cleanup()

  // A game that was solved before: the user may have removed the word from the list on purpose.
  update.mockClear()
  FakeWorker.instances = []
  const session = gameWith(['crane', 'rizzz'])
  session.state.boards[0].feedback[1] = 242
  renderGame(session, update)
  await answer(solvedBy('rizzz'))
  expect(update).not.toHaveBeenCalled()
})

it('forgets a learned answer when the board is not solved by it after all', async () => {
  const update = vi.fn()
  const session = gameWith(['crane', 'rizzz'])
  session.state.boards[0].feedback[1] = 242
  renderGame(session, update, undefined, { learned: { 'en-5': ['rizzz', 'yeets'] } })
  fireEvent.click(screen.getByTestId('game-undo'))
  expect(update).toHaveBeenLastCalledWith({ learned: { 'en-5': ['yeets'] } })
})

it('saves only words with confirmed colours as text', () => {
  renderGame(gameWith(['crane']))
  enter('moist')
  fireEvent.click(screen.getByTestId('game-menu'))
  fireEvent.click(screen.getByTestId('export-open'))
  const text = (screen.getByTestId('export-text') as HTMLTextAreaElement).value
  expect(text).toContain('crane -----')
  expect(text).not.toContain('moist')
})

it('practice in hard mode refuses a word that ignores a hint, as real games do', () => {
  const session: Session = { ...newSession({ language: 'en', wordLength: 5, boardCount: 1, hard: true }), answers: ['crane'] }
  renderGame(session)
  enter('crony')
  enter('moist')
  expect(screen.queryByTestId('row-0-1')).toBeNull()
  expect(screen.getByText(en['entry.hard'])).toBeTruthy()
  for (let i = 0; i < 5; i++) fireEvent.click(screen.getByTestId('kb-erase'))
  enter('crane')
  expect(screen.getByTestId('game-banner')).toBeTruthy()
})

it('in hard mode only the first of my first words is entered: the next one depends on its colours', () => {
  const session = gameWith([])
  session.state.hard = true
  renderGame(session)
  fireEvent.click(screen.getByTestId('my-openings'))
  fireEvent.click(screen.getByTestId('colouring-done'))
  expect(screen.queryByTestId('paint')).toBeNull()
  expect(screen.queryByTestId('row-0-1')).toBeNull()
})
