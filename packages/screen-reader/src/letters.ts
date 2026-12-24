// Recognises one letter: a tiny neural network with one hidden layer per alphabet. `tools/README.md` says how it was made.
import { contrast, dist, type Raster, type Tile } from './tiles'

/** Letters are scaled to GLYPH × GLYPH. */
export const GLYPH = 20

export interface Letters { inputs: number; hidden: number; classes: string; w1: Float32Array; b1: Float32Array; w2: Float32Array; b2: Float32Array }
/** As stored in `letters/`: every weight is one byte times a scale. */
export interface PackedLetters { inputs: number; hidden: number; classes: string; parts: { s: number; q: string }[] }

export function loadLetters({ inputs, hidden, classes, parts }: PackedLetters): Letters {
  const [w1, b1, w2, b2] = parts.map(({ s, q }) => Float32Array.from(atob(q), (c) => ((c.charCodeAt(0) << 24) >> 24) * s))
  return { inputs, hidden, classes, w1, b1, w2, b2 }
}

/** The letter, cropped, scaled to GLYPH x GLYPH keeping its proportions, 0..1. */
export function glyphOf(img: Raster, t: Tile): Float32Array {
  const m = Math.max(1, Math.round(t.w * 0.09))
  const x0 = t.x + m, y0 = t.y + m, w = t.w - 2 * m, h = t.h - 2 * m
  const cov = new Float32Array(w * h)
  // Round corners show the page behind the tile: that is not a part of the letter.
  const round = Math.min(t.w, t.h) * 0.5
  const outside = (x: number, y: number): boolean => {
    const dx = Math.max(round - x, x - (t.w - 1 - round)), dy = Math.max(round - y, y - (t.h - 1 - round))
    return dx > 0 && dy > 0 && dx * dx + dy * dy > (round - 1) ** 2
  }
  const peak = Math.max(8, contrast(img, t))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!outside(m + x, m + y)) cov[y * w + x] = dist(img.data, ((y0 + y) * img.width + x0 + x) * 4, t.r, t.g, t.b)
  }
  let l = w, r = -1, u = h, b = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = (cov[y * w + x] = Math.min(1, cov[y * w + x] / (peak * 0.92)))
    if (v > 0.4) { if (x < l) l = x; if (x > r) r = x; if (y < u) u = y; if (y > b) b = y }
  }
  const out = new Float32Array(GLYPH * GLYPH)
  if (r < l) return out
  const gw = r - l + 1, gh = b - u + 1, scale = Math.max(gw, gh) / GLYPH
  const ox = (GLYPH - gw / scale) / 2, oy = (GLYPH - gh / scale) / 2
  for (let y = 0; y < GLYPH; y++) for (let x = 0; x < GLYPH; x++) {
    // Area average of the source box behind this cell.
    const ax = l + (x - ox) * scale, ay = u + (y - oy) * scale
    let sum = 0, n = 0
    const k = Math.max(1, Math.ceil(scale))
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
      const px = Math.floor(ax + ((i + 0.5) / k) * scale), py = Math.floor(ay + ((j + 0.5) / k) * scale)
      n++
      if (px >= l && px <= r && py >= u && py <= b) sum += cov[py * w + px]
    }
    out[y * GLYPH + x] = sum / n
  }
  return out
}

/** Log-probabilities over net.classes. */
export function classify(net: Letters, x: Float32Array): Float32Array {
  const { inputs, hidden } = net, C = net.classes.length
  const a = new Float32Array(hidden)
  for (let j = 0; j < hidden; j++) {
    let s = net.b1[j]
    for (let i = 0; i < inputs; i++) s += x[i] * net.w1[j * inputs + i]
    a[j] = s > 0 ? s : 0
  }
  const o = new Float32Array(C)
  let mx = -Infinity
  for (let c = 0; c < C; c++) {
    let s = net.b2[c]
    for (let j = 0; j < hidden; j++) s += a[j] * net.w2[c * hidden + j]
    o[c] = s
    if (s > mx) mx = s
  }
  let z = 0
  for (let c = 0; c < C; c++) z += Math.exp(o[c] - mx)
  const lz = Math.log(z) + mx
  for (let c = 0; c < C; c++) o[c] -= lz
  return o
}
