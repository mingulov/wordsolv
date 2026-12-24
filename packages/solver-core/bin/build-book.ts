/** CLI: npx tsx bin/build-book.ts --config all */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serializeMove0 } from '../src/book'
import { parseDictAsset } from '../src/dictionary'
import { entropyOf, weightsFor } from '../src/entropy'
import { WORD_LENGTHS } from '../src/types'
import { oneOf, readCommand, replaceFile } from './cli'

const ALL = ['ru', 'en'].flatMap((lang) => WORD_LENGTHS.map((len) => `${lang}-${len}`))

const { values } = readCommand('build-book [--config all | ru-5 | ...]', { config: { type: 'string', default: 'all' } })
const config = oneOf('config', values.config, ['all', ...ALL])
const configs = config === 'all' ? ALL : [config]
const assets = join(import.meta.dirname, '..', 'dict', 'assets')

for (const cfg of configs) {
  const dict = parseDictAsset(readFileSync(join(assets, `${cfg}.txt`), 'utf8'))
  const t1 = dict.words.slice(0, dict.t1Count)
  const w = weightsFor(t1, dict)

  const t0 = performance.now()
  const scores = new Float64Array(dict.words.length)
  for (let g = 0; g < dict.words.length; g++) scores[g] = entropyOf(dict.words[g], t1, w)
  const buf = serializeMove0(dict, scores)
  replaceFile(join(assets, `${cfg}.m0.bin`), new Uint8Array(buf))

  console.log(
    `${cfg}: m0 n=${dict.words.length} ${(buf.byteLength / 1024).toFixed(0)}KB ` +
    `in ${((performance.now() - t0) / 1000).toFixed(1)}s`,
  )
}
