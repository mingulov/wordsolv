// Measures the reader on made-up games.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { mulberry32, patternToString } from '@wordsolv/solver-core'
import { readCommand, whole } from '../../solver-core/bin/cli'
import { readScreenshot, shortBoards } from '../src'
import { lexiconsFor } from '../test/lexicons'
import { picture } from './pictures'

const { values } = readCommand('check [--games 60] [--seed 1] [--fonts <folder with @fontsource packages>] [--save <folder for the pictures that were read wrongly>]', {
  games: { type: 'string', default: '60' }, seed: { type: 'string', default: '1' }, fonts: { type: 'string' }, save: { type: 'string' },
})
const { fonts, save } = values, games = whole('games', values.games, 1)
const rnd = mulberry32(whole('seed', values.seed, 0)), started = Date.now()
const todo = Array.from({ length: games }, (_, i) => picture(i, rnd, fonts))
const browser = await chromium.launch()
const times: number[] = [], wrong: string[] = [], unsure: string[] = []
let done = 0
if (save) mkdirSync(save, { recursive: true })
await Promise.all([0, 1, 2].map(async () => {
  for (let p; (p = todo.shift()); ) {
    const context = await browser.newContext({ viewport: { width: p.width, height: 760 }, deviceScaleFactor: p.pixelRatio })
    const page = await context.newPage()
    await page.setContent(p.html)
    await page.evaluate(() => document.fonts.ready)
    const shot = await page.screenshot({ fullPage: true, ...(p.jpeg ? { type: 'jpeg', quality: p.jpeg } : {}) })
    // Decoded by the browser, like in the app.
    const { width, height, data } = await page.evaluate(async ({ data, shrink }) => {
      const picture = await createImageBitmap(await (await fetch(data)).blob())
      const scale = Math.min(1, (shrink || 1080) / picture.width)
      const canvas = new OffscreenCanvas(Math.round(picture.width * scale), Math.round(picture.height * scale))
      const g = canvas.getContext('2d')!
      g.drawImage(picture, 0, 0, canvas.width, canvas.height)
      const px = g.getImageData(0, 0, canvas.width, canvas.height).data
      let text = ''
      for (let i = 0; i < px.length; i += 0x8000) text += String.fromCharCode(...px.subarray(i, i + 0x8000))
      return { width: canvas.width, height: canvas.height, data: btoa(text) }
    }, { data: `data:image/${p.jpeg ? 'jpeg' : 'png'};base64,${shot.toString('base64')}`, shrink: p.shrink })
    await context.close()
    const img = { width, height, data: Buffer.from(data, 'base64') }
    const start = performance.now()
    const got = await readScreenshot(img, lexiconsFor)
    times.push(performance.now() - start)
    done++
    const doubts = got && got.words.filter((w) => !w.sure).map((w) => w.word).join(' ') + (got.coloursSure ? '' : ' colours') + (shortBoards(got).length === 0 ? '' : ' rows')
    const shown = got && { language: got.language, words: got.words.map((w) => w.word), boards: got.boards.map((b) => b.map((x) => patternToString(x, got.wordLength))) }
    const ok = JSON.stringify(shown) === JSON.stringify(p.truth)
    if (!ok) wrong.push(`${p.name} jpeg=${p.jpeg} ${width}x${height} score=${got?.score.toFixed(2)} ${!got ? 'NOTHING FOUND' : doubts ? `DOUBTFUL: ${doubts}` : 'NOT NOTICED'}\n   got  ${shown?.words.join(' ')} | ${shown?.boards.map((b) => b.join(' ')).join(' / ')}\n   want ${p.truth.words.join(' ')} | ${p.truth.boards.map((b) => b.join(' ')).join(' / ')}`)
    else if (doubts) unsure.push(p.name)
    if (save && !ok) writeFileSync(`${save}/${p.name}.${p.jpeg ? 'jpg' : 'png'}`, shot)
  }
}))
await browser.close()
times.sort((a, b) => a - b)
console.log(`read without a mistake: ${done - wrong.length} of ${done}; wrong and not marked as doubtful: ${wrong.filter((w) => w.includes('NOT NOTICED')).length}; right but marked: ${unsure.length}`)
console.log(`time to read: median ${times[times.length >> 1].toFixed(0)} ms, slowest ${times.at(-1)!.toFixed(0)} ms`)
for (const w of wrong.slice(0, 10)) console.log(w)
console.log(`took ${((Date.now() - started) / 1000).toFixed(0)} s`)
