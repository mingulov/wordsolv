import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newGame, parseDictAsset, scoreGuess, serializeMove0, type GameState } from '@wordsolv/solver-core'
import type { SuggestRequest, WorkerReply } from './protocol'

// The real worker module: importing it sets `self.onmessage`, and jsdom's `self` is `globalThis`.
import './solver.worker'

// The worker keeps dictionaries for its whole life, so every test uses another language and length.
const dictText = (lang: string, len: number, words: string[]): string => `#wordsolv-dict v1 ${lang} ${len} ${words.length}\n${words.join('\n')}\n`
const game = (lang: 'en' | 'ru', len: number, guesses: string[], answer: string): GameState => ({
  ...newGame(lang, len, 1), guesses, boards: [{ feedback: guesses.map((g) => scoreGuess(g, answer)) }],
})
const request = (state: GameState): Omit<SuggestRequest, 'id'> => ({ type: 'suggest', state, refused: [], learned: [], dictUrl: 'words.txt', m0Url: 'words.m0.bin' })

let posted: WorkerReply[]
let lastId = 0 // the worker drops ids below the newest one
const send = (req: Omit<SuggestRequest, 'id'>): number => {
  const id = ++lastId
  self.onmessage?.(new MessageEvent('message', { data: { ...req, id } }))
  return id
}
const types = (id: number): string[] => posted.filter((r) => r.id === id).map((r) => r.type)
const last = (id: number): WorkerReply | undefined => posted.filter((r) => r.id === id).at(-1)
const settled = (id: number): Promise<void> => vi.waitFor(() => expect(['details', 'error']).toContain(last(id)?.type), { timeout: 5000 })

type Files = Record<string, (() => unknown) | undefined>
const serve = (files: Files): ReturnType<typeof vi.fn> => {
  const f = vi.fn(async (url: string) => {
    const body = files[url]?.()
    if (body === undefined) return { ok: false, status: 404 }
    return { ok: true, text: async () => body, arrayBuffer: async () => body }
  })
  vi.stubGlobal('fetch', f)
  return f
}

beforeEach(() => {
  posted = []
  vi.stubGlobal('postMessage', (reply: WorkerReply) => { posted.push(reply) })
})
afterEach(() => { vi.unstubAllGlobals() })

it('sends the advice first, then ratings and repairs', async () => {
  serve({ 'words.txt': () => dictText('en', 4, ['aaab', 'aaac', 'aaad']) })
  const id = send(request(game('en', 4, ['aaab'], 'aaac')))
  await settled(id)
  expect(types(id)).toEqual(['progress', 'result', 'details'])
  expect(posted.find((r) => r.type === 'result')).toMatchObject({ result: { boards: [{ candidatesLeft: 2 }] }, unknownGuesses: [], contradictions: [] })
  expect(last(id)).toMatchObject({ ratings: [{ word: 'aaab' }], repairs: [] })
})

it('uses the precomputed scores of the first word, and works without them', async () => {
  const text = dictText('en', 5, ['aaaab', 'aaaac', 'aaaad'])
  const book = serializeMove0(parseDictAsset(text), new Float64Array([1, 2, 9]))
  let online = false
  serve({ 'words.txt': () => text, 'words.m0.bin': () => (online ? book : undefined) })
  const best = async (): Promise<string> => {
    const id = send(request(newGame('en', 5, 2)))
    await settled(id)
    return (posted.find((r) => r.id === id && r.type === 'result') as Extract<WorkerReply, { type: 'result' }>).result.suggestions.find((s) => s.source === 'entropy')!.word
  }
  expect(await best()).toBe('aaaac')
  online = true // a failed download is tried again
  expect(await best()).toBe('aaaad')
})

