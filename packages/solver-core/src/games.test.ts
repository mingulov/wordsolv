import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { parseDictAsset } from './dictionary'
import { mulberry32, pickDistinct } from './random'
import { playGame } from './simulate'
import { suggest } from './solver'
import { defaultOptions, newGame, type Language } from './types'

// Whole games with fixed answers: any change to a dictionary, a scoring constant or the endgame search
// changes some guess here. If the change is intended, run "npx vitest run -u" and read the diff.
// No wall clock: only the node budget may end a search, so a slow machine plays the same games.
const opts = { ...defaultOptions('lite'), timeBudgetMs: Infinity }

it.each([
  ['ru', 5, 4, 6],
  ['ru', 5, 1, 8],
  ['en', 5, 4, 2],
  ['ru', 4, 4, 3],
] as [Language, number, number, number][])('%s, %i letters, %i boards: plays the same %i games', (lang, len, boards, games) => {
  const dict = parseDictAsset(
    readFileSync(join(import.meta.dirname, '..', 'dict', 'assets', `${lang}-${len}.txt`), 'utf8'),
  )
  const rng = mulberry32(42)
  const firstResult = suggest(newGame(lang, len, boards), dict, opts)
  const played = Array.from({ length: games }, () => {
    const answers = pickDistinct(rng, boards, dict.t1Count).map((i) => dict.words[i])
    const r = playGame(answers, dict, (s, d) => suggest(s, d, opts), { firstResult })
    return `${answers.join(' ')} | ${r.guesses.join(' ')}${r.won ? '' : ' LOST'}`
  })
  expect(played).toMatchSnapshot()
})
