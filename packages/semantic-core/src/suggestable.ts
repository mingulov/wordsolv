export const SUGGESTABLE_ASSET_VERSION = 1

/** One bit per word: may we suggest it? Made by bin/build-candidates.py. The caller must compare `dictHash` with `VectorSet.hash`. */
export interface SuggestableMask {
  dictHash: string
  count: number
  bits: Uint8Array
}

/**
 * Format: the line `semsg <version> <count> <dictHash>`, then the bits, the lowest first. `bits` is a view into `bytes`.
 */
export function parseSuggestable(bytes: Uint8Array): SuggestableMask {
  const decoder = new TextDecoder()
  const nl = bytes.indexOf(10)
  if (nl < 0) throw new Error('suggestable asset truncated: no header')
  const header = decoder.decode(bytes.subarray(0, nl)).split(' ')
  if (header[0] !== 'semsg') throw new Error('not a semsg asset')
  if (Number(header[1]) !== SUGGESTABLE_ASSET_VERSION)
    throw new Error(`unsupported semsg version ${header[1]}`)
  const count = Number(header[2])
  const dictHash = header[3]
  if (!Number.isSafeInteger(count) || count < 0) throw new Error(`invalid semsg count ${header[2]}`)
  if (dictHash === undefined || dictHash === '') throw new Error('suggestable asset truncated: incomplete header')

  const pos = nl + 1
  const byteLen = Math.ceil(count / 8)
  if (bytes.length < pos + byteLen) throw new Error('suggestable asset truncated: payload')
  const bits = bytes.subarray(pos, pos + byteLen)

  return { dictHash, count, bits }
}

/** Whether pool word `index` may be proactively suggested. Throws on an out-of-range index. */
export function isSuggestable(mask: SuggestableMask, index: number): boolean {
  if (!Number.isInteger(index) || index < 0 || index >= mask.count)
    throw new Error(`suggestable index ${index} out of range [0, ${mask.count})`)
  return (mask.bits[index >> 3] & (1 << (index & 7))) !== 0
}
