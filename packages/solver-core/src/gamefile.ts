import { boardView, normalizeWord, type Dictionary } from './dictionary'
import { allGreen, scoreGuess, type Pattern } from './pattern'
import { defaultMaxGuesses, MAX_BOARDS, newGame, solvedWordOf, WORD_LENGTHS, type GameState, type Language } from './types'

export interface ParsedGameFile {
  state: GameState
  /** 1-based file line of each guess, for user-facing messages. */
  guessLines: number[]
  warnings: string[]
}

const PROBLEMS = {
  headers: 'lang, len and boards headers are required before guesses',
  late: 'header "{name}" must come before the first guess (a file holds one game)',
  value: '{name} must be {allowed}, got "{value}"',
  newer: 'this file was written by a newer version',
  encoding: 'this is not UTF-8 text; save the file as UTF-8',
  alphabet: '"{word}" has characters outside the {lang} alphabet',
  letters: '"{word}" has {n} letters, expected {m}',
  groups: 'expected {m} color group(s), got {n}',
  size: 'board {board}: group "{group}" has {n} symbols, expected {m}',
  symbol: 'board {board}: invalid symbol "{symbol}" (use + * - or a lone . for a solved board)',
  unsolved: 'board {board}: "." used but that board is not solved yet',
  max: 'guess {n} exceeds max {m}',
} as const

export type GameFileProblem = keyof typeof PROBLEMS

/** What is wrong with a game file, with the parts that an app needs to say it in another language. */
export class GameFileError extends Error {
  constructor(
    readonly code: GameFileProblem,
    /** 1-based; null if the whole file is meant. */
    readonly line: number | null,
    readonly values: Record<string, string | number> = {},
  ) {
    const text = PROBLEMS[code].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]))
    super(line === null ? `no game found: ${text}` : `line ${line}: ${text}`)
  }
}

/** The only format so far. Files don't name it; a later one has to begin with `format 2`. */
const FORMAT = 1
const HEADERS: Record<string, string> = {
  lang: 'en or ru', len: `${WORD_LENGTHS[0]}..${WORD_LENGTHS.at(-1)}`, boards: `1..${MAX_BOARDS}`, max: 'a positive integer', format: 'a number', hard: 'yes or no', open: 'the number of open boards', mode: 'deep or lite',
}
const SYMBOLS: Record<string, number> = {
  '+': 2, g: 2, '2': 2, '🟩': 2, '🟧': 2,
  '*': 1, y: 1, '1': 1, '🟨': 1, '🟦': 1,
  '-': 0, x: 0, '0': 0, '−': 0, '–': 0, '⬜': 0, '⬛': 0,
}

/** The signs of a color group. Phones turn two hyphens into a dash and add invisible marks to squares. */
function signsOf(group: string, len: number): string[] {
  const signs = [...group.replace(/\uFE0F/g, '').toLowerCase()]
  return signs.flatMap((s) => (s !== '—' ? [s] : signs.length === len ? ['-'] : ['-', '-']))
}

/** The words of a line without its comment. */
function tokensOf(line: string): string[] {
  const text = line.split('#')[0].trim()
  return text === '' ? [] : text.split(/\s+/)
}

/**
 * Names of headers are also words: "mode" and "boards" can be guesses. A guess is followed by one color group per board, and
 * no header value looks like one (`len` signs), so only the two-word lines need a closer look. `len` is 0 until it is known;
 * no guess can come before that.
 */
function isHeaderLine(tokens: string[], len: number): boolean {
  if (!(tokens[0].toLowerCase() in HEADERS) || tokens.length > 2) return false
  if (tokens.length === 1 || len === 0) return true
  const signs = signsOf(tokens[1], len)
  return tokens[1] !== '.' && !(signs.length === len && signs.every((s) => s in SYMBOLS))
}

