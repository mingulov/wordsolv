// Draws screens of made-up games as HTML: many layouts, colours and fonts, to test the reader.
import { existsSync, readFileSync } from 'node:fs'
import { parseDictAsset, patternToString, scoreGuess, type Language } from '@wordsolv/solver-core'

/** Fonts that were never used for training: every accuracy is measured with these. */
export const HELD_OUT = ['rubik', 'manrope', 'exo-2', 'golos-text', 'fira-sans', 'wix-madefor-text', 'Ubuntu', 'Nimbus Sans']

interface Palette { name: string; dark: boolean; page: string; tiles: [string, string, string]; text: string; textAbsent: string; border: string }
const palette = (name: string, dark: boolean, page: string, tiles: [string, string, string], text: string, textAbsent: string, border: string): Palette =>
  ({ name, dark, page, tiles, text, textAbsent, border })
const PALETTES = [
  palette('classic', false, '#ffffff', ['#787c7e', '#c9b458', '#6aaa64'], '#fff', '#fff', '#d3d6da'),
  palette('classic-dark', true, '#121213', ['#3a3a3c', '#b59f3b', '#538d4e'], '#fff', '#fff', '#3a3a3c'),
  palette('contrast', false, '#ffffff', ['#787c7e', '#85c0f9', '#f5793a'], '#fff', '#fff', '#d3d6da'),
  palette('contrast-dark', true, '#121213', ['#3a3a3c', '#85c0f9', '#f5793a'], '#fff', '#fff', '#3a3a3c'),
  palette('soft', false, '#f8fafc', ['#cbd5e1', '#ffcc00', '#00cc88'], '#111', '#111', '#e2e8f0'),
  palette('slate-dark', true, '#0f172a', ['#334155', '#eab308', '#16a34a'], '#fff', '#fff', '#334155'),
  palette('white-yellow', true, '#1b1b1b', ['#5f5f5f', '#ffffff', '#ffdd2d'], '#111', '#ddd', '#444'),
  palette('blue-page', true, '#1f2a44', ['#8a93a8', '#e4a81d', '#43a047'], '#fff', '#fff', '#50608a'),
  palette('purple', false, '#faf5ff', ['#a4aec4', '#f3c237', '#79b851'], '#fff', '#fff', '#dce1ed'),
  palette('faint-dark', true, '#17181c', ['#2b2d34', '#c79a2b', '#3f8f52'], '#e8e8e8', '#8b8e98', '#26282e'),
  palette('sepia', false, '#f4ecd8', ['#b8a98a', '#d9a227', '#6b8e4e'], '#fff', '#fff', '#d8ccb0'),
  palette('turquoise', false, '#eef6f6', ['#9fb3b5', '#f2b134', '#11a39c'], '#fff', '#fff', '#cfe0e0'),
]

export interface Picture {
  name: string
  html: string
  width: number
  pixelRatio: number
  /** Quality of the JPEG, or 0 for PNG. */
  jpeg: number
  /** Width to scale to, as messengers do, or 0. */
  shrink: number
  truth: { language: Language; words: string[]; boards: string[][] }
}

const load = (language: Language, length: number) =>
  parseDictAsset(readFileSync(new URL(`../../solver-core/dict/assets/${language}-${length}.txt`, import.meta.url), 'utf8'))
const dictionaries = new Map<string, ReturnType<typeof load>>()

