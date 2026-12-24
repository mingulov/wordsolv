import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseVectors, serializeVectors } from '@wordsolv/semantic-core'
import type { SemanticReply, SemanticRequest } from './semanticProtocol'

// Runs the real worker module; `self` of jsdom is `globalThis`.

// --- Fixtures -------------------------------------------------------------

function unitRows(vals: number[][]): { rows: Float32Array; dim: number } {
  const dim = vals[0].length
  const rows = new Float32Array(vals.length * dim)
  vals.forEach((v, i) => {
    const n = Math.hypot(...v) || 1
    v.forEach((x, d) => { rows[i * dim + d] = x / n })
  })
  return { rows, dim }
}

const WORDS = ['вода', 'трава', 'мох', 'снег']
const { rows, dim } = unitRows([
  [1, 0],
  [0, 1],
  [0.7, 0.7],
  [-1, 0],
])
const VEC_BYTES = serializeVectors(WORDS, rows, dim)
const VEC_HASH = parseVectors(VEC_BYTES).hash

const PROBES_OK = JSON.stringify({ dictHash: VEC_HASH, probes: ['трава', 'мох'] })
const PROBES_BAD_HASH = JSON.stringify({ dictHash: 'deadbeef', probes: ['трава', 'мох'] })

/** Hand-builds a `semsg` asset (see `bin/build-candidates.py`): every word suggestable. */
function suggestableBytes(hash: string): Uint8Array {
  const count = WORDS.length
  const header = `semsg 1 ${count} ${hash}\n`
  const text = new TextEncoder().encode(header)
  const bits = new Uint8Array(Math.ceil(count / 8)).fill(0xff)
  const out = new Uint8Array(text.length + bits.length)
  out.set(text, 0)
  out.set(bits, text.length)
  return out
}
const SUGGESTABLE_OK = suggestableBytes(VEC_HASH)
const SUGGESTABLE_BAD_HASH = suggestableBytes('deadbeef')

const PROFILE_OK = {
  id: 'contextno-ru',
  language: 'ru',
  feedback: 'rank',
  lexicon: { pos: 'noun', lemmaOnly: true, foldYo: true },
  rankUniverse: 21000,
  informativeRankLimit: 300,
  priorLambda: 0.25,
  exploreThreshold: 500,
}
const PROFILES_OK = JSON.stringify([PROFILE_OK])
const PROFILES_NO_MATCH = JSON.stringify([{ ...PROFILE_OK, id: 'some-other-provider' }])

const URLS = {
  vectors: '/semantic/ru.vec.bin',
  probes: '/semantic/ru.probes.json',
  profiles: '/semantic/profiles.json',
  suggestable: '/semantic/ru.suggestable.bin',
}

function reqFor(id: number): SemanticRequest {
  return {
    id,
    state: {
      schemaVersion: 1,
      providerId: 'contextno-ru',
      observations: [{ word: 'вода', feedback: { kind: 'rank', rank: 5 } }],
      rejected: [],
    },
    limit: 10,
    urls: URLS,
  }
}

/** The files by address, as the server has them. */
const served = (patch: Partial<Record<keyof typeof URLS, string | Uint8Array>> = {}): Record<string, string | Uint8Array> => {
  const files = { vectors: VEC_BYTES, probes: PROBES_OK, profiles: PROFILES_OK, suggestable: SUGGESTABLE_OK, ...patch }
  return Object.fromEntries(Object.entries(files).map(([name, body]) => [URLS[name as keyof typeof URLS], body]))
}
const serve = (files: Record<string, string | Uint8Array>): ReturnType<typeof vi.fn> => {
  const f = vi.fn(async (url: string) => (url in files ? new Response(files[url] as BodyInit) : new Response('', { status: 404 })))
  vi.stubGlobal('fetch', f)
  return f
}

