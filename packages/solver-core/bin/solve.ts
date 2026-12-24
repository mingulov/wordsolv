/** Advice for a game that is written down in a text file. From the main folder: npm run solve -- game.txt */
import { existsSync, readFileSync, realpathSync, watchFile } from 'node:fs'
import { join } from 'node:path'
import { dictHashOf, parseMove0, type OpeningBook } from '../src/book'
import { parseDictAsset, type Dictionary } from '../src/dictionary'
import { findContradictions, gameFileTemplate, hasGuessLines, parseGameFile, splitGames, unknownWords } from '../src/gamefile'
import { allGreen } from '../src/pattern'
import { suggest } from '../src/solver'
import { defaultOptions, openPart, type Language } from '../src/types'
import { rateGuesses } from '../src/rate'
import { suggestRepairs } from '../src/repair'
import { parseKind, readCommand, replaceFile, stop, whole } from './cli'

const USAGE = `solve <game-file> [--init <lang>-<len>x<boards>] [--write] [--watch [--delay <seconds>]] [--colorblind] [--ascii]
  solve game.txt                  print advice for the game in this file ("-" reads standard input);
                                  a file can hold several games, with a line of === between them
  solve game.txt --init ru-5x4    write a new, empty game file (or --init en-5x1, ...)
  solve game.txt --watch          print the advice again after every save
                 --delay 2        ... when the file has not changed for 2 seconds
  solve game.txt --write          also put the advice at the end of the file, in lines that begin with ${'"#>"'}
  --colorblind                    orange and blue instead of green and yellow
  --ascii                         no special signs, for old Windows terminals (there it is the default)`

const { values, files } = readCommand(USAGE, {
  init: { type: 'string' }, watch: { type: 'boolean' }, delay: { type: 'string' }, write: { type: 'boolean' },
  colorblind: { type: 'boolean' }, ascii: { type: 'boolean' },
}, 1)
const watch = values.watch ?? false
const [file] = files
const delay = values.delay === undefined ? 0 : whole('delay', values.delay, 0, 3600)
if (values.delay !== undefined && !watch) stop('--delay needs --watch')
if (file === '-' && (values.write || watch)) stop(`${values.write ? '--write' : '--watch'} needs a file, not standard input`)

// Colours only for a person at a terminal: files and pipes get the signs of the game file.
const NO_COLOR = 'NO_COLOR' in process.env || !(process.stdout.isTTY || process.env.FORCE_COLOR)
const paint = (code: string) => (s: string): string => (NO_COLOR ? s : `\x1b[${code}m${s}\x1b[0m`)
const C = {
  green: paint(values.colorblind ? '48;5;208;30' : '42;30'),
  yellow: paint(values.colorblind ? '48;5;75;30' : '43;30'),
  gray: paint('100;37'),
  bold: paint('1'),
}
const SYM = ['-', '*', '+'] // gray, yellow, green — the file format's own symbols

// The console of older Windows versions has no fonts for these signs; the newer terminals name themselves.
const ascii = values.ascii ?? (process.platform === 'win32' && !process.env.WT_SESSION && !process.env.TERM_PROGRAM)
const PLAIN: Record<string, string> = { '→': '->', '—': '-', '…': '...', ' ✓': '', ' 🎉': '', '⚠ ': '' }
const signs = (s: string): string => (ascii ? s.replace(/→|—|…| ✓| 🎉|⚠ /gu, (sign) => PLAIN[sign]) : s)

