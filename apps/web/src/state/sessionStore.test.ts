import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { deleteDamaged, deleteSession, loadSession, loadSessions, loadStore, newSession, saveSession } from './sessionStore'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

const KEY = 'wordsolv:sessions'

function addEntry(entry: unknown): void {
  const raw = JSON.parse(localStorage.getItem(KEY)!)
  raw.sessions.push(entry)
  localStorage.setItem(KEY, JSON.stringify(raw))
}

it('save/load/delete round-trip, newest first', () => {
  const a = newSession({ language: 'ru', wordLength: 5, boardCount: 4 })
  const b = newSession({ language: 'en', wordLength: 5, boardCount: 1, maxGuesses: 6 })
  b.updatedAt = a.updatedAt + 1000
  expect(saveSession(a)).toBe('ok')
  expect(saveSession(b)).toBe('ok')
  const loaded = loadSessions()
  expect(loaded.map((s) => s.id)).toEqual([b.id, a.id])
  expect(loaded[1].state.maxGuesses).toBe(9)
  deleteSession(a.id)
  expect(loadSessions()).toHaveLength(1)
})

it('does not overwrite a copy that another window saved in the meantime', () => {
  const s = newSession({ language: 'ru', wordLength: 5, boardCount: 4 })
  saveSession(s)
  const theirs = { ...s, name: 'other window', updatedAt: s.updatedAt + 5 }
  saveSession(theirs, s.updatedAt)
  expect(saveSession({ ...s, name: 'mine', updatedAt: s.updatedAt + 9 }, s.updatedAt)).toMatchObject({ name: 'other window' })
  expect(loadSession(s.id)?.name).toBe('other window')
})

it('keeps games of a newer app version and damaged games, and reports them', () => {
  const good = newSession({ language: 'en', wordLength: 5, boardCount: 1 })
  saveSession(good)
  addEntry({ id: 'new', name: 'x', state: '{"schemaVersion":99}', mode: 'auto', updatedAt: 1 })
  addEntry({ id: 'bad', name: 'x', state: '{"schemaVersion":1}', mode: 'auto', updatedAt: 1 })
  addEntry(null)
  saveSession(good, good.updatedAt)
  loadStore()
  const store = loadStore()
  expect(store.sessions.map((s) => s.id)).toEqual([good.id])
  expect(store).toMatchObject({ newer: 1, damaged: 2 })
  expect(localStorage.getItem('wordsolv:quarantine')).toBeNull()
  deleteDamaged()
  expect(loadStore()).toMatchObject({ newer: 1, damaged: 0 })
})

it('never writes into a store of a newer app version', () => {
  const future = JSON.stringify({ storageVersion: 2, sessions: { anything: 1 } })
  localStorage.setItem(KEY, future)
  expect(loadStore()).toMatchObject({ sessions: [], newer: 1 })
  expect(saveSession(newSession({ language: 'en', wordLength: 5, boardCount: 1 }))).toBe('newer')
  expect(localStorage.getItem(KEY)).toBe(future)
})

it('sets an unreadable store aside once', () => {
  localStorage.setItem(KEY, 'not json')
  localStorage.setItem('wordsolv:quarantine', 'old\nold\nold')
  expect(loadSessions()).toEqual([])
  expect(loadSessions()).toEqual([])
  expect(localStorage.getItem('wordsolv:quarantine')).toBe('old\nnot json')
})

it('works in memory while storage is blocked, and says so', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked') })
  expect(loadSessions()).toEqual([])
  const s = newSession({ language: 'en', wordLength: 5, boardCount: 1 })
  expect(saveSession(s)).toBe('failed')
  expect(loadSession(s.id)?.id).toBe(s.id)
  deleteSession(s.id)
  expect(loadSessions()).toEqual([])
})

it('repairs an impossible guess limit and ignores damaged extra fields', () => {
  for (const [saved, loaded] of [[9999, 50], [0, 1], [2.5, 3]]) {
    const s = newSession({ language: 'en', wordLength: 5, boardCount: 1 })
    s.state.maxGuesses = saved
    s.recheck = 'x' as never
    s.covered = { 0: 3 } as never
    saveSession(s)
    expect(loadSession(s.id)?.state.maxGuesses).toBe(loaded)
    expect(loadSession(s.id)?.recheck).toBeUndefined()
    expect(loadSession(s.id)?.covered).toBeUndefined()
  }
})

it('keeps the marks for rows to check and for a word without colours', () => {
  const s = newSession({ language: 'en', wordLength: 5, boardCount: 1 })
  s.state.guesses = ['crane']
  s.state.boards[0].feedback = [0]
  Object.assign(s, { uncoloured: 1, recheck: { 0: [0] }, covered: { 0: { 0: 5 } } })
  saveSession(s)
  expect(loadSession(s.id)).toMatchObject({ uncoloured: 1, recheck: { 0: [0] }, covered: { 0: { 0: 5 } } })
})
