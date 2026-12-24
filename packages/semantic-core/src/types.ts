export interface Feedback { kind: 'rank'; rank: number }

export interface Observation {
  word: string
  feedback: Feedback
}

export interface SemanticState {
  schemaVersion: 1
  providerId: string
  observations: Observation[]
  /** Words that the game does not know. */
  rejected: string[]
}

export interface SemanticSuggestion {
  word: string
  score: number
  source: 'probe' | 'fit'
}

export interface SemanticResult {
  regime: 'explore' | 'exploit'
  bestRank: number | null
  suggestions: SemanticSuggestion[]
  /** Observed words absent from the shipped model: shown, but excluded from the fit. */
  unvectorised: string[]
  /** Only in a finished game with enough words: how well its numbers agree with our model (`agreement`). */
  agreement?: number
}

export function normalizeWord(word: string): string {
  return word.normalize('NFC').trim().toLowerCase().replace(/ё/g, 'е')
}

/** One word as the game accepts it, normalized; null for anything else. */
export function parseWord(text: string): string | null {
  const word = normalizeWord(text)
  return /^\p{L}+(-\p{L}+)*$/u.test(word) ? word : null
}

/** A place in the game's list, also with spaces between thousands; null if the text is no such number. */
export function parseRank(text: string): number | null {
  const digits = text.trim()
  if (!/^(\d+|\d{1,3}(\s\d{3})+)$/.test(digits)) return null
  const rank = Number(digits.replace(/\s/g, ''))
  return rank >= 1 && Number.isSafeInteger(rank) ? rank : null
}

export function newSemanticState(providerId: string): SemanticState {
  return { schemaVersion: 1, providerId, observations: [], rejected: [] }
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error(`${what} must be an object`)
  return value as Record<string, unknown>
}

export function parseSemanticState(value: unknown): SemanticState {
  const raw = asRecord(value, 'state')
  if (raw.schemaVersion !== 1) throw new Error('unsupported schemaVersion (expected 1)')
  if (typeof raw.providerId !== 'string' || raw.providerId === '')
    throw new Error('providerId must be a non-empty string')
  if (!Array.isArray(raw.observations)) throw new Error('observations must be an array')
  if (!Array.isArray(raw.rejected)) throw new Error('rejected must be an array')

  const seen = new Set<string>()
  const claim = (word: string): void => {
    if (seen.has(word)) throw new Error(`word "${word}" appears twice`)
    seen.add(word)
  }

  const observations: Observation[] = raw.observations.map((entry, i) => {
    const obs = asRecord(entry, `observations[${i}]`)
    if (typeof obs.word !== 'string') throw new Error(`observations[${i}].word must be a string`)
    const word = normalizeWord(obs.word)
    if (word === '') throw new Error(`observations[${i}].word must not be empty`)
    const fb = asRecord(obs.feedback, `observations[${i}].feedback`)
    claim(word)
    if (fb.kind !== 'rank') throw new Error(`observations[${i}].feedback.kind must be "rank"`)
    const rank = fb.rank
    if (typeof rank !== 'number' || !Number.isInteger(rank) || rank < 1)
      throw new Error(`observations[${i}].feedback.rank must be a whole number from 1`)
    return { word, feedback: { kind: 'rank', rank } }
  })

  const rejected = raw.rejected.map((word, i) => {
    if (typeof word !== 'string') throw new Error(`rejected[${i}] must be a string`)
    const norm = normalizeWord(word)
    claim(norm)
    return norm
  })

  return { schemaVersion: 1, providerId: raw.providerId, observations, rejected }
}