/** What belongs into the file with --write. */
let advice: string[] = []
const show = (line: string): void => console.log(signs(line))
const say = (line: string): void => {
  show(line)
  advice.push(...signs(line).replace(/\x1b\[[\d;]*m/g, '').split('\n'))
}

if (values.init !== undefined) {
  const { lang, len, boards } = parseKind('init', values.init)
  try {
    if (existsSync(file) && hasGuessLines(readFileSync(file, 'utf8'))) throw new Error(`${file} already contains guesses`)
    replaceFile(file, gameFileTemplate(lang, len, boards))
  } catch (e) {
    console.error(`error: --init did not write anything: ${e instanceof Error ? e.message : String(e)}`)
    process.exit(1)
  }
  console.log(`wrote a new game file: ${file}`)
  if (!watch) process.exit(0)
}

const dictCache = new Map<string, Dictionary>()
const bookCache = new Map<string, OpeningBook | null>()

function loadDict(lang: Language, len: number): Dictionary {
  const key = `${lang}-${len}`
  let d = dictCache.get(key)
  if (!d) {
    d = parseDictAsset(readFileSync(join(import.meta.dirname, '..', 'dict', 'assets', `${key}.txt`), 'utf8'))
    dictCache.set(key, d)
  }
  return d
}

/** Reads `<key>.m0.bin` next to the dictionary. Missing or stale files degrade to live scoring. */
function loadBook(key: string, dict: Dictionary): OpeningBook | null {
  if (bookCache.has(key)) return bookCache.get(key) ?? null
  let book: OpeningBook | null = null
  try {
    const raw = readFileSync(join(import.meta.dirname, '..', 'dict', 'assets', `${key}.m0.bin`))
    const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer
    const move0 = parseMove0(buf, dict)
    if (move0) book = { dictHash: dictHashOf(dict), move0 }
  } catch {
    book = null
  }
  bookCache.set(key, book)
  return book
}

/** The guess word colored per one board's pattern (plus plain symbols under NO_COLOR). */
function renderCell(word: string, pattern: number): string {
  let p = pattern
  let colored = ''
  let syms = ''
  for (let i = 0; i < word.length; i++) {
    const code = p % 3
    p = Math.floor(p / 3)
    syms += SYM[code]
    colored += code === 2 ? C.green(word[i]) : code === 1 ? C.yellow(word[i]) : C.gray(word[i])
  }
  return NO_COLOR ? `${word}(${syms})` : colored
}

/** False if the game contradicts itself. */
function run(text: string): boolean {
  const { state: game, guessLines, warnings } = parseGameFile(text)
  const state = openPart(game)
  const dict = loadDict(state.language, state.wordLength)
  const key = `${state.language}-${state.wordLength}`
  const opts = defaultOptions()
  const book = loadBook(key, dict)
  const result = suggest(state, dict, opts, book)

  for (let g = 0; g < state.guesses.length; g++) {
    const cells = state.boards.map((b) => renderCell(state.guesses[g], b.feedback[g]))
    show(`  ${String(g + 1).padStart(2)}. ${cells.join('   ')}`)
  }
  const left = game.maxGuesses - state.guesses.length
  say(`\nguesses: ${state.guesses.length} of ${game.maxGuesses} used`)
  for (const w of warnings) say(`warning: ${w}`)
  for (const w of unknownWords(state, dict))
    say(`warning: "${w}" is not in the ${state.language}-${state.wordLength} dictionary`)

  const contradictions = findContradictions(state, dict)
  const repairs = contradictions.length > 0 ? suggestRepairs(state, dict) : []
  result.boards.forEach((b, i) => {
    if (b.solvedWord !== null) {
      const guessNum = state.boards[i].feedback.indexOf(allGreen(state.wordLength)) + 1
      say(`board ${i + 1}: solved ✓ ${b.solvedWord} (guess ${guessNum})`)
      if (!dict.index.has(b.solvedWord))
        say(`warning: board ${i + 1} solved by "${b.solvedWord}" which is not in the dictionary — double-check that row`)
    } else if (b.candidatesLeft === 0) {
      const c = contradictions.find((x) => x.board === i)
      const at = c ? ` — first conflict at guess ${c.guessIndex + 1} ("${state.guesses[c.guessIndex]}", line ${guessLines[c.guessIndex]})` : ''
      say(C.bold(`board ${i + 1}: CONTRADICTION, no word matches${at} — check that row's colors`))
      for (const r of repairs.filter((x) => x.board === i).slice(0, 3))
        say(
          `  fix? guess ${r.guessIndex + 1} "${state.guesses[r.guessIndex]}" letter ${r.pos + 1}` +
          ` ('${state.guesses[r.guessIndex][r.pos]}'): ${SYM[r.from]} → ${SYM[r.to]}  (${r.candidatesAfter} candidate(s))`,
        )
    } else {
      const tier = b.tier === 2 ? ' (widened to broad dictionary)' : ''
      const list = b.candidatesLeft <= 20 ? `: ${b.candidates.join(', ')}` : ''
      say(`board ${i + 1}: ${b.candidatesLeft} candidate(s)${tier}${list}`)
    }
  })

  const ratings = rateGuesses(state, dict, opts, book)
  if (ratings.length > 0) {
    show(`\n${C.bold('your guesses')}:`)
    ratings.forEach((r, i) => {
      const best = r.bestFrom !== 'entropy' ? `${r.bestFrom}: ${r.bestWord}` : `best: ${r.bestWord} ${r.bestScore!.toFixed(1)}`
      show(
        `  ${String(i + 1).padStart(2)}. ${r.word}  ${r.score.toFixed(1)}  (${best})` +
        `  candidates ${r.candidatesBefore} → ${r.candidatesAfter}`,
      )
    })
  }

  const unsolved = result.boards.filter((b) => b.solvedWord === null).length
  if (unsolved === 0 && state.boardCount < game.boardCount) {
    say(C.bold(`\nboard ${state.boardCount} is solved: write "open ${state.boardCount + 1}" in the file and add the colors of the next board`))
    return true
  }
  if (unsolved === 0) {
    say(C.bold(`\nsolved all ${state.boardCount} board(s) in ${state.guesses.length} guesses 🎉`))
    return true
  }
  if (left <= 0) {
    say(C.bold(`\ngame over — out of guesses with ${unsolved} unsolved board(s)`))
    result.boards.forEach((b, i) => {
      if (b.solvedWord !== null) return
      const shown = b.candidates.slice(0, 50)
      const more = b.candidates.length > shown.length ? ` … and ${b.candidates.length - shown.length} more` : ''
      say(`board ${i + 1}: ${shown.join(', ')}${more}`)
    })
    return true
  }
  if (contradictions.length === unsolved) return false // advice needs at least one board that makes sense
  if (left === 1) say(C.bold('⚠ LAST GUESS — prefer a word that can win a board'))
  say(`\n${C.bold('best next guesses')}:`)
  result.suggestions.forEach((s, i) => {
    const badge = s.isCandidateFor.length
      ? `  answer? ${s.isCandidateFor.length > 1 ? 'boards' : 'board'} ${s.isCandidateFor.map((x) => x + 1).join(',')}`
      : ''
    const scoreTxt = s.source === 'opener' ? s.source : `${s.score.toFixed(2)} (${s.source})`
    say(`  ${String(i + 1).padStart(2)}. ${s.word}  ${scoreTxt}${badge}`)
  })
  return contradictions.length === 0
}

const ADVICE = '#> '

/** The text of the file without our advice. */
const withoutAdvice = (text: string): string => text.split('\n').filter((line) => !line.startsWith(ADVICE.trim())).join('\n')

function write(original: string, text: string): void {
  const path = realpathSync(file)
  const eol = original.includes('\r\n') ? '\r\n' : '\n'
  const lines = advice.join('\n').trim().split('\n').map((line) => `${ADVICE}${line}`.trimEnd())
  const next = [text.trimEnd(), '', ...lines, ''].join(eol)
  // Somebody may have saved the file in the meantime: then this advice is out of date.
  if (next !== original && readFileSync(path, 'utf8') === original) replaceFile(path, next)
}

/** The file, without advice, that was answered last. */
let answered: string | null = null

function answer(): void {
  let ok = true
  const fail = (e: unknown, where = ''): void => {
    ok = false
    const err = e as NodeJS.ErrnoException
    const hint = err.code === 'ENOENT' ? '\ncreate it first, for example: npm run solve -- <file> --init ru-5x4' : ''
    const message = `error: ${where}${err instanceof Error ? err.message : String(e)}${hint}`
    console.error(signs(message))
    advice.push(...signs(message).split('\n'))
  }
  advice = []
  answered = null
  try {
    const original = readFileSync(file === '-' ? 0 : file, 'utf8')
    answered = values.write ? withoutAdvice(original) : original
    const games = splitGames(answered)
    games.forEach((text, i) => {
      if (games.length > 1) say(C.bold(`${i > 0 ? '\n' : ''}== game ${i + 1} ==`))
      try {
        ok = run(text) && ok
      } catch (e) {
        fail(e, games.length > 1 ? `game ${i + 1}: ` : '')
      }
    })
    if (values.write && !original.includes('\uFFFD')) write(original, answered) // else it is no UTF-8 and would be damaged
  } catch (e) {
    fail(e)
  }
  if (watch) console.log(`\nwatching ${file} ${signs('—')} edit & save to re-solve (Ctrl-C to stop)`)
  else process.exitCode = ok ? 0 : 1
}

function changed(): void {
  try {
    if (values.write && withoutAdvice(readFileSync(file, 'utf8')).trimEnd() === answered?.trimEnd()) return // it was us
  } catch {
    /* gone: `answer` says so */
  }
  if (!NO_COLOR) process.stdout.write('\x1b[2J\x1b[H')
  answer()
}

answer()
if (watch) {
  let timer: NodeJS.Timeout | undefined
  watchFile(file, { interval: 1000 }, () => {
    clearTimeout(timer)
    timer = setTimeout(changed, delay * 1000)
  })
}
