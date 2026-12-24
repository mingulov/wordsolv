/// <reference lib="webworker" />
import {
  defaultOptions, dictHashOf, findContradictions, parseDictAsset, parseMove0, rateGuessRow, suggest, suggestRepairs, unknownWords, withOwnWords,
  type Dictionary, type GuessRating, type OpeningBook,
} from '@wordsolv/solver-core'
import type { SuggestRequest, WorkerReply } from './protocol'
import { ratingRowKey } from './ratingKey'

const LOAD_TIMEOUT_MS = 30_000
const opts = defaultOptions()
const dicts = new Map<string, Dictionary>()
/** null: the book does not belong to this dictionary. */
const books = new Map<string, OpeningBook | null>()
const ratingsCache = new Map<string, GuessRating | null>()
/** The dictionary with the user's own words, and what it was made of. */
let own: { from: string; dict: Dictionary } | null = null
let latest = 0
let waiting: SuggestRequest | null = null
let running = false

self.onmessage = (e: MessageEvent<SuggestRequest>) => {
  latest = Math.max(latest, e.data.id)
  waiting = e.data // only the newest position matters
  if (!running) void drain()
}

const post = (reply: WorkerReply): void => self.postMessage(reply)

class LoadError extends Error {}
class Outdated extends Error {}

/** Let newer messages in, and stop if there is one. */
async function breathe(id: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve))
  if (id < latest) throw new Outdated()
}

async function drain(): Promise<void> {
  running = true
  while (waiting) {
    const req = waiting
    waiting = null
    try {
      await breathe(req.id)
      await handle(req)
    } catch (err) {
      if (err instanceof Outdated) continue
      console.error(err)
      post({ id: req.id, type: 'error', message: err instanceof LoadError ? 'network' : 'engine' })
    }
  }
  running = false
}

async function download(url: string): Promise<Response> {
  const res = await fetch(url, { signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) }).catch((e) => { throw new LoadError(String(e)) })
  if (!res.ok) throw new LoadError(`${url}: HTTP ${res.status}`)
  return res
}

/** The precomputed scores of the empty board. They only save time, so a failure is no error; it is tried again next time. */
async function loadBook(key: string, url: string, dict: Dictionary): Promise<OpeningBook | null> {
  if (!books.has(key)) {
    try {
      const move0 = parseMove0(await (await download(url)).arrayBuffer(), dict)
      books.set(key, move0 && { dictHash: dictHashOf(dict), move0 })
    } catch {
      return null
    }
  }
  return books.get(key)!
}

async function handle({ id, state, refused, learned, firstWord, dictUrl, m0Url }: SuggestRequest): Promise<void> {
  const key = `${state.language}-${state.wordLength}`
  let dict = dicts.get(key)
  if (!dict) {
    post({ id, type: 'progress', message: 'loading-dictionary' })
    const text = await (await download(dictUrl)).text().catch((e) => { throw new LoadError(String(e)) })
    dict = parseDictAsset(text)
    dicts.set(key, dict)
  }
  const from = `${key} ${refused} ${learned}`
  if (own?.from !== from) {
    own = { from, dict: withOwnWords(dict, refused, learned) }
    ratingsCache.clear()
  }
  dict = own.dict
  const book = state.guesses.length === 0 ? await loadBook(key, m0Url, dict) : null
  const result = suggest(state, dict, { ...opts, firstWord }, book)
  const stuck = result.boards.some((b) => b.candidatesLeft === 0 && b.solvedWord === null)
  post({ id, type: 'result', result, contradictions: stuck ? findContradictions(state, dict) : [], unknownGuesses: unknownWords(state, dict) })

  await breathe(id)
  const repairs = stuck ? suggestRepairs(state, dict) : []
  const ratings: GuessRating[] = []
  for (let row = 0; row < state.guesses.length; row++) {
    const rowKey = ratingRowKey(state, row)
    let rating = ratingsCache.get(rowKey)
    if (rating === undefined) {
      await breathe(id)
      rating = rateGuessRow(state, row, dict, opts, row === 0 ? await loadBook(key, m0Url, dict) : null)
      if (ratingsCache.size >= 500) ratingsCache.clear() // crude bound; one game never gets near it
      ratingsCache.set(rowKey, rating)
    }
    if (rating === null) break
    ratings.push(rating)
  }
  await breathe(id)
  post({ id, type: 'details', ratings, repairs })
}
