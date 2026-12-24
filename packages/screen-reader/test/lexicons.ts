import { readFileSync } from 'node:fs'
import { parseDictAsset } from '@wordsolv/solver-core'
import en from '../letters/en.json'
import ru from '../letters/ru.json'
import { loadLetters, type Lexicon } from '../src'

const letters = { ru: loadLetters(ru), en: loadLetters(en) }

/** The real dictionaries, read from disk. */
export const lexiconsFor = async (wordLength: number): Promise<Lexicon[]> =>
  (['ru', 'en'] as const).flatMap((language) => {
    try {
      const text = readFileSync(new URL(`../../solver-core/dict/assets/${language}-${wordLength}.txt`, import.meta.url), 'utf8')
      return [{ language, letters: letters[language], words: parseDictAsset(text).words }]
    } catch {
      return [] // no dictionary for this length
    }
  })
