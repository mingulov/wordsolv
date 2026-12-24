import { parseDictAsset, type Language } from '@wordsolv/solver-core'
import { loadLetters, readScreenshot, type Lexicon, type ReadResult } from '@wordsolv/screen-reader'
import enLetters from '@wordsolv/screen-reader/letters/en.json'
import ruLetters from '@wordsolv/screen-reader/letters/ru.json'

export interface ReadRequest { picture: Blob; /** Folder of the dictionaries. */ dictBase: string }
/** `result: null`: there is no game in the picture. */
export type ReadReply = { result: ReadResult | null } | { error: 'broken' | 'network' }

/** Screens are at most 3 times as sharp as the reader needs; more pixels only cost time. */
const MAX_WIDTH = 1080
const LENGTHS = [4, 5, 6, 7, 8]
const packed = { ru: ruLetters, en: enLetters }

class NetworkError extends Error {}

async function lexicon(language: Language, wordLength: number, base: string): Promise<Lexicon> {
  const res = await fetch(`${base}${language}-${wordLength}.txt`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return { language, letters: loadLetters(packed[language]), words: parseDictAsset(await res.text()).words }
}

async function read({ picture, dictBase }: ReadRequest): Promise<ReadReply> {
  let pixels: ImageData
  try {
    const image = await createImageBitmap(picture)
    const scale = Math.min(1, MAX_WIDTH / image.width)
    const canvas = new OffscreenCanvas(Math.round(image.width * scale), Math.round(image.height * scale))
    const g = canvas.getContext('2d')!
    g.drawImage(image, 0, 0, canvas.width, canvas.height)
    pixels = g.getImageData(0, 0, canvas.width, canvas.height)
    image.close()
  } catch {
    return { error: 'broken' }
  }
  try {
    const known = new Map<number, Promise<Lexicon[]>>()
    const load = async (n: number): Promise<Lexicon[]> => {
      if (!LENGTHS.includes(n)) return []
      // Without internet, one of the two languages may be missing: read what we can.
      const all = await Promise.allSettled((['ru', 'en'] as const).map((language) => lexicon(language, n, dictBase)))
      const loaded = all.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
      if (loaded.length === 0) throw new NetworkError()
      return loaded
    }
    const result = await readScreenshot(pixels, (n) => {
      if (!known.has(n)) known.set(n, load(n))
      return known.get(n)!
    })
    return { result }
  } catch (e) {
    if (e instanceof NetworkError) return { error: 'network' }
    throw e
  }
}

self.onmessage = async (e: MessageEvent<ReadRequest>) => self.postMessage(await read(e.data).catch((error): ReadReply => {
  console.error(error)
  return { error: 'broken' }
}))
