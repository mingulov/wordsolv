import { readFileSync } from 'node:fs'
import { patternToString } from '@wordsolv/solver-core'
import { expect, it } from 'vitest'
import { lexiconsFor } from '../test/lexicons'
import truth from '../test/pictures/truth.json'
import { decodePng } from '../test/png'
import { readScreenshot } from '.'

// Made-up games drawn by tools/pictures.ts. Each one once made the reader fail: faint tiles, tiny letters, thick
// borders, boards right below each other, round corners, other meanings of the colours.
for (const [name, expected] of Object.entries(truth))
  it(`reads ${name}`, async () => {
    const got = await readScreenshot(decodePng(readFileSync(new URL(`../test/pictures/${name}.png`, import.meta.url))), lexiconsFor)
    expect({
      language: got?.language,
      words: got?.words.map((w) => w.word),
      boards: got?.boards.map((b) => b.map((p) => patternToString(p, got.wordLength))),
    }).toEqual(expected)
    expect(got?.coloursSure).toBe(true)
  })

it('finds nothing in a picture without a game', async () => {
  const width = 300, height = 500
  const stripes = Uint8Array.from({ length: width * height * 4 }, (_, i) => (i % 4 === 3 ? 255 : (Math.floor(i / 4 / width / 40) * 60 + (i % 4) * 30) % 256))
  expect(await readScreenshot({ width, height, data: stripes }, lexiconsFor)).toBeNull()
  expect(await readScreenshot({ width, height, data: new Uint8Array(width * height * 4) }, lexiconsFor)).toBeNull()
  expect(await readScreenshot({ width: 1, height: 1, data: new Uint8Array(4) }, lexiconsFor)).toBeNull()
})
