// Draws every letter in many fonts, as tiles of a game, and stores the pixels for train.ts. See README.md.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { readCommand } from '../../solver-core/bin/cli'
import { HELD_OUT } from './pictures'

const { files: [FS, OUT] } = readCommand('draw-letters <folder with @fontsource packages> <output folder>', {}, 2)
mkdirSync(OUT, { recursive: true })
const SYSTEM = ['Liberation Sans', 'DejaVu Sans', 'Noto Sans', 'Lato', 'Carlito', 'Ubuntu', 'Nimbus Sans', 'Liberation Sans Narrow', 'Noto Sans Display', 'URW Gothic', 'Liberation Serif']
const RU = 'абвгдежзийклмнопрстуфхцчшщъыьэюяё', EN = 'abcdefghijklmnopqrstuvwxyz'

const faces = []
for (const f of existsSync(FS) ? readdirSync(FS) : []) for (const w of [500, 700, 900, 400]) {
  const srcs = ['cyrillic', 'cyrillic-ext', 'latin'].map((s) => `${FS}/${f}/files/${f}-${s}-${w}-normal.woff2`).filter(existsSync)
  if (srcs.length) faces.push({ f, w, srcs })
}
const b = await chromium.launch()
const pages = await Promise.all([0, 1, 2, 3].map(() => b.newPage()))
const t0 = Date.now()
const specs = SYSTEM.flatMap((f) => [400, 700].map((w) => ({ f, w, held: HELD_OUT.includes(f) })))
for (const { f, w, srcs } of faces) {
  const data = srcs.map((s) => ({ latin: /-latin-\d/.test(s), b64: readFileSync(s).toString('base64') }))
  await Promise.all(pages.map((page) => page.evaluate(async ({ f, w, data }) => {
    for (const d of data) {
      const ff = new FontFace(f, `url(data:font/woff2;base64,${d.b64})`, { weight: String(w), unicodeRange: d.latin ? 'U+0000-00FF' : 'U+0400-052F' })
      await ff.load(); document.fonts.add(ff)
    }
  }, { f, w, data })))
  specs.push({ f, w, held: HELD_OUT.includes(f) })
}
console.log('font faces', specs.length, ((Date.now() - t0) / 1000).toFixed(1) + 's')

// Each sheet: every letter on a 48px tile, drawn at a random real tile size, optionally via JPEG, then stored as RGB.
const meta = [], chunks = []
await Promise.all(pages.map(async (page, lane) => { for (let si = lane; si < specs.length; si += 4) {
  const s = specs[si]; let seed = 1000 * si + 1
  for (const lang of ['ru', 'en']) for (const upper of [true, false]) for (let rep = 0; rep < 2; rep++) {
    const letters = lang === 'ru' ? RU : EN
    const res = await page.evaluate(async ({ s, letters, upper, seed }) => {
      let a = seed; const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
      const side = Math.round(22 + rnd() * rnd() * 110), n = letters.length
      const c = document.createElement('canvas'); c.width = side * n; c.height = side
      const g = c.getContext('2d', { willReadFrequently: true })
      const dark = rnd() < 0.25, v = Math.round(60 + rnd() * 120)
      const bg = dark ? [235, 235, 235] : [v, Math.min(255, v + 10 + rnd() * 40), v * (0.6 + rnd() * 0.4)], fg = dark ? '#111' : '#fff'
      g.fillStyle = `rgb(${bg.map(Math.round).join(',')})`; g.fillRect(0, 0, c.width, side)
      const size = side * (0.46 + rnd() * 0.3)
      g.font = `${s.w} ${size}px "${s.f}"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg
      ;[...letters].forEach((ch, i) => g.fillText(upper ? ch.toUpperCase() : ch, side * (i + 0.5) + (rnd() - 0.5) * 2, side / 2 + side * 0.04 + (rnd() - 0.5) * 2))
      let src = c
      if (rnd() < 0.5) { const q = 0.45 + rnd() * 0.45; const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q)); src = await createImageBitmap(blob) }
      if (rnd() < 0.3 && side > 34) { const k = 0.5 + rnd() * 0.4; const d = document.createElement('canvas'); d.width = Math.round(c.width * k); d.height = Math.round(side * k); d.getContext('2d').drawImage(src, 0, 0, d.width, d.height); src = d }
      const o = document.createElement('canvas'); o.width = src.width; o.height = src.height
      const og = o.getContext('2d', { willReadFrequently: true }); og.drawImage(src, 0, 0)
      const px = og.getImageData(0, 0, o.width, o.height).data
      let bin = ''; for (let i = 0; i < px.length; i += 0x8000) bin += String.fromCharCode(...px.subarray(i, i + 0x8000))
      return { w: o.width, h: o.height, bg, b64: btoa(bin) }
    }, { s, letters, upper, seed: seed++ })
    const buf = Buffer.from(res.b64, 'base64')
    meta.push({ font: s.f, weight: s.w, held: s.held, lang, upper, letters, w: res.w, h: res.h, bg: res.bg, len: buf.length })
    chunks.push(buf)
  }
} }))
let off = 0; for (const m of meta) { m.off = off; off += m.len }
writeFileSync(`${OUT}/sheets.bin`, Buffer.concat(chunks)); writeFileSync(`${OUT}/sheets.json`, JSON.stringify(meta))
console.log('sheets', meta.length, 'letters', meta.reduce((n, m) => n + m.letters.length, 0), ((Date.now() - t0) / 1000).toFixed(1) + 's')
await b.close()
