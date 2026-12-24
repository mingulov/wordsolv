import { normalizeWord } from './types'

/** The fixed first words, the most useful first, and the word list that they were made for (`VectorSet.hash`). */
export interface ProbeLadder {
  dictHash: string
  probes: string[]
}

/** Reads ru.probes.json. Call `assertProbeLadderMatches` before you use it. */
export function parseProbeLadder(json: string): ProbeLadder {
  const parsed: unknown = JSON.parse(json)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw new Error('probe ladder must be a JSON object with dictHash and probes')
  const raw = parsed as Record<string, unknown>
  if (typeof raw.dictHash !== 'string' || raw.dictHash === '')
    throw new Error('probe ladder dictHash must be a non-empty string')
  if (!Array.isArray(raw.probes)) throw new Error('probe ladder probes must be an array')
  if (raw.probes.length === 0) throw new Error('probe ladder must not be empty')
  const seen = new Set<string>()
  const probes = raw.probes.map((entry, i) => {
    if (typeof entry !== 'string') throw new Error(`probe ladder entry ${i} must be a string`)
    const word = normalizeWord(entry)
    if (word === '') throw new Error(`probe ladder entry ${i} must not be empty`)
    if (seen.has(word)) throw new Error(`probe ladder has duplicate "${word}"`)
    seen.add(word)
    return word
  })
  return { dictHash: raw.dictHash, probes }
}

/** The hash covers the words, not their vectors: it does not notice other vectors for the same words. */
export function assertProbeLadderMatches(ladder: ProbeLadder, vectorsHash: string): void {
  if (ladder.dictHash !== vectorsHash) {
    throw new Error(
      `probe ladder dictHash "${ladder.dictHash}" does not match the loaded vector asset's word-list hash "${vectorsHash}" ` +
        `— the ladder was built against a different word list; regenerate with "npm run semantic:probes"`,
    )
  }
}

/** The first `limit` probes that are not in `used` (normalized words). */
export function nextProbes(ladder: string[], used: Set<string>, limit: number): string[] {
  const out: string[] = []
  for (const word of ladder) {
    if (out.length >= limit) break
    if (!used.has(word)) out.push(word)
  }
  return out
}
