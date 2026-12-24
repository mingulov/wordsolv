/** Compiles dict/raw/* into dict/assets/<lang>-<len>.txt. Run: npx tsx dict/build.ts */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readCommand, replaceFile } from '../bin/cli'
import { makeDictionary, normalizeWord, serializeDict } from '../src/dictionary'
import type { Language } from '../src/types'

const HERE = import.meta.dirname
/**
 * T1 (answer-priority) cap. EN: enable1 is huge and real games draw answers
 * from common words — cap at 3500 (the curated-answers bet). RU: the base
 * list is nouns-only (≈7k at the largest length) and the full-corpus ranks
 * carry the prior, so every ranked noun gets answer priority.
 */
const T1_CAP: Record<Language, number> = { en: 3500, ru: Number.POSITIVE_INFINITY }
const LENGTHS = [4, 5, 6, 7, 8]

function readLines(name: string): string[] {
  return readFileSync(join(HERE, 'raw', name), 'utf8').split('\n')
}

/** FrequencyWords format: "word count" per line, frequency-descending. */
function freqRanks(lang: Language, file: string): Map<string, number> {
  const ranks = new Map<string, number>()
  for (const line of readLines(file)) {
    const word = line.split(' ')[0]
    const norm = word ? normalizeWord(lang, word) : null
    if (norm && !ranks.has(norm)) ranks.set(norm, ranks.size)
  }
  return ranks
}

function baseWords(lang: Language, file: string): Set<string> {
  const out = new Set<string>()
  for (const line of readLines(file)) {
    const norm = normalizeWord(lang, line)
    if (norm) out.add(norm)
  }
  return out
}

/**
 * `extra`: known answers of real games. They always get answer priority; without a rank they are the rarest ones.
 * `refused`: words that the games do not accept. They stay known, but at the very end.
 */
function build(lang: Language, base: Set<string>, ranks: Map<string, number>, extra: Set<string>, refused = new Set<string>()): [string, string][] {
  const rank = (w: string): number => ranks.get(w) ?? Infinity
  return LENGTHS.map((len) => {
    const all = [...new Set([...base, ...extra])].filter((w) => w.length === len)
    const ranked = all.filter((w) => (ranks.has(w) || extra.has(w)) && !refused.has(w)).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))
    const t1 = ranked.filter((w, i) => i < T1_CAP[lang] || extra.has(w))
    const t1Set = new Set(t1)
    const last = (w: string): number => (refused.has(w) ? 1 : 0)
    const t2 = all.filter((w) => !t1Set.has(w)).sort((a, b) => last(a) - last(b) || (a < b ? -1 : 1))
    if (t1.length < 300 || t1.length + t2.length < 1000) throw new Error(`${lang}-${len}: suspiciously small dictionary — check raw inputs`)
    if (lang === 'ru' && len === 5)
      for (const w of ['качка', 'кадка'])
        if (!t1Set.has(w)) throw new Error(`ru-5 calibration check failed: "${w}" must be in T1`)
    return [`${lang}-${len}.txt`, serializeDict(makeDictionary(lang, len, t1, t2))]
  })
}

/** All dictionaries: file name and content. Throws before anything is written if an input looks wrong. */
export function buildDictionaries(): Map<string, string> {
  return new Map([
    ...build('en', baseWords('en', 'enable1.txt'), freqRanks('en', 'en_50k.txt'), baseWords('en', 'en_extra.txt')),
    ...build('ru', baseWords('ru', 'russian_nouns.txt'), freqRanks('ru', 'ru_nouns_freq.txt'), baseWords('ru', 'ru_extra.txt'), baseWords('ru', 'ru_refused.txt')),
  ])
}

if (process.argv[1] === import.meta.filename) {
  readCommand('build', {})
  for (const [name, text] of buildDictionaries()) {
    replaceFile(join(HERE, 'assets', name), text)
    console.log(`${name}: ${text.split('\n', 1)[0]}`)
  }
}