/** A small stand-in for the browser's cache storage. */
class FakeCache {
  files = new Map<string, Response>()
  key = (r: string | { url: string }): string => new URL(typeof r === 'string' ? r : r.url, location.href).href
  match = async (r: string): Promise<Response | undefined> => this.files.get(this.key(r))?.clone()
  put = async (r: string, res: Response): Promise<void> => { this.files.set(this.key(r), res) }
  delete = async (r: string | { url: string }): Promise<boolean> => this.files.delete(this.key(r))
  keys = async (): Promise<{ url: string }[]> => [...this.files.keys()].map((url) => ({ url }))
}

let posted: SemanticReply[]
let store: FakeCache

/** A new worker, as after opening the app again. */
async function restart(): Promise<void> {
  vi.resetModules()
  await import('./semantic.worker')
}
const start = (id: number): void => self.onmessage?.(new MessageEvent('message', { data: reqFor(id) }))
const final = (id: number): SemanticReply | undefined => posted.find((r) => r.id === id && !('loaded' in r))
async function send(id: number): Promise<SemanticReply> {
  start(id)
  await vi.waitFor(() => expect(final(id)).toBeDefined())
  return final(id)!
}

beforeEach(async () => {
  posted = []
  store = new FakeCache()
  vi.stubGlobal('postMessage', (reply: SemanticReply) => { posted.push(reply) })
  vi.stubGlobal('caches', { open: async () => store })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await restart()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('loading', () => {
  it('downloads every file once, also for requests that arrive meanwhile, and reports progress', async () => {
    const fetched = serve(served())
    start(1)
    expect(await send(2)).toMatchObject({ result: { suggestions: expect.arrayContaining([expect.anything()]) } })
    await send(3)
    expect(fetched).toHaveBeenCalledTimes(4)
    expect(posted).toContainEqual({ id: 2, loaded: 0 }) // at once: a slow connection must not look like thinking
    expect(posted).toContainEqual({ id: 2, loaded: VEC_BYTES.length })
    expect(final(1)).toBeUndefined() // outdated before it could be answered
  })

  it('needs no network the next time, and removes files of an older release', async () => {
    store.files.set('http://localhost:3000/semantic/ru.vec.bin?old', new Response('old'))
    const fetched = serve(served())
    await send(1)
    await vi.waitFor(() => expect(store.files.size).toBe(4))
    await restart()
    expect(await send(2)).toHaveProperty('result')
    expect(fetched).toHaveBeenCalledTimes(4)
  })

  it('replaces a damaged stored file', async () => {
    await store.put(URLS.vectors, new Response('damaged'))
    serve(served())
    expect(await send(1)).toHaveProperty('result')
    await vi.waitFor(async () => expect((await (await store.match(URLS.vectors))!.arrayBuffer()).byteLength).toBe(VEC_BYTES.length))
  })

  it('works when nothing can be stored', async () => {
    store.put = async () => { throw new Error('QuotaExceededError') }
    serve(served())
    expect(await send(1)).toHaveProperty('result')
  })

  it('reports a failed download and tries again with the next request', async () => {
    const files = served()
    serve({})
    expect(await send(1)).toEqual({ id: 1, error: 'network' })
    serve(files)
    expect(await send(2)).toHaveProperty('result')
  })

  it('gives up on a download that has fallen silent', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => new Promise((_, reject) => {
      signal!.addEventListener('abort', () => reject(new Error('aborted')))
    }))
    start(1)
    await vi.advanceTimersByTimeAsync(25_000)
    vi.useRealTimers()
    expect(final(1)).toEqual({ id: 1, error: 'network' })
  })

  it.each([
    ['the probe words', { probes: PROBES_BAD_HASH }],
    ['the list of suitable words', { suggestable: SUGGESTABLE_BAD_HASH }],
    ['the profile', { profiles: PROFILES_NO_MATCH }],
  ])('refuses %s of another word list or game', async (_, patch) => {
    serve(served(patch))
    expect(await send(1)).toEqual({ id: 1, error: 'engine' })
  })
})
