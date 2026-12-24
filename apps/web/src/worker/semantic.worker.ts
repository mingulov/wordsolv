/// <reference lib="webworker" />
import {
  CONTEXTNO_RU, RankCache, assertProbeLadderMatches, parseProbeLadder, parseSuggestable, parseVectors, suggest,
  type SuggestableMask, type VectorSet,
} from '@wordsolv/semantic-core'
import { download, DownloadError } from './download'
import type { SemanticAssetUrls, SemanticReply, SemanticRequest } from './semanticProtocol'

interface Loaded {
  vectors: VectorSet
  ladder: string[]
  cache: RankCache
  suggestable: SuggestableMask
}

type Files = Record<keyof SemanticAssetUrls, Uint8Array>

/**
 * The files are kept here and not by the service worker, which does not control the very first visit: 28 MB should be
 * downloaded only once. Their names contain a hash of the content, so a stored file is never out of date.
 */
const CACHE = 'semantic-vectors'

// The loaded data lives as long as this worker. A second request joins a download that is still running.
let loading: Promise<Loaded> | null = null
let latest = 0

const post = (reply: SemanticReply): void => self.postMessage(reply)

function parse(files: Files): Loaded {
  const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes)
  const vectors = parseVectors(files.vectors)
  const ladder = parseProbeLadder(text(files.probes))
  const suggestable = parseSuggestable(files.suggestable)
  // Both are built for one word list; with another one they would mean other words.
  assertProbeLadderMatches(ladder, vectors.hash)
  if (suggestable.dictHash !== vectors.hash) throw new Error('ru.suggestable.bin belongs to another word list; run bin/build-candidates.py')
  return { vectors, ladder: ladder.probes, suggestable, cache: new RankCache(vectors, CONTEXTNO_RU.rankUniverse) }
}

async function load(urls: SemanticAssetUrls): Promise<Loaded> {
  const cache = await globalThis.caches?.open(CACHE).catch(() => null)
  const names = Object.keys(urls) as (keyof SemanticAssetUrls)[]
  const read = async (stored: boolean): Promise<[Files, (keyof SemanticAssetUrls)[]]> => {
    const missing: (keyof SemanticAssetUrls)[] = []
    const files = await Promise.all(names.map(async (name) => {
      const hit = stored ? await cache?.match(urls[name]).catch(() => undefined) : undefined
      if (hit) return [name, new Uint8Array(await hit.arrayBuffer())] as const
      missing.push(name)
      return [name, await download(urls[name], name === 'vectors' ? (loaded) => post({ id: latest, loaded }) : undefined)] as const
    }))
    return [Object.fromEntries(files) as Files, missing]
  }

  let [files, fresh] = await read(true)
  let loaded: Loaded
  try {
    loaded = parse(files)
  } catch (e) {
    if (fresh.length === names.length) throw e
    ;[files, fresh] = await read(false) // a stored file is damaged: replace everything
    loaded = parse(files)
  }
  if (fresh.length > 0) void store(cache, urls, files, fresh)
  return loaded
}

async function store(cache: Cache | null | undefined, urls: SemanticAssetUrls, files: Files, fresh: (keyof SemanticAssetUrls)[]): Promise<void> {
  try {
    if (!cache) throw new Error('no cache storage')
    const current = Object.values(urls).map((u) => new URL(u, location.href).href)
    for (const old of await cache.keys()) if (!current.includes(old.url)) await cache.delete(old)
    await Promise.all(fresh.map((name) => cache.put(urls[name], new Response(files[name] as BodyInit))))
  } catch {
    post({ id: latest, notKept: true })
  }
}

self.onmessage = async ({ data: req }: MessageEvent<SemanticRequest>) => {
  latest = req.id
  try {
    loading ??= load(req.urls)
    const { vectors, ladder, cache, suggestable } = await loading
    await new Promise((resolve) => setTimeout(resolve)) // let newer requests in first
    if (req.id !== latest) return
    post({ id: req.id, result: suggest({ state: req.state, refused: req.refused, vectors, profile: CONTEXTNO_RU, ladder, cache, suggestable, limit: req.limit }) })
  } catch (err) {
    loading = null // the next request tries again
    console.error(err)
    post({ id: req.id, error: err instanceof DownloadError ? 'network' : 'engine' })
  }
}
