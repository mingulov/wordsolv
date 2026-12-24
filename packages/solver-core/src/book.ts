import type { Dictionary } from './dictionary'
import type { EntropyLookup } from './entropy'
import { djb2 } from './random'
import type { GameState } from './types'

export const BOOK_VERSION = 1

const M0_HEADER = 24 // 20 bytes of fields + 4 pad, so f64 values start 8-aligned

export interface OpeningBook {
  dictHash: number
  move0: Float64Array
}

/**
 * Memoized: the join+djb2 costs 0.1 ms (ru-5) to 1.7 ms (en-8) and `rate.ts` hashes twice per
 * rated row. Keyed on the dictionary object, which is immutable once built; a `WeakMap` so a
 * discarded dictionary (e.g. after a language switch) is not pinned in memory.
 */
const hashCache = new WeakMap<Dictionary, number>()

export function dictHashOf(dict: Dictionary): number {
  const hit = hashCache.get(dict)
  if (hit !== undefined) return hit
  const h = djb2(dict.words.slice(0, dict.words.length - (dict.ownCount ?? 0)).join('\n'))
  hashCache.set(dict, h)
  return h
}

function writeHeader(view: DataView, magic: string, dict: Dictionary): void {
  for (let i = 0; i < 4; i++) view.setUint8(i, magic.charCodeAt(i))
  view.setUint8(4, BOOK_VERSION)
  view.setUint8(5, dict.language.charCodeAt(0))
  view.setUint8(6, dict.wordLength)
  view.setUint8(7, 0)
  view.setUint32(8, dictHashOf(dict), true)
}

/** Validates magic/version/lang/length/hash. Returns false for any mismatch. */
function checkHeader(buf: ArrayBuffer, magic: string, dict: Dictionary, minBytes: number): boolean {
  if (buf.byteLength < minBytes) return false
  const view = new DataView(buf)
  for (let i = 0; i < 4; i++) if (view.getUint8(i) !== magic.charCodeAt(i)) return false
  if (view.getUint8(4) !== BOOK_VERSION) return false
  if (view.getUint8(5) !== dict.language.charCodeAt(0)) return false
  if (view.getUint8(6) !== dict.wordLength) return false
  return view.getUint32(8, true) === dictHashOf(dict)
}

export function serializeMove0(dict: Dictionary, values: Float64Array): ArrayBuffer {
  const buf = new ArrayBuffer(M0_HEADER + values.length * 8)
  const view = new DataView(buf)
  writeHeader(view, 'WSM0', dict)
  view.setUint32(12, values.length, true)
  view.setUint32(16, dict.t1Count, true)
  new Float64Array(buf, M0_HEADER, values.length).set(values)
  return buf
}

export function parseMove0(buf: ArrayBuffer, dict: Dictionary): Float64Array | null {
  if (!checkHeader(buf, 'WSM0', dict, M0_HEADER)) return null
  const view = new DataView(buf)
  const n = view.getUint32(12, true)
  if (n !== dict.words.length) return null
  if (view.getUint32(16, true) !== dict.t1Count) return null
  if (buf.byteLength < M0_HEADER + n * 8) return null
  return new Float64Array(buf, M0_HEADER, n)
}

/**
 * An entropy lookup for the current position, or null when no book applies and the
 * caller must fall back to live scoring.
 * It applies on an empty board only.
 */
export function bookLookup(
  state: GameState,
  dict: Dictionary,
  book: OpeningBook | null,
): EntropyLookup | null {
  if (!book || state.guesses.length > 0 || book.dictHash !== dictHashOf(dict)) return null
  // No tier check needed: with no guesses played T1 cannot have been filtered empty,
  // so `boardView` never widens and every unsolved board is tier 1.
  return (wordIdx) => book.move0[wordIdx] ?? 0 // a word of `withOwnWords`: nobody starts with it
}