/** True if the text contains at least one guess line (a non-header, non-comment content line). */
export function hasGuessLines(text: string): boolean {
  let len = 0
  for (const line of text.split('\n')) {
    const tokens = tokensOf(line)
    if (tokens.length === 0) continue
    if (!isHeaderLine(tokens, len)) return true
    if (tokens[0].toLowerCase() === 'len') len = Number(tokens[1]) || 0
  }
  return false
}

/**
 * The games of a file, with a line of `===` between them. Every text begins with empty lines for all that stands above it,
 * so its line numbers are those of the file.
 */
export function splitGames(text: string): string[] {
  const games = ['']
  for (const line of text.split('\n')) {
    if (/^={3,}\s*$/.test(line)) games.push(`${games.at(-1)!.replace(/[^\n]/g, '')}\n`)
    else games[games.length - 1] += `${line}\n`
  }
  return games
}

export function parseGameFile(text: string): ParsedGameFile {
  let lang: Language | null = null
  let len = 0
  let boards = 0
  let max: number | undefined
  let hard = false
  let open: number | undefined
  let openLine = 0
  let state: GameState | null = null
  const guessLines: number[] = []
  const warnings: string[] = []
  const start = (language: Language): GameState => {
    if (hard && boards > 1) warnings.push('hard mode is only for one board; ignored')
    if (open && open > boards) throw new GameFileError('value', openLine, { name: 'open', allowed: HEADERS.open, value: open })
    return { ...newGame(language, len, boards, max, hard), ...(open && { open }) }
  }

  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const tokens = tokensOf(lines[i])
    if (tokens.length === 0) continue
    const fail = (code: GameFileProblem, values?: Record<string, string | number>): never => {
      throw new GameFileError(code, i + 1, values)
    }
    if (lines[i].includes('\uFFFD')) fail('encoding')

    if (isHeaderLine(tokens, len)) {
      const name = tokens[0].toLowerCase()
      const value = (tokens[1] ?? '').toLowerCase()
      const n = /^\d+$/.test(value) ? Number(value) : 0
      const need = (ok: boolean): void => {
        if (!ok) fail('value', { name, allowed: HEADERS[name], value })
      }
      if (state !== null) fail('late', { name })
      if (name === 'lang') {
        need(value === 'en' || value === 'ru')
        lang = value as Language
      } else if (name === 'len') {
        need((WORD_LENGTHS as readonly number[]).includes(n))
        len = n
      } else if (name === 'boards') {
        need(n >= 1 && n <= MAX_BOARDS)
        boards = n
      } else if (name === 'max') {
        need(n >= 1)
        max = n
      } else if (name === 'hard') {
        need(value === 'yes' || value === 'no')
        hard = value === 'yes'
      } else if (name === 'open') {
        need(n >= 1)
        open = n
        openLine = i + 1
      } else if (name === 'format') {
        need(n >= 1)
        if (n > FORMAT) fail('newer')
      } else {
        need(value === 'deep' || value === 'lite') // no effect: older files name one of two solver modes
      }
      continue
    }

    if (state === null) {
      if (!lang || !len || !boards) return fail('headers')
      state = start(lang)
    }

    if (state.guesses.length >= state.maxGuesses) fail('max', { n: state.guesses.length + 1, m: state.maxGuesses })
    const [rawWord, ...groups] = tokens
    const word = normalizeWord(state.language, rawWord)
    if (word === null) return fail('alphabet', { word: rawWord, lang: state.language })
    if (word.length !== state.wordLength) fail('letters', { word: rawWord, n: word.length, m: state.wordLength })
    const shown = state.open ?? state.boardCount
    if (groups.length !== shown) fail('groups', { n: groups.length, m: shown })

    const patterns = groups.map((group, b): Pattern => {
      const board = b + 1
      const solved = solvedWordOf(state!, b)
      const computed = solved === null ? null : scoreGuess(word, solved)
      if (group === '.') return computed ?? fail('unsolved', { board })
      const signs = signsOf(group, state!.wordLength)
      if (signs.length !== state!.wordLength) fail('size', { board, group, n: signs.length, m: state!.wordLength })
      const pattern = signs.reduceRight((p, symbol) => p * 3 + (SYMBOLS[symbol] ?? fail('symbol', { board, symbol })), 0)
      if (computed !== null && computed !== pattern)
        warnings.push(
          `line ${i + 1}: board ${board} was already solved ("${solved}") — given colors disagree with the computed ones; using computed`,
        )
      return computed ?? pattern
    })
    state.guesses.push(word)
    guessLines.push(i + 1)
    state.boards.forEach((b, i) => b.feedback.push(patterns[i] ?? 0))
  }

  if (state === null) {
    if (!lang || !len || !boards) throw new GameFileError('headers', null)
    state = start(lang)
  }
  return { state, guessLines, warnings }
}

