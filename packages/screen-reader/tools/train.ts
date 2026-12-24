// Trains the network for one alphabet on the letters from draw-letters.mjs and writes letters/<language>.json.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { oneOf, readCommand, replaceFile, whole } from '../../solver-core/bin/cli'
import { GLYPH, classify, glyphOf, type Letters } from '../src/letters'
import type { Raster } from '../src/tiles'

const { values, files: [dir] } = readCommand('train <folder of draw-letters> [--lang ru] [--hidden 32] [--epochs 30]', {
  lang: { type: 'string', default: 'ru' }, hidden: { type: 'string', default: '32' }, epochs: { type: 'string', default: '30' },
}, 1)
const lang = oneOf('lang', values.lang, ['ru', 'en'])
const H = whole('hidden', values.hidden, 1, 1024), EPOCHS = whole('epochs', values.epochs, 1), D = GLYPH * GLYPH
const CLASSES = lang === 'ru' ? 'абвгдежзийклмнопрстуфхцчшщъыьэюя' : 'abcdefghijklmnopqrstuvwxyz'
const C = CLASSES.length
const bin = readFileSync(`${dir}/sheets.bin`)
const meta = JSON.parse(readFileSync(`${dir}/sheets.json`, 'utf8')) as {
  font: string; weight: number; held: boolean; lang: string; upper: boolean; letters: string; w: number; h: number; bg: number[]; off: number
}[]
interface Sample { x: Float32Array; y: number; font: string; ch: string; upper: boolean }
const train: Sample[] = [], held: Sample[] = []
const t0 = Date.now()
for (const m of meta) {
  if (m.lang !== lang) continue
  const img: Raster = { width: m.w, height: m.h, data: bin.subarray(m.off, m.off + m.w * m.h * 4) }
  const side = m.w / m.letters.length
  ;[...m.letters].forEach((ch, i) => {
    const x = Math.round(i * side), w = Math.round((i + 1) * side) - x
    const k = (Math.floor(m.h * 0.08) * m.w + x + Math.floor(w * 0.08)) * 4
    const t = { x, y: 0, w, h: m.h, r: img.data[k], g: img.data[k + 1], b: img.data[k + 2] }
    ;(m.held ? held : train).push({ x: glyphOf(img, t), y: CLASSES.indexOf(ch === 'ё' ? 'е' : ch), font: m.font, ch, upper: m.upper })
  })
}
let s = 12345
const rnd = (): number => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const init = (n: number, k: number): Float32Array => Float32Array.from({ length: n }, () => (rnd() * 2 - 1) * k)
const net: Letters = { inputs: D, hidden: H, classes: CLASSES, w1: init(H * D, Math.sqrt(3 / D)), b1: new Float32Array(H), w2: init(C * H, Math.sqrt(3 / H)), b2: new Float32Array(C) }
const P = [net.w1, net.b1, net.w2, net.b2]
const G = P.map((p) => new Float32Array(p.length)), M = P.map((p) => new Float32Array(p.length)), V = P.map((p) => new Float32Array(p.length))
let step = 0
const BATCH = 64
const a = new Float32Array(H), o = new Float32Array(C), xb = new Float32Array(D)
const total = (EPOCHS * train.length) / BATCH
for (let ep = 0; ep < EPOCHS; ep++) {
  for (let i = train.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [train[i], train[j]] = [train[j], train[i]] }
  let loss = 0
  for (let at = 0; at + BATCH <= train.length; at += BATCH) {
    for (const g of G) g.fill(0)
    for (let q = 0; q < BATCH; q++) {
      const { x, y } = train[at + q]
      // Small shifts and noise stand in for bad crops and compression.
      const dx = Math.floor(rnd() * 3) - 1, dy = Math.floor(rnd() * 3) - 1, noise = rnd() < 0.5 ? 0.12 : 0
      for (let r = 0; r < GLYPH; r++) for (let c = 0; c < GLYPH; c++) {
        const rr = r + dy, cc = c + dx
        const v = rr >= 0 && rr < GLYPH && cc >= 0 && cc < GLYPH ? x[rr * GLYPH + cc] : 0
        xb[r * GLYPH + c] = noise ? v + (rnd() - 0.5) * noise : v
      }
      for (let j = 0; j < H; j++) { let z = net.b1[j]; const k = j * D; for (let i = 0; i < D; i++) z += xb[i] * net.w1[k + i]; a[j] = z > 0 ? z : 0 }
      let mx = -Infinity
      for (let c = 0; c < C; c++) { let z = net.b2[c]; const k = c * H; for (let j = 0; j < H; j++) z += a[j] * net.w2[k + j]; o[c] = z; if (z > mx) mx = z }
      let zz = 0; for (let c = 0; c < C; c++) { o[c] = Math.exp(o[c] - mx); zz += o[c] }
      loss -= Math.log(o[y] / zz)
      for (let c = 0; c < C; c++) { const e = o[c] / zz - (c === y ? 1 : 0); G[3][c] += e; const k = c * H; for (let j = 0; j < H; j++) G[2][k + j] += e * a[j]; o[c] = e }
      for (let j = 0; j < H; j++) {
        if (a[j] === 0) continue
        let e = 0; for (let c = 0; c < C; c++) e += o[c] * net.w2[c * H + j]
        G[1][j] += e; const k = j * D; for (let i = 0; i < D; i++) G[0][k + i] += e * xb[i]
      }
    }
    step++
    const lr = 0.003 * (step < 100 ? step / 100 : 0.5 * (1 + Math.cos((Math.PI * step) / total))) + 1e-5
    const c1 = 1 - 0.9 ** step, c2 = 1 - 0.999 ** step
    P.forEach((p, n) => { const g = G[n], m = M[n], v = V[n]; for (let i = 0; i < p.length; i++) { const gi = g[i] / BATCH + (n === 0 || n === 2 ? 1e-4 * p[i] : 0); m[i] = 0.9 * m[i] + 0.1 * gi; v[i] = 0.999 * v[i] + 0.001 * gi * gi; p[i] -= (lr * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8) } })
  }
  if (ep === EPOCHS - 1) console.log(`${lang} epoch ${ep + 1} loss ${(loss / train.length).toFixed(4)} ${((Date.now() - t0) / 1000).toFixed(0)}s`)
}
// int8 weights: what would ship.
const q8 = (w: Float32Array): { s: number; q: Int8Array } => { let m = 0; for (const x of w) m = Math.max(m, Math.abs(x)); return { s: m / 127, q: Int8Array.from(w, (x) => Math.round((x / m) * 127)) } }
const packed = P.map(q8)
packed.forEach((p, i) => p.q.forEach((x, k) => (P[i][k] = x * p.s)))
const acc = (set: Sample[]): string => {
  const wrong = new Map<string, number>(); let ok = 0
  for (const e of set) { const p = classify(net, e.x); let b = 0; for (let c = 1; c < C; c++) if (p[c] > p[b]) b = c; if (b === e.y) ok++; else { const k = `${e.ch}>${CLASSES[b]}`; wrong.set(k, (wrong.get(k) ?? 0) + 1) } }
  return `${((100 * ok) / set.length).toFixed(2)}% of ${set.length}; worst ${[...wrong].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, n]) => `${k}:${n}`).join(' ')}`
}
console.log(`${lang} train fonts: ${acc(train)}`)
console.log(`${lang} UNSEEN fonts: ${acc(held)}`)
for (const f of new Set(held.map((h) => h.font))) console.log(`   ${f}: ${acc(held.filter((h) => h.font === f)).split(';')[0]}`)
replaceFile(fileURLToPath(new URL(`../letters/${lang}.json`, import.meta.url)), JSON.stringify({ inputs: D, hidden: H, classes: CLASSES, parts: packed.map((p) => ({ s: p.s, q: Buffer.from(p.q.buffer).toString('base64') })) }))
console.log(`${lang} weights: ${P.reduce((n, p) => n + p.length, 0)} bytes as int8, ${((Date.now() - t0) / 1000).toFixed(0)}s total`)