it('drops outdated work as soon as a newer position arrives', async () => {
  serve({ 'words.txt': () => dictText('en', 6, ['aaaaab', 'aaaaac', 'aaaaad', 'aaaaae']) })
  let next = 0
  vi.stubGlobal('postMessage', (reply: WorkerReply) => {
    posted.push(reply)
    if (reply.type === 'result' && next === 0) next = send(request(game('en', 6, ['aaaaab'], 'aaaaad')))
  })
  const old = send(request(game('en', 6, ['aaaaab', 'aaaaac'], 'aaaaad')))
  await vi.waitFor(() => expect(next).toBeGreaterThan(0))
  await settled(next)
  expect(types(old)).toEqual(['progress', 'result'])
})

it('reports a missing dictionary, and can load it later', async () => {
  const files: Files = {}
  serve(files)
  const first = send(request(game('en', 7, ['aaaaaab'], 'aaaaaac')))
  await settled(first)
  expect(last(first)).toEqual({ id: first, type: 'error', message: 'network' })
  files['words.txt'] = () => dictText('en', 7, ['aaaaaab', 'aaaaaac', 'aaaaaad'])
  const second = send(request(game('en', 7, ['aaaaaab'], 'aaaaaac')))
  await settled(second)
  expect(last(second)?.type).toBe('details')
})

it('gives up on a download that never ends', async () => {
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort())
  vi.stubGlobal('fetch', vi.fn((_: string, init?: RequestInit) => new Promise((_, reject) => {
    if (init?.signal?.aborted) reject(new Error('aborted'))
  })))
  const id = send(request(game('en', 8, ['aaaaaaab'], 'aaaaaaac')))
  await settled(id)
  expect(last(id)).toEqual({ id, type: 'error', message: 'network' })
  timeout.mockRestore()
})

it('proposes repairs when no word fits', async () => {
  serve({ 'words.txt': () => dictText('ru', 4, ['лиса', 'липа', 'роза']) })
  const state = game('ru', 4, ['лиса'], 'липа')
  state.boards[0].feedback[0] = 2 + 2 * 3 // green, green, gray, gray: "липа" would need a green last letter
  const id = send(request(state))
  await settled(id)
  expect(last(id)).toMatchObject({ type: 'details', repairs: [{ board: 0, guessIndex: 0, pos: 3 }] })
})

it('leaves out words that the game refused, and knows learned ones', async () => {
  serve({ 'words.txt': () => dictText('ru', 7, ['ааааааб', 'ааааааг', 'аааааад']) })
  const state = game('ru', 7, ['ааааааб'], 'ааааааг')
  const candidates = (id: number): unknown => posted.find((r) => r.id === id && r.type === 'result')
  const first = send(request(state))
  await settled(first)
  expect(candidates(first)).toMatchObject({ result: { boards: [{ candidates: ['ааааааг', 'аааааад'] }] } })
  const second = send({ ...request(state), refused: ['аааааад'], learned: ['аааааая'] })
  await settled(second)
  expect(candidates(second)).toMatchObject({ result: { boards: [{ candidates: ['ааааааг', 'аааааая'] }] } })
  const third = send(request(state))
  await settled(third)
  expect(candidates(third)).toMatchObject({ result: { boards: [{ candidates: ['ааааааг', 'аааааад'] }] } })
})

it('starts with the own first word of the user, but rates played words by our own', async () => {
  serve({ 'words.txt': () => dictText('ru', 4, ['аааб', 'аааг', 'аааж', 'аааз']) })
  const first = send({ ...request(newGame('ru', 4, 4)), firstWord: 'аааз' })
  await settled(first)
  expect(posted.find((r) => r.type === 'result')).toMatchObject({ result: { suggestions: [{ word: 'аааз', source: 'own' }, {}, {}, {}] } })
  const later = send({ ...request(game('ru', 4, ['аааз'], 'аааб')), firstWord: 'аааз' })
  await settled(later)
  expect(last(later)).toMatchObject({ ratings: [{ word: 'аааз', bestWord: expect.not.stringContaining('аааз') }] })
})