/** `fonts`: a folder with @fontsource packages; without it only fonts of the system are used. */
export function picture(i: number, rnd: () => number, fonts?: string): Picture {
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]
  const int = (a: number, b: number): number => a + Math.floor(rnd() * (b - a + 1))

  const language: Language = rnd() < 0.8 ? 'ru' : 'en', length = rnd() < 0.7 ? 5 : int(4, 8), count = pick([1, 1, 2, 4, 4, 4, 4, 8])
  const key = `${language}-${length}`
  if (!dictionaries.has(key)) dictionaries.set(key, load(language, length))
  const { words: all, t1Count } = dictionaries.get(key)!
  const max = count + 5, answers = Array.from({ length: count }, () => all[int(0, t1Count - 1)])
  let words = Array.from({ length: int(1, Math.min(max, 9)) }, (_, k) => (k > 1 && rnd() < 0.35 ? pick(answers) : all[int(0, Math.min(all.length, t1Count * 1.2) - 1)]))
  const solvedAt = answers.map((a) => words.indexOf(a))
  if (solvedAt.every((k) => k >= 0)) words = words.slice(0, Math.max(...solvedAt) + 1)
  const boards = answers.map((a) => {
    const end = words.indexOf(a)
    return (end === -1 ? words : words.slice(0, end + 1)).map((g) => patternToString(scoreGuess(g, a), length))
  })

  const p = pick(PALETTES), font = pick(HELD_OUT.filter((f) => /[A-Z]/.test(f) || (fonts && existsSync(`${fonts}/${f}`))))
  const weight = pick([500, 700, 700, 900]), upper = rnd() < 0.8, width = pick([360, 375, 390, 412, 430]), pixelRatio = pick([2, 2.625, 3])
  const columns = count === 1 ? 1 : 2, gap = pick([1, 2, 3, 5]), boardGap = gap + int(6, 14), radius = pick([0, 0, 3, 6, 10])
  const squash = count > 1 ? pick([1, 1, 0.85, 0.72]) : 1
  const side = Math.min(62, (width - 16 - (columns - 1) * boardGap - columns * (length - 1) * gap) / (columns * length)), height = side * squash
  const typed = rnd() < 0.3 && words.length < max ? words[0].slice(0, int(1, length)) : ''
  const show = (ch = ''): string => (upper ? ch.toUpperCase() : ch)
  const cell = (ch: string, style: string): string => `<i style="width:${side}px;height:${height}px;${style}">${show(ch)}</i>`
  const colourOf = (c: string): string => p.tiles['XYG'.indexOf(c)]
  const row = (b: number, r: number): string => Array.from({ length }, (_, k) => {
    const c = boards[b][r]?.[k]
    if (c) return cell(words[r][k], `background:${colourOf(c)};color:${c === 'X' ? p.textAbsent : p.text}`)
    const isNext = r === words.length && boards[b].length === words.length
    return cell(isNext ? (typed[k] ?? '') : '', `border:${gap < 3 ? 1 : 2}px solid ${p.border};color:${p.dark ? '#fff' : '#111'}`)
  }).join('')
  const board = (b: number): string =>
    `<div style="display:grid;gap:${gap}px">${Array.from({ length: count === 8 ? Math.max(words.length, 6) : max }, (_, r) => `<div class="r" style="gap:${gap}px">${row(b, r)}</div>`).join('')}</div>`
  const keys = language === 'ru' ? ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю'] : ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
  const keyWidth = (width - 8 - keys[0].length * 4) / keys[0].length
  const keyColour = (c: string): string => {
    const seen = words.flatMap((w, r) => [...w].map((x, k) => (x === c ? boards[0][r]?.[k] : undefined))).filter((x) => x !== undefined)
    const best = ['G', 'Y', 'X'].find((x) => seen.includes(x))
    return best ? `background:${colourOf(best)};color:${p.text}` : `background:${p.dark ? '#818384' : '#d3d6da'};color:${p.dark ? '#fff' : '#111'}`
  }
  const keyboard = keys.map((k) => `<div class="r" style="gap:4px;margin-bottom:6px">${[...k].map((c) => `<i style="width:${keyWidth}px;height:42px;border-radius:4px;font-size:15px;${keyColour(c)}">${c.toUpperCase()}</i>`).join('')}</div>`).join('')
  const face = ['cyrillic', 'latin'].map((k) => `${fonts}/${font}/files/${font}-${k}-${weight}-normal.woff2`).filter((f) => fonts && existsSync(f))
    .map((f) => `@font-face{font-family:"${font}";font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(f).toString('base64')});unicode-range:${f.includes('-latin-') ? 'U+0000-00FF' : 'U+0400-052F'}}`).join('')
  const banner = rnd() < 0.4 ? '<div style="height:56px;margin:6px;line-height:56px;background:linear-gradient(90deg,#f06,#fa0,#0af)"><b style="padding:14px;background:#0a5;color:#fff">Ж</b> Скидка 50%</div>' : ''
  const html = `<style>${face}*{box-sizing:border-box}body{margin:0;background:${p.page};color:${p.dark ? '#eee' : '#111'};font:15px sans-serif;width:${width}px}
    i{display:flex;align-items:center;justify-content:center;font-style:normal;font-family:"${font}";font-weight:${weight};font-size:${height * (0.5 + rnd() * 0.22)}px;border-radius:${radius}px;flex:none;line-height:1}
    .r{display:flex;justify-content:center}</style>
    <div style="display:flex;justify-content:space-between;padding:6px 14px;font-size:13px"><b>12:4${i % 10}</b><span>LTE 87%</span></div>
    <div style="padding:8px;text-align:center;font-size:20px;border-bottom:1px solid ${p.border}">Угадай слово</div>${banner}
    <div style="display:grid;grid-template-columns:repeat(${columns},max-content);gap:${boardGap}px;justify-content:center;margin:10px 0">${answers.map((_, b) => board(b)).join('')}</div>${keyboard}`
  return {
    name: `${i}-${p.name}-${language}${length}x${count}`, html, width, pixelRatio,
    jpeg: rnd() < 0.5 ? int(45, 85) : 0, shrink: rnd() < 0.3 ? pick([720, 591]) : 0, truth: { language, words, boards },
  }
}
