import { defaultMaxGuesses, mulberry32, newGame, parseDictAsset, parseGameState, pickDistinct, serializeGameState } from '@wordsolv/solver-core'
import { MAX_GUESSES } from './gameReducer'
import { read, setAside, write, type SaveResult } from './storage'
import { dictUrlFor, type GameKind, type Session } from './types'

const KEY = 'wordsolv:sessions'

/** `Session` with the game itself as text. */
interface StoredSession extends Omit<Session, 'state'> {
  state: string
}

export interface Store {
  /** Newest first. */
  sessions: Session[]
  /** Saved games that only a newer version of the app can read. They are kept as they are. */
  newer: number
  /** Saved games that cannot be read. They are kept until the user deletes them. */
  damaged: number
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** The entries exactly as stored, or null if a newer version of the app wrote them in a different way. */
function readEntries(): unknown[] | null {
  const raw = read(KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (isObject(parsed)) {
      if (parsed.storageVersion === 1 && Array.isArray(parsed.sessions)) return parsed.sessions
      if (Number(parsed.storageVersion) > 1) return null
    }
  } catch {
    /* damaged */
  }
  setAside(KEY, raw)
  return []
}

function writeEntries(entries: unknown[]): 'ok' | 'failed' {
  return write(KEY, JSON.stringify({ storageVersion: 1, sessions: entries }))
}

const idOf = (entry: unknown): unknown => (isObject(entry) ? entry.id : undefined)

/** Checks one entry of the list. */
export function parseEntry(entry: unknown): Session | 'newer' | 'damaged' {
  try {
    if (!isObject(entry) || typeof entry.id !== 'string' || typeof entry.state !== 'string') return 'damaged'
    if (JSON.parse(entry.state).schemaVersion > 1) return 'newer'
    const { recheck, covered, uncoloured, answers, ...rest } = entry as unknown as StoredSession
    const state = parseGameState(rest.state)
    const played = state.guesses.length
    state.maxGuesses = Math.max(played, 1, Math.min(MAX_GUESSES, Math.round(state.maxGuesses)))
    const session: Session = { ...rest, name: String(rest.name), updatedAt: Number(rest.updatedAt) || 0, state }
    if (Number.isInteger(uncoloured) && uncoloured! > 0 && uncoloured! <= played) session.uncoloured = uncoloured
    if (isObject(recheck) && Object.values(recheck).every(Array.isArray)) session.recheck = recheck
    if (isObject(covered) && Object.values(covered).every(isObject)) session.covered = covered
    if (Array.isArray(answers) && answers.length === state.boardCount && answers.every((w) => typeof w === 'string' && w.length === state.wordLength)) session.answers = answers
    return session
  } catch {
    return 'damaged'
  }
}

export function loadStore(): Store {
  const parsed = readEntries()?.map(parseEntry)
  if (!parsed) return { sessions: [], newer: 1, damaged: 0 }
  return {
    sessions: parsed.filter((s) => typeof s === 'object').sort((a, b) => b.updatedAt - a.updatedAt),
    newer: parsed.filter((s) => s === 'newer').length,
    damaged: parsed.filter((s) => s === 'damaged').length,
  }
}

export function loadSessions(): Session[] {
  return loadStore().sessions
}

export function loadSession(id: string): Session | null {
  return loadSessions().find((s) => s.id === id) ?? null
}

/**
 * Save a game. `base` is the `updatedAt` of the copy this window last loaded or saved: if the stored game is a
 * different one, another window has saved it since, so it is returned instead of being overwritten.
 */
export function saveSession(session: Session, base?: number): SaveResult<Session> {
  const entries = readEntries()
  if (!entries) return 'newer'
  const stored = entries.find((e) => idOf(e) === session.id)
  if (stored !== undefined && base !== undefined) {
    const theirs = parseEntry(stored)
    if (typeof theirs === 'object' && theirs.updatedAt !== base) return theirs
  }
  const entry: StoredSession = { ...session, state: serializeGameState(session.state) }
  return writeEntries([entry, ...entries.filter((e) => idOf(e) !== session.id)])
}

export function deleteSession(id: string): void {
  const entries = readEntries()
  if (entries) writeEntries(entries.filter((e) => idOf(e) !== id))
}

export function deleteDamaged(): void {
  const entries = readEntries()
  if (entries) writeEntries(entries.filter((e) => parseEntry(e) !== 'damaged'))
}

/** Add the games of a downloaded list that are missing here or older here. Returns how many. */
export function addMissing(list: string): number {
  const entries: unknown = (JSON.parse(list) as { sessions?: unknown }).sessions
  const mine = new Map(loadSessions().map((s) => [s.id, s.updatedAt]))
  const missing = (Array.isArray(entries) ? entries : []).map(parseEntry).filter((s) => typeof s === 'object' && s.updatedAt > (mine.get(s.id) ?? -1))
  return missing.filter((s) => saveSession(s as Session) === 'ok').length
}

/** `randomUUID` exists only over https, and a development server is opened on a phone over http. */
export function newId(): string {
  return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Boards that open one after another are harder: the games of this kind allow one guess more. */
export const usualGuesses = ({ boardCount, oneByOne }: Pick<GameKind, 'boardCount' | 'oneByOne'>): number =>
  defaultMaxGuesses(boardCount) + (oneByOne && boardCount > 1 ? 1 : 0)

/** `answers`: only for a practice game. */
export function newSession(kind: GameKind, answers?: string[]): Session {
  const { language, wordLength, boardCount } = kind
  const state = newGame(language, wordLength, boardCount, kind.maxGuesses ?? usualGuesses(kind), kind.hard)
  if (kind.oneByOne && boardCount > 1) state.open = 1
  return {
    id: newId(),
    name: `${language.toUpperCase()} ${wordLength}×${boardCount} — ${new Date().toLocaleDateString()}`,
    state,
    updatedAt: Date.now(),
    ...(answers && { answers }),
  }
}

/** Words for a practice game: only frequent ones, because nobody enjoys guessing rare words. */
async function chooseAnswers(kind: GameKind): Promise<string[]> {
  const res = await fetch(dictUrlFor(kind))
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const dict = parseDictAsset(await res.text())
  const [seed] = crypto.getRandomValues(new Uint32Array(1))
  return pickDistinct(mulberry32(seed), kind.boardCount, Math.min(1500, dict.t1Count)).map((i) => dict.words[i])
}

/** `onFail`: a practice game cannot start without its dictionary. */
export function startGame(kind: GameKind, onStart: (session: Session) => void, onFail: () => void): void {
  if (kind.practice) chooseAnswers(kind).then((answers) => onStart(newSession(kind, answers)), onFail)
  else onStart(newSession(kind))
}
