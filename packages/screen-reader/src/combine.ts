import type { ReadResult } from './read'

type Rows = ReadResult['boards'][number]

/** One of them may show fewer rows: an earlier moment of the game, or a board that is cut off. */
const sameBoard = (x: Rows, y: Rows): boolean => x.slice(0, y.length).join() === y.slice(0, x.length).join()
const longer = (x: Rows, y: Rows): Rows => (x.length > y.length ? x : y)

/** Numbers of boards that games usually have. */
const USUAL = [1, 2, 4, 8, 16, 32]
/** So many equal rows are no accident. A single one often is: many words have the same colours on several boards. */
const CERTAIN_ROWS = 3

/** How many boards at the end of `a` are also at the start of `b`, because the two pictures overlap. */
function overlap(a: Rows[], b: Rows[]): number {
  const possible = [0]
  for (let n = 1; n <= Math.min(a.length, b.length); n++) if (a.slice(-n).every((rows, i) => sameBoard(rows, b[i]))) possible.unshift(n)
  const rows = (n: number): number => a.slice(a.length - n).reduce((sum, r, i) => sum + Math.min(r.length, b[i].length), 0)
  return possible.find((n) => rows(n) >= CERTAIN_ROWS) ?? possible.find((n) => USUAL.includes(a.length + b.length - n)) ?? possible[0]
}

/**
 * One game from several pictures of it: with 8 or 16 boards the screen has to be scrolled.
 * Null if the pictures show different games.
 */
export function combine(parts: ReadResult[]): ReadResult | null {
  if (parts.length === 0) return null
  return parts.slice(1).reduce<ReadResult | null>((a, b) => {
    if (!a || a.language !== b.language || a.wordLength !== b.wordLength) return null
    const words = Array.from({ length: Math.max(a.words.length, b.words.length) }, (_, r) => {
      const [x, y] = [a.words[r], b.words[r]]
      if (!x || !y || x.word === y.word) return x?.sure || !y ? x : y
      return x.sure && y.sure ? null : x.sure ? x : y
    })
    if (words.some((w) => w === null)) return null
    const both = overlap(a.boards, b.boards)
    const first = a.boards.length - both
    const boards = [...a.boards.map((rows, i) => (i < first ? rows : longer(rows, b.boards[i - first]))), ...b.boards.slice(both)]
    return { ...a, words: words as ReadResult['words'], boards, score: Math.min(a.score, b.score) }
  }, parts[0])
}
