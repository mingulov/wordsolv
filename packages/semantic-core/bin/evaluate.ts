/**
 * Measures the Contexto advice with recorded puzzles, without network. What the numbers mean: ../BENCHMARKS.md
 *
 *   place   A player knows N words out of the 300 nearest. At which place of our list is the answer?
 *   games   Whole games: always play the first suggestion. Numbers up to 300 are the real ones of the game; farther ones
 *           are those of our model plus an error, drawn from the errors that our model makes in the recorded games.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { oneOf, readCommand, whole } from '../../solver-core/bin/cli'
import { scoreCandidates } from '../src/fit'
import { parsePaste } from '../src/gamefile'
import { parseProbeLadder } from '../src/probe'
import { CONTEXTNO_RU } from '../src/profile'
import { mulberry32 } from '../src/random'
import { RankCache } from '../src/ranks'
import { isSuggestable, parseSuggestable } from '../src/suggestable'
import { suggest } from '../src/suggest'
import { newSemanticState, normalizeWord } from '../src/types'
import { parseVectors, similarityTo } from '../src/vectors'

const { values } = readCommand('evaluate [--only place|games] [--lambda 0.06] [--words 20] [--noise 1] [--seed 1]', {
  only: { type: 'string' }, lambda: { type: 'string' }, words: { type: 'string', default: '20' },
  noise: { type: 'string', default: '1' }, seed: { type: 'string', default: '1' },
})
const only = values.only === undefined ? null : oneOf('only', values.only, ['place', 'games'])
const maxWords = whole('words', values.words, 1, 100), noise = whole('noise', values.noise, 0, 5), seed = whole('seed', values.seed, 0)
const profile = { ...CONTEXTNO_RU, priorLambda: Number(values.lambda ?? CONTEXTNO_RU.priorLambda) }
if (!(profile.priorLambda >= 0)) throw new Error('--lambda must be a number from 0')

const dict = join(import.meta.dirname, '..', 'dict')
const bytes = (name: string): Uint8Array => new Uint8Array(readFileSync(join(dict, 'assets', name)))
const vectors = parseVectors(bytes('ru.vec.bin'))
const suggestable = parseSuggestable(bytes('ru.suggestable.bin'))
const ladder = parseProbeLadder(readFileSync(join(dict, 'assets', 'ru.probes.json'), 'utf8')).probes
const cache = new RankCache(vectors, profile.rankUniverse)
const puzzles = Object.entries(JSON.parse(readFileSync(join(dict, 'recorded', 'neighbours.json'), 'utf8')) as Record<string, string[]>)
  .map(([answer, near]) => ({ answer: normalizeWord(answer), near: near.map(normalizeWord) }))

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[xs.length >> 1]
const percent = (xs: number[], limit: number): string => `${Math.round((100 * xs.filter((x) => x <= limit).length) / xs.length)}%`

function place(): void {
  const KNOWN = [1, 2, 4, 8], DRAWN = 16
  const places = new Map(KNOWN.map((known) => [known, [] as number[]]))
  const rnd = mulberry32(seed)
  for (const { answer, near } of puzzles) {
    const secret = vectors.index.get(answer)!
    const usable = near.flatMap((w, i) => (i > 0 && vectors.index.has(w) ? [{ index: vectors.index.get(w)!, rank: i + 1 }] : []))
    const drawn = new Set<(typeof usable)[number]>()
    while (drawn.size < DRAWN) drawn.add(usable[Math.floor(rnd() * usable.length)])
    // 16 words are 16 cases with one known word, 8 cases with two, ...: a new word costs most of the time.
    for (const known of KNOWN)
      for (let from = 0; from < DRAWN; from += known) {
        const words = [...drawn].slice(from, from + known)
        const scores = scoreCandidates(vectors, cache, words, profile.priorLambda)
        const skip = new Set(words.map((o) => o.index))
        let better = 0
        for (let i = 0; i < scores.length; i++) if (scores[i] < scores[secret] && !skip.has(i) && isSuggestable(suggestable, i)) better++
        places.get(known)!.push(better + 1)
      }
  }
  console.log('known words   cases   median place   in the top 10   in the top 50')
  for (const [known, all] of places)
    console.log(`${String(known).padStart(11)}   ${String(all.length).padStart(5)}   ${String(median(all)).padStart(12)}   ${percent(all, 10).padStart(13)}   ${percent(all, 50).padStart(13)}`)
}

/** The number that our own model would give every word if `answer` were the answer. */
function modelNumbers(answer: string): (index: number) => number {
  const near = similarityTo(vectors, vectors.index.get(answer)!, new Float32Array(vectors.words.length))
  const sorted = near.slice(0, profile.rankUniverse).sort()
  return (index) => {
    let low = 0, high = sorted.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (sorted[middle] <= near[index]) low = middle + 1
      else high = middle
    }
    return sorted.length - low + 1
  }
}

/** How far the real numbers beyond 300 are from those of our model (difference of logarithms), sorted by the model's. */
function realErrors(): { model: number; error: number }[] {
  const folder = join(dict, 'recorded', 'games')
  return readdirSync(folder).flatMap((file) => {
    const text = readFileSync(join(folder, file), 'utf8')
    const number = modelNumbers(/# answer: (\S+)/.exec(text)![1])
    return parsePaste(text, profile.id).state.observations.flatMap(({ word, feedback }) => {
      const index = vectors.index.get(word)
      if (index === undefined || feedback.rank <= 300) return []
      const model = Math.log(number(index))
      return [{ model, error: Math.log(feedback.rank) - model }]
    })
  }).sort((a, b) => a.model - b.model)
}

function games(): void {
  const errors = realErrors()
  const rnd = mulberry32(seed)
  const lengths: number[] = []
  for (const { answer, near } of puzzles) {
    const real = new Map(near.map((w, i) => [w, i + 1]))
    const number = modelNumbers(answer)
    const numberOf = (word: string): number => {
      if (real.has(word)) return real.get(word)!
      const model = Math.log(number(vectors.index.get(word)!))
      // One of the 40 errors that were made at about this distance.
      const at = errors.findIndex((e) => e.model >= model)
      const from = Math.max(0, Math.min(errors.length - 40, (at < 0 ? errors.length : at) - 20))
      const { error } = errors[from + Math.floor(rnd() * 40)]
      return Math.max(301, Math.min(25_000, Math.round(Math.exp(model + noise * error))))
    }
    const state = newSemanticState(profile.id)
    let words = Infinity
    for (let n = 1; n <= maxWords && words === Infinity; n++) {
      const { word } = suggest({ state, vectors, profile, ladder, cache, suggestable }).suggestions[0]
      const rank = numberOf(word)
      state.observations.push({ word, feedback: { kind: 'rank', rank } })
      if (rank === 1) words = n
    }
    lengths.push(words)
  }
  const solved = lengths.filter((n) => n < Infinity)
  console.log(`solved within ${maxWords} words: ${solved.length} of ${lengths.length}, half of these within ${median(solved)}`)
}

if (only !== 'games') place()
if (only !== 'place') games()
