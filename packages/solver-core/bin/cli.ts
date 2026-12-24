/** Shared by the command-line tools of all packages. */
import { renameSync, writeFileSync } from 'node:fs'
import { parseArgs, type ParseArgsConfig } from 'node:util'
import { MAX_BOARDS, WORD_LENGTHS, type Language } from '../src/types'

type Options = NonNullable<ParseArgsConfig['options']>

export function stop(message: string): never {
  console.error(`error: ${message}`)
  process.exit(1)
}

/**
 * Reads the command line. `--help` prints the usage. Anything that is not understood ends the tool with one clear line,
 * so it never runs, and never overwrites a file, with wrong options. `fileCount`: how many names of files must be given.
 */
export function readCommand<const O extends Options>(usage: string, options: O, fileCount = 0) {
  process.stdout.on('error', () => process.exit()) // the reader of a pipe has gone, as in `... | head`
  try {
    const { values, positionals } = parseArgs({
      options: { ...options, help: { type: 'boolean', short: 'h' } }, allowPositionals: true,
    } as { options: O & { help: { type: 'boolean'; short: 'h' } }; allowPositionals: true })
    if ((values as { help?: boolean }).help) {
      console.log(`usage: ${usage}`)
      process.exit(0)
    }
    if (positionals.length > fileCount) stop(`unexpected "${positionals[fileCount]}"\nusage: ${usage}`)
    if (positionals.length < fileCount) stop(`something is missing\nusage: ${usage}`)
    return { values, files: positionals }
  } catch (e) {
    return stop(`${e instanceof Error ? e.message : String(e)}\nusage: ${usage}`)
  }
}

export function whole(option: string, text: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  const n = Number(text)
  if (!/^\d+$/.test(text) || n < min || n > max)
    stop(`--${option} must be a whole number from ${min}${max === Number.MAX_SAFE_INTEGER ? '' : ` to ${max}`}, got "${text}"`)
  return n
}

export function oneOf<T extends string>(option: string, text: string, allowed: readonly T[]): T {
  if (!(allowed as readonly string[]).includes(text)) stop(`--${option} must be ${allowed.join(' or ')}, got "${text}"`)
  return text as T
}

/** The kind of game as three options. */
export const GAME_OPTIONS = {
  lang: { type: 'string', default: 'ru' }, len: { type: 'string', default: '5' }, boards: { type: 'string', default: '4' },
} as const

export interface Kind { lang: Language; len: number; boards: number }

export function gameKind(v: { lang: string; len: string; boards: string }): Kind {
  return {
    lang: oneOf('lang', v.lang, ['en', 'ru']),
    len: whole('len', v.len, WORD_LENGTHS[0], WORD_LENGTHS.at(-1)),
    boards: whole('boards', v.boards, 1, MAX_BOARDS),
  }
}

/** The kind of game in one word: `ru-5x4`. */
export function parseKind(option: string, text: string): Kind {
  const m = /^(en|ru)-(\d{1,2})x(\d{1,2})$/.exec(text)
  const boards = Number(m?.[3])
  const len = Number(m?.[2])
  if (!m || !(WORD_LENGTHS as readonly number[]).includes(len) || boards < 1 || boards > MAX_BOARDS) stop(`--${option} must look like ru-5x4 (en or ru, ${WORD_LENGTHS[0]}-${WORD_LENGTHS.at(-1)} letters, 1-${MAX_BOARDS} boards), got "${text}"`)
  return { lang: m[1] as Language, len, boards }
}

/** Write a file completely or not at all: a full disk or Ctrl+C must not leave half of it. */
export function replaceFile(path: string, data: string | Uint8Array): void {
  writeFileSync(`${path}.new`, data)
  renameSync(`${path}.new`, path)
}
