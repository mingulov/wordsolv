import { allGreen, scoreGuess, type Language, type Pattern } from '@wordsolv/solver-core'
import { hueOf, meaningsOf } from './colours'
import { classify, glyphOf, type Letters } from './letters'
import { assemble, findSquares, pageColor, type Grid, type Raster } from './tiles'

/** What is needed to read one language. */
export interface Lexicon { language: Language; letters: Letters; /** all words of the length in the picture */ words: readonly string[] }

export interface ReadWord {
  word: string
  /** False if the letters were hard to read, or the word is not in our dictionary. */
  sure: boolean
}
export interface ReadResult {
  language: Language
  wordLength: number
  words: ReadWord[]
  /** boards[b][row]: a solved board has fewer rows than there are words */
  boards: Pattern[][]
  /** False if the colours could mean something else, or no known word fits them on some board. */
  coloursSure: boolean
  /** How well the letters fit, per tile: 0 is perfect. */
  score: number
}

/** Pictures with a lower score are read once more with other settings. */
const GOOD = -0.35
/** Log-probability: the word must beat the next one by this, and must not fit the letters worse than any other letters by more. */
const CLEAR = 3

/** Words and colours in a picture of a Wordle-like game, or null if there is no game in it. */
export async function readScreenshot(img: Raster, lexiconsFor: (wordLength: number) => Promise<Lexicon[]>): Promise<ReadResult | null> {
  const page = pageColor(img)
  let best: ReadResult | null = null
  // One pass normally settles it; the others are for low contrast and strong compression.
  for (const tol of [20, 10, 34]) {
    const grid = assemble(img, findSquares(img, tol, page), page, tol)
    const result = grid && readGrid(img, grid, await lexiconsFor(grid.wordLength))
    if (result && (!best || result.score > best.score + 0.2)) best = result
    if (best && best.score > GOOD) break
  }
  return best
}

function readGrid(img: Raster, { boards, wordLength }: Grid, lexicons: Lexicon[]): ReadResult | null {
  const hues = boards.map((b) => b.map((row) => row.map(hueOf)))
  const glyphs = boards.map((b) => b.map((row) => row.map((t) => glyphOf(img, t))))
  let best: ReadResult | null = null
  let words: readonly string[] = []
  for (const lexicon of lexicons) {
    const read = readWords(glyphs, wordLength, lexicon)
    if (best && read.score <= best.score) continue
    best = { language: lexicon.language, wordLength, boards: [], coloursSure: false, ...read }
    words = lexicon.words
  }
  if (!best) return null
  const guesses = best.words.map((w) => w.word)
  const options = meaningsOf(new Set(hues.flat(2))).map((meaning) =>
    hues.map((b) => b.map((row) => row.reduce((p, hue, i) => p + meaning[hue] * 3 ** i, 0))))
  // Take the meaning that leaves a word for the most boards.
  const possible = (bs: Pattern[][]): number => bs.filter((rows) => words.some((w) => rows.every((p, r) => scoreGuess(guesses[r], w) === p))).length
  const counts = options.map(possible), most = Math.max(...counts)
  best.boards = options[counts.indexOf(most)]
  best.coloursSure = most === boards.length && counts.filter((n) => n === most).length === 1
  return best
}

function readWords(glyphs: Float32Array[][][], wordLength: number, { letters, words }: Lexicon): Pick<ReadResult, 'words' | 'score'> {
  const classOf = new Map([...letters.classes].map((c, i) => [c, i]))
  const out: ReadWord[] = []
  let total = 0, tiles = 0
  for (let r = 0; r < Math.max(...glyphs.map((b) => b.length)); r++) {
    // The same word is on every board that still has this row: add up the evidence.
    const shown = glyphs.filter((b) => b[r])
    const evidence = Array.from({ length: wordLength }, () => new Float32Array(letters.classes.length))
    for (const b of shown) b[r].forEach((g, p) => classify(letters, g).forEach((v, c) => { evidence[p][c] += Math.max(v, -9) }))
    const top = evidence.map((e) => e.indexOf(Math.max(...e)))
    const raw = top.map((c) => letters.classes[c]).join('')
    const rawScore = top.reduce((s, c, p) => s + evidence[p][c], 0)
    let word = '', first = -Infinity, second = -Infinity
    for (const w of words) {
      let s = 0
      for (let p = 0; p < wordLength; p++) s += evidence[p][classOf.get(w[p])!]
      if (s > first) { second = first; first = s; word = w } else if (s > second) second = s
    }
    // A word from the dictionary is preferred, unless the letters clearly say something else.
    const known = first >= rawScore - 9 * shown.length
    out.push(known ? { word, sure: first - second >= CLEAR && rawScore - first <= CLEAR } : { word: raw, sure: false })
    total += known ? first : rawScore - 9 * shown.length
    tiles += shown.length * wordLength
  }
  return { words: out, score: total / tiles }
}

export const isSolved = (rows: Pattern[], wordLength: number): boolean => rows.at(-1) === allGreen(wordLength)
