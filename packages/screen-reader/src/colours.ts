// What the colours of the tiles mean. Games differ, so the meaning follows from the colours that occur together.
import type { Tile } from './tiles'

/** 0 not in the word, 1 in another place, 2 in this place: the digits of a solver-core Pattern. */
export type Digit = 0 | 1 | 2
export type Hue = 'grey' | 'white' | 'green' | 'yellow' | 'orange' | 'blue' | 'other'

export function hueOf(t: Pick<Tile, 'r' | 'g' | 'b'>): Hue {
  const mx = Math.max(t.r, t.g, t.b), mn = Math.min(t.r, t.g, t.b), c = mx - mn
  if (c < 55) return mx > 228 && c < 20 ? 'white' : 'grey'
  const h = (mx === t.r ? ((t.g - t.b) / c + 6) % 6 : mx === t.g ? (t.b - t.r) / c + 2 : (t.r - t.g) / c + 4) * 60
  if (h >= 68 && h < 190) return 'green'
  if (h >= 32 && h < 68) return 'yellow'
  if (h >= 12 && h < 32) return 'orange'
  if (h >= 190 && h < 265) return 'blue'
  return 'other'
}

type Meaning = Record<Hue, Digit>
const USUAL: Meaning = { grey: 0, white: 0, green: 2, yellow: 1, orange: 1, blue: 1, other: 1 }
/** Yellow = right place, white = wrong place. */
const WHITE_YELLOW: Meaning = { ...USUAL, white: 1, yellow: 2, orange: 2 }
/** For colour blindness: orange = right place, blue = wrong place. */
const CONTRAST: Meaning = { ...USUAL, orange: 2, yellow: 2 }
const BLUE_IS_RIGHT: Meaning = { ...USUAL, blue: 2 }

/** Possible meanings of the colours in one picture, the most usual first. */
export function meaningsOf(hues: Set<Hue>): Meaning[] {
  if (hues.has('green')) return [USUAL]
  const warm = hues.has('orange') || hues.has('yellow')
  if (hues.has('blue')) return warm ? [CONTRAST, BLUE_IS_RIGHT] : [USUAL, BLUE_IS_RIGHT]
  if (hues.has('white') && hues.has('grey')) return [WHITE_YELLOW, USUAL]
  if (hues.has('orange')) return [CONTRAST, USUAL]
  return warm ? [USUAL, WHITE_YELLOW] : [USUAL]
}