export function gameFileTemplate(lang: Language, len: number, boards: number): string {
  const gray = '-'.repeat(len)
  const example = Array.from({ length: boards }, () => gray).join(' ')
  return [
    '# wordsolv game file — edit, save, then run: npm run solve -- <this file>',
    '# One line per guess: the word, then one color group per board, e.g.:',
    `#   <word> ${example}`,
    '# Symbols: + correct place | * in word, wrong place | - not in word',
    '#          . alone instead of a group = board already solved (skip it)',
    `lang ${lang}`,
    `len ${len}`,
    `boards ${boards}`,
    '',
  ].join('\n')
}

/** Unique guesses absent from the dictionary, first-seen order (warn-level: real games' lists differ from ours). */
export function unknownWords(state: GameState, dict: Dictionary): string[] {
  const seen = new Set<string>()
  for (const w of state.guesses) {
    if (!dict.index.has(w)) seen.add(w)
  }
  return [...seen]
}

/**
 * For each unsolved board whose candidate set is empty even after T2 widening,
 * the first guess index at which it became empty (incremental prefix replay).
 */
export function findContradictions(
  state: GameState,
  dict: Dictionary,
): { board: number; guessIndex: number }[] {
  const out: { board: number; guessIndex: number }[] = []
  for (let b = 0; b < state.boardCount; b++) {
    if (solvedWordOf(state, b) !== null) continue
    const fb = state.boards[b].feedback
    if (boardView(dict, state.guesses, fb).candidates.length > 0) continue
    for (let k = 1; k <= state.guesses.length; k++) {
      if (boardView(dict, state.guesses.slice(0, k), fb.slice(0, k)).candidates.length === 0) {
        out.push({ board: b, guessIndex: k - 1 })
        break
      }
    }
  }
  return out
}

const SYM_OUT = ['-', '*', '+'] // gray, yellow, green

/**
 * Inverse of parseGameFile. Rows after a board's solving row serialize as '.'
 * (parseGameFile backfills them identically, so round-trip is exact for any
 * state whose post-solve rows are true scores against the solution — which
 * is every state this codebase produces).
 */
export function serializeGameFile(state: GameState): string {
  const lines: string[] = [
    '# wordsolv game file',
    `lang ${state.language}`,
    `len ${state.wordLength}`,
    `boards ${state.boardCount}`,
  ]
  if (state.maxGuesses !== defaultMaxGuesses(state.boardCount)) lines.push(`max ${state.maxGuesses}`)
  if (state.hard) lines.push('hard yes')
  if (state.open) lines.push(`open ${state.open}`)
  lines.push('')
  const done = allGreen(state.wordLength)
  const boards = state.boards.slice(0, state.open)
  const solveRow = boards.map((b) => b.feedback.indexOf(done))
  for (let g = 0; g < state.guesses.length; g++) {
    const groups = boards.map((b, bi) => {
      if (solveRow[bi] !== -1 && g > solveRow[bi]) return '.'
      let p = b.feedback[g]
      let out = ''
      for (let i = 0; i < state.wordLength; i++) {
        out += SYM_OUT[p % 3]
        p = Math.floor(p / 3)
      }
      return out
    })
    lines.push(`${state.guesses[g]} ${groups.join(' ')}`)
  }
  return lines.join('\n') + '\n'
}
