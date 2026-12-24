/** Color pattern encoded base-3: digit i (3^i) is the color of position i. */
export type Pattern = number

export const GRAY = 0
export const YELLOW = 1
export const GREEN = 2

const CHARS = 'XYG'

/** Answer letters not yet matched, by char code. Scratch space: always all zero between calls. */
const left = new Uint8Array(0x10000)

/** Hot path (tens of millions of calls per opening scan), so it allocates nothing. */
export function scoreGuess(guess: string, answer: string): Pattern {
  const n = guess.length
  for (let i = 0; i < n; i++) {
    const a = answer.charCodeAt(i)
    if (a !== guess.charCodeAt(i)) left[a]++
  }
  let p = 0
  for (let i = 0, base = 1; i < n; i++, base *= 3) {
    const g = guess.charCodeAt(i)
    if (g === answer.charCodeAt(i)) p += GREEN * base
    else if (left[g] > 0) {
      left[g]--
      p += YELLOW * base
    }
  }
  for (let i = 0; i < n; i++) left[answer.charCodeAt(i)] = 0
  return p
}

export function patternToString(p: Pattern, length: number): string {
  let out = ''
  for (let i = 0; i < length; i++) {
    out += CHARS[p % 3]
    p = Math.floor(p / 3)
  }
  return out
}

export function stringToPattern(s: string): Pattern {
  let p = 0
  for (let i = s.length - 1; i >= 0; i--) p = p * 3 + CHARS.indexOf(s[i])
  return p
}

export function allGreen(length: number): Pattern {
  return 3 ** length - 1
}
