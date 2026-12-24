import { MAX_BOARDS, normalizeWord, WORD_LENGTHS, type Language } from '@wordsolv/solver-core'
import { read, write } from './storage'
import type { Settings } from './types'

const KEY = 'wordsolv:settings'

/** For `openings`, `refused` and `learned` of the settings. */
export const wordsKey = (game: { language: Language; wordLength: number }): string => `${game.language}-${game.wordLength}`

export function defaultSettings(): Settings {
  const ru = typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('ru')
  return { uiLang: ru ? 'ru' : 'en', theme: 'auto', glyphs: false, openings: { 'ru-5': ['терка', 'пилон', 'судья'] }, refused: {}, learned: {}, contextoRefused: [] }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const inRange = (v: unknown, from: number, to: number): boolean => Number.isInteger(v) && Number(v) >= from && Number(v) <= to

function validWords(value: unknown): Settings['openings'] {
  if (!isObject(value)) return {}
  const fits = ([key, words]: [string, unknown]): boolean => {
    const [language, length] = key.split('-')
    return Array.isArray(words) && words.every((w) => typeof w === 'string' && w.length === Number(length) && normalizeWord(language as Language, w) === w)
  }
  return Object.fromEntries(Object.entries(value).filter(fits)) as Settings['openings']
}

function validLast(value: unknown): Settings['last'] {
  if (!isObject(value)) return undefined
  const { language, wordLength, boardCount, maxGuesses, hard, oneByOne, practice } = value
  const ok = (language === 'ru' || language === 'en') && inRange(wordLength, WORD_LENGTHS[0], WORD_LENGTHS.at(-1)!) && inRange(boardCount, 1, MAX_BOARDS)
    && [hard, oneByOne, practice].every((v) => v === undefined || typeof v === 'boolean')
  return ok && (maxGuesses === undefined || inRange(maxGuesses, 1, 50)) ? (value as unknown as Settings['last']) : undefined
}

/** `defaults`: for everything that is missing or damaged. */
export function loadSettings(raw = read(KEY), defaults = defaultSettings()): Settings {
  let stored: unknown = null
  try {
    stored = JSON.parse(raw ?? 'null')
  } catch {
    /* damaged: use the defaults */
  }
  if (!isObject(stored)) return defaults
  const oneOf = <T,>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(value as T) ? (value as T) : fallback
  const settings: Settings = {
    ...stored, // keep what other versions of the app stored
    uiLang: oneOf(stored.uiLang, ['en', 'ru'], defaults.uiLang),
    theme: oneOf(stored.theme, ['auto', 'light', 'dark'], defaults.theme),
    glyphs: oneOf(stored.glyphs, [true, false], defaults.glyphs),
    openings: { ...defaults.openings, ...validWords(stored.openings) },
    refused: validWords(stored.refused),
    learned: validWords(stored.learned),
    contextoRefused: Array.isArray(stored.contextoRefused) ? stored.contextoRefused.filter((w) => typeof w === 'string') : [],
    last: validLast(stored.last),
  }
  if (!settings.last) delete settings.last
  return settings
}

export function saveSettings(settings: Settings): void {
  write(KEY, JSON.stringify(settings))
}

/** Settings from a downloaded file. Words that this device has learned since then stay. */
export function restoreSettings(raw: string): void {
  const mine = loadSettings()
  const theirs = loadSettings(raw, mine)
  const all = (a: string[] = [], b: string[] = []): string[] => [...new Set([...a, ...b])]
  const both = (list: 'refused' | 'learned'): Settings['openings'] =>
    Object.fromEntries(Object.keys({ ...mine[list], ...theirs[list] }).map((key) => [key, all(mine[list][key], theirs[list][key])]))
  saveSettings({ ...theirs, refused: both('refused'), learned: both('learned'), contextoRefused: all(mine.contextoRefused, theirs.contextoRefused) })
}
