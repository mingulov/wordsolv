import { newSemanticState, parseSemanticState, type Observation, type SemanticState } from '@wordsolv/semantic-core'
import { read, setAside, write, type SaveResult } from './storage'

const KEY = 'wordsolv.semantic.v1'
const PROVIDER_ID = 'contextno-ru'

/** What this window last read or wrote. Anything else in storage comes from another window. */
let base: string | null = null

const isNewer = (raw: string): boolean => {
  try {
    return JSON.parse(raw).schemaVersion > 1
  } catch {
    return false
  }
}

function parseStored(raw: string): SemanticState {
  const state = parseSemanticState(JSON.parse(raw))
  if (state.providerId !== PROVIDER_ID) throw new Error(`unknown provider "${state.providerId}"`)
  return state
}

export function loadSemanticSession(): SemanticState {
  base = read(KEY)
  if (!base || isNewer(base)) return newSemanticState(PROVIDER_ID)
  try {
    return parseStored(base)
  } catch {
    setAside(KEY, base)
    base = null
    return newSemanticState(PROVIDER_ID)
  }
}

/** The game that another window saved since this one last looked, or null. */
export function otherWindowsGame(): SemanticState | null {
  const now = read(KEY)
  return now === null || now === base || isNewer(now) ? null : loadSemanticSession()
}

export function saveSemanticSession(state: SemanticState): SaveResult<SemanticState> {
  const now = read(KEY)
  if (now !== null && isNewer(now)) return 'newer'
  const theirs = otherWindowsGame()
  if (theirs) return theirs
  base = JSON.stringify(state)
  return write(KEY, base)
}

/** Put back a downloaded game, unless there is one in progress. */
export function restoreSemanticSession(raw: string): void {
  const current = loadSemanticSession()
  if (current.observations.length + current.rejected.length > 0) return
  try {
    saveSemanticSession(parseStored(raw))
  } catch {
    /* damaged: nothing to put back */
  }
}

export interface Merged {
  state: SemanticState
  /** Words that were not in the game before. */
  added: number
  /** The paste was from another game and replaced this one. */
  replaced: boolean
}

const rankOf = (o: Observation): number => (o.feedback.kind === 'rank' ? o.feedback.rank : NaN)

/**
 * Add pasted words to the game; for words in both, the paste wins. Numbers never change within one game, so a paste
 * that mostly disagrees with the game (at least twice: one difference is a corrected typo) is from another game.
 */
export function mergePaste(current: SemanticState, pasted: SemanticState): Merged {
  const ranks = new Map(current.observations.map((o) => [o.word, rankOf(o)]))
  const shared = pasted.observations.filter((o) => ranks.has(o.word))
  const different = shared.filter((o) => ranks.get(o.word) !== rankOf(o)).length
  if (different >= 2 && different > shared.length - different)
    return { state: pasted, added: pasted.observations.length + pasted.rejected.length, replaced: true }

  const known = new Set([...ranks.keys(), ...current.rejected])
  const inPaste = new Set([...pasted.observations.map((o) => o.word), ...pasted.rejected])
  return {
    state: {
      ...current,
      observations: [...current.observations.filter((o) => !inPaste.has(o.word)), ...pasted.observations],
      rejected: [...current.rejected.filter((w) => !inPaste.has(w)), ...pasted.rejected],
    },
    added: [...inPaste].filter((w) => !known.has(w)).length,
    replaced: false,
  }
}
