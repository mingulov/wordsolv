/** Suggestions for a Contexto game that is written down in a text file. From the main folder: npm run solve-semantic -- game.txt */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { oneOf, readCommand, whole } from '../../solver-core/bin/cli'
import { parsePaste } from '../src/gamefile'
import { assertProbeLadderMatches, parseProbeLadder } from '../src/probe'
import { parseProfiles } from '../src/profile'
import { RankCache } from '../src/ranks'
import { parseSuggestable } from '../src/suggestable'
import { suggest } from '../src/suggest'
import { parseVectors } from '../src/vectors'

const USAGE = `solve-semantic <game-file> [--top 10] [--provider contextno-ru]
  The file has one word and its number per line, or "слово не найдено" for a word that the game does not know.
  A copied page of the game works too. "-" reads standard input.`
const { values, files } = readCommand(
  USAGE, { top: { type: 'string', default: '10' }, provider: { type: 'string', default: 'contextno-ru' } }, 1,
)
const limit = whole('top', values.top, 1, 1000)
const DICT = join(import.meta.dirname, '..', 'dict', 'assets')
const bytes = (name: string): Uint8Array => new Uint8Array(readFileSync(join(DICT, name)))
const text = (name: string): string => readFileSync(join(DICT, name), 'utf8')

function main(): void {
  const profiles = parseProfiles(text('profiles.json'))
  const providerId = oneOf('provider', values.provider, [...profiles.keys()])
  const profile = profiles.get(providerId)!
  const { state, ignored } = parsePaste(readFileSync(files[0] === '-' ? 0 : files[0], 'utf8'), providerId)
  for (const line of ignored) console.error(`ignored line ${line}`)

  const vectors = parseVectors(bytes('ru.vec.bin'))
  const ladder = parseProbeLadder(text('ru.probes.json'))
  assertProbeLadderMatches(ladder, vectors.hash)
  const result = suggest({
    state, vectors, profile, limit, ladder: ladder.probes,
    cache: new RankCache(vectors, profile.rankUniverse), suggestable: parseSuggestable(bytes('ru.suggestable.bin')),
  })

  console.log(`words: ${state.observations.length}   best number: ${result.bestRank ?? '—'}   ${result.regime === 'explore' ? 'nothing is close yet' : 'close'}`)
  if (state.rejected.length) console.log(`not known to the game: ${state.rejected.join(', ')}`)
  if (result.unvectorised.length) console.log(`not in our model, so not used: ${result.unvectorised.join(', ')}`)
  if (result.bestRank === 1) console.log('solved')
  for (const [i, s] of result.suggestions.entries()) console.log(`${String(i + 1).padStart(2)}. ${s.word.padEnd(20)} ${s.source}`)
}

try {
  main()
} catch (e) {
  console.error(`error: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
}
