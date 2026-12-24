/** Plays many games and counts the wins. From the main folder: npm run bench -- --games 1000 --seed 7 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseDictAsset } from '../src/dictionary'
import { simulateGames, type Suggester } from '../src/simulate'
import { suggest } from '../src/solver'
import { defaultOptions } from '../src/types'
import { GAME_OPTIONS, gameKind, readCommand, whole } from './cli'

const { values } = readCommand(
  'bench [--lang ru] [--len 5] [--boards 4] [--games 500] [--seed 42] [--max 9] [--hard] [--one-by-one]',
  { ...GAME_OPTIONS, games: { type: 'string', default: '500' }, seed: { type: 'string', default: '42' }, max: { type: 'string' }, hard: { type: 'boolean' }, 'one-by-one': { type: 'boolean' } },
)
const { lang, len, boards } = gameKind(values)
const games = whole('games', values.games, 1)
const seed = whole('seed', values.seed, 0)
const maxGuesses = values.max === undefined ? undefined : whole('max', values.max, 1)

const dict = parseDictAsset(readFileSync(join(import.meta.dirname, '..', 'dict', 'assets', `${lang}-${len}.txt`), 'utf8'))
const opts = defaultOptions()
let started = 0
const suggester: Suggester = (state, d) => {
  if (state.guesses.length === 0 && process.stderr.isTTY) process.stderr.write(`\rgame ${++started} of ${games} `)
  return suggest(state, d, opts)
}

const t0 = performance.now()
const r = simulateGames(dict, boards, games, seed, suggester, { hard: values.hard, oneByOne: values['one-by-one'], maxGuesses })
if (process.stderr.isTTY) process.stderr.write('\r')
const secs = ((performance.now() - t0) / 1000).toFixed(1)
console.log(`${lang}-${len}x${boards}${values.hard ? ' hard' : ''}${values['one-by-one'] ? ' one by one' : ''}${maxGuesses ? ` max=${maxGuesses}` : ''} games=${games} seed=${seed} (${secs}s)`)
console.log(`winRate=${(r.winRate * 100).toFixed(2)}% avgGuesses=${r.avgGuesses.toFixed(3)}`)
console.log('histogram:', r.histogram)
if (r.losses.length) console.log(`losses (${r.losses.length} shown): first =`, r.losses[0])
