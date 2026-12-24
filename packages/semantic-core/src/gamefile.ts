import { parseRank, parseSemanticState, parseWord, type Observation, type SemanticState } from './types'

export interface ParsedPaste {
  state: SemanticState
  /** Lines that were left out, as "<line number>: <text>". */
  ignored: string[]
}

const REJECTED_MARKERS = /^(—|-|\?|не найдено|unknown|not found)$/i
/** The page's counter of guesses ("4 попыток"). Not a guess: the game accepts only the form "попытка". */
const COUNTER = /^(попыток|попытки)$/

/**
 * Reads what the user copied from the game's page, or our own export. A page holds much more than guesses, so a line that
 * makes no sense is only left out; the caller decides what to say when nothing was found. Only an unusable JSON throws.
 */
export function parsePaste(text: string, providerId: string): ParsedPaste {
  const trimmed = text.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch (e) {
      throw new Error(`invalid JSON: ${e instanceof Error ? e.message : String(e)}`)
    }
    const state = parseSemanticState(parsed)
    if (state.providerId !== providerId) throw new Error(`this game was saved for "${state.providerId}", not for "${providerId}"`)
    return { state, ignored: [] }
  }

  const ranks = new Map<string, number>()
  const rejected = new Set<string>()
  const ignored: string[] = []
  /** Phones copy the word and its number as two lines: a word waits here for the number. */
  let pending: { word: string; line: string } | null = null
  const dropPending = (): void => {
    if (pending) ignored.push(pending.line)
    pending = null
  }
  const known = (word: string): boolean => ranks.has(word) || rejected.has(word)
  /** Pages repeat the newest guess above the list, so the same word with the same number is no problem. */
  const add = (word: string, rank: number, line: string): void => {
    if (!known(word)) ranks.set(word, rank)
    else if (ranks.get(word) !== rank) ignored.push(line)
  }

  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim()
    const at = `${i + 1}: ${raw}`
    // "#" starts a note. The page also has it in its title ("Игра #30"); one word is left then, and that is no guess.
    const line = raw.split('#')[0].trim()
    if (raw === '') continue
    if (line === '' || (line !== raw && !/\s/.test(line))) {
      dropPending()
      continue
    }
    // A label ("Попыток:") and its value on the next line.
    if (line.endsWith(':')) {
      dropPending()
      i++
      continue
    }

    const tokens = line.replace(/[:№]/g, ' ').trim().split(/\s+/)
    const number = parseRank(tokens.join(' '))
    if (number !== null) {
      if (pending) add(pending.word, number, `${pending.line} ${raw}`)
      else ignored.push(at)
      pending = null
      continue
    }
    dropPending()
    if (tokens.length === 1) {
      const word = parseWord(tokens[0])
      if (word) pending = { word, line: at }
      continue // emoji and other signs of the page are not worth a mention
    }

    const numberFirst = /^\d/.test(tokens[0])
    const word = parseWord(numberFirst ? tokens.at(-1)! : tokens[0])
    const rest = numberFirst ? tokens.slice(0, -1) : tokens.slice(1)
    const rank = parseRank(rest.join(' '))
    if (!word || COUNTER.test(word)) ignored.push(at)
    else if (REJECTED_MARKERS.test(rest.join(' '))) {
      if (known(word)) ignored.push(at)
      else rejected.add(word)
    } else if (rank !== null) add(word, rank, at)
    else ignored.push(at)
  }
  dropPending()

  const observations = [...ranks].map(([word, rank]): Observation => ({ word, feedback: { kind: 'rank', rank } }))
  return { state: { schemaVersion: 1, providerId, observations, rejected: [...rejected] }, ignored }
}

export function serializeState(state: SemanticState): string {
  // The line-oriented text grammar can only express integer ranks. If any observation
  // carries similarity feedback (fractional scores), fall back to JSON — which
  // `parsePaste` round-trips through `parseSemanticState` — rather than lossily
  // coercing it into the "word rank" text form.
  const allRanks = state.observations.every((o) => o.feedback.kind === 'rank')
  if (!allRanks) return JSON.stringify(state)

  const lines = state.observations.map((o) =>
    o.feedback.kind === 'rank' ? `${o.word} ${o.feedback.rank}` : `${o.word} ${o.feedback.score}`,
  )
  for (const word of state.rejected) lines.push(`${word} не найдено`)
  return lines.join('\n') + '\n'
}
