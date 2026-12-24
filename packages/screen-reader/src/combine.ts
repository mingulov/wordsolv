import type { ReadResult } from './read'

/** The longest end of `a` that is also the start of `b`: boards that are on both pictures. */
function overlap(a: ReadResult['boards'], b: ReadResult['boards']): number {
  for (let n = Math.min(a.length, b.length); n > 0; n--) {
    if (a.slice(-n).every((rows, i) => rows.join() === b[i].join())) return n
  }
  return 0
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
    return { ...a, words: words as ReadResult['words'], boards: [...a.boards, ...b.boards.slice(overlap(a.boards, b.boards))], score: Math.min(a.score, b.score) }
  }, parts[0])
}
