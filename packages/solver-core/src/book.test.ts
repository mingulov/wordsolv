import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  bookLookup, dictHashOf, parseMove0, serializeMove0,
  type OpeningBook,
} from './book'
import { makeDictionary, parseDictAsset } from './dictionary'
import { entropyOf, scoreAllWords, weightsFor } from './entropy'
import { scoreGuess } from './pattern'
import { djb2, mulberry32 } from './random'
import { rateGuessRow, rateGuesses } from './rate'
import { suggest } from './solver'
import { defaultOptions, newGame, WORD_LENGTHS } from './types'

const d = makeDictionary('en', 3, ['bat', 'cat', 'hat'], ['bch'])

describe('move-0 book format', () => {
  it('round-trips values', () => {
    const vals = new Float64Array([1.5, 2.25, 3.125, 0])
    const buf = serializeMove0(d, vals)
    const out = parseMove0(buf, d)
    expect(out).not.toBeNull()
    expect([...out!]).toEqual([...vals])
  })

  it('rejects a dictionary whose hash differs', () => {
    const buf = serializeMove0(d, new Float64Array(4))
    const other = makeDictionary('en', 3, ['bat', 'cat', 'hat'], ['xyz'])
    expect(parseMove0(buf, other)).toBeNull()
  })

  it('rejects bad magic', () => {
    const buf = serializeMove0(d, new Float64Array(4))
    new DataView(buf).setUint8(0, 0)
    expect(parseMove0(buf, d)).toBeNull()
  })

  it('rejects a truncated buffer', () => {
    const buf = serializeMove0(d, new Float64Array(4))
    expect(parseMove0(buf.slice(0, 25), d)).toBeNull()
  })
})

describe('dictHashOf', () => {
  it('changes when the word list changes', () => {
    const other = makeDictionary('en', 3, ['bat', 'cat', 'hat'], ['xyz'])
    expect(dictHashOf(d)).not.toBe(dictHashOf(other))
  })
  it('is stable for the same word list', () => {
    const same = makeDictionary('en', 3, ['bat', 'cat', 'hat'], ['bch'])
    expect(dictHashOf(d)).toBe(dictHashOf(same))
  })
})

function loadBook(cfg: string): { dict: ReturnType<typeof parseDictAsset>; book: OpeningBook } {
  const assets = join(import.meta.dirname, '..', 'dict', 'assets')
  const dict = parseDictAsset(readFileSync(join(assets, `${cfg}.txt`), 'utf8'))
  const raw = readFileSync(join(assets, `${cfg}.m0.bin`))
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer
  const move0 = parseMove0(buf, dict)
  if (!move0) throw new Error(`move-0 book failed to parse for ${cfg}`)
  return { dict, book: { dictHash: dictHashOf(dict), move0 } }
}

describe('move-0 book equivalence', () => {
  // ru-4 is the only config whose live move-0 scan (~2 s) belongs in the fast suite, so
  // the shared dictionary/book/baseline are computed once and reused by every test that
  // can use this exact state. Tests needing a different state pay for their own scan.
  const { dict, book } = loadBook('ru-4')
  const state = newGame('ru', 4, 4)
  const live = scoreAllWords(state, dict).scored
  const liveByWord = new Map(live.map((s) => [s.word, s.score]))

  it('reproduces live scores bit-for-bit and preserves the full ranking', () => {
    expect(bookLookup(state, dict, book)).not.toBeNull()
    const withBook = scoreAllWords(state, dict, book).scored
    expect(withBook.length).toBe(live.length)
    for (let i = 0; i < live.length; i++) {
      expect(withBook[i].word).toBe(live[i].word)
      expect(withBook[i].score).toBe(live[i].score) // strict equality, not toBeCloseTo
      expect(withBook[i].isCandidateFor).toEqual(live[i].isCandidateFor)
    }
  })

  it('holds for a non-default board count and guess limit', () => {
    const st = newGame('ru', 4, 2, 11)
    expect(bookLookup(st, dict, book)).not.toBeNull()
    const liveSmall = scoreAllWords(st, dict).scored
    const withBook = scoreAllWords(st, dict, book).scored
    for (let i = 0; i < liveSmall.length; i++) expect(withBook[i].score).toBe(liveSmall[i].score)
  })

  it('drives the scores it reports: perturbing one entry moves exactly one word', () => {
    const target = live[10] // well inside the top 50 of the live ranking
    const values = new Float64Array(book.move0)
    values[target.idx] += 1e-9
    const tweaked: OpeningBook = { ...book, move0: values }
    const withTweak = scoreAllWords(state, dict, tweaked).scored
    const differing = withTweak.filter((s) => s.score !== liveByWord.get(s.word)).map((s) => s.word)
    expect(differing).toEqual([target.word])
  })

  it('falls back to the live path once a guess has been played', () => {
    const st = newGame('ru', 4, 4)
    st.guesses = [dict.words[0]]
    st.boards = st.boards.map(() => ({ feedback: [0] }))
    expect(bookLookup(st, dict, book)).toBeNull()
    const livePlayed = scoreAllWords(st, dict).scored
    const withBook = scoreAllWords(st, dict, book).scored
    for (let i = 0; i < livePlayed.length; i++) expect(withBook[i].score).toBe(livePlayed[i].score)
  })

  it('ignores a book whose dictHash does not match', () => {
    // Values are corrupted too, so a missing hash guard diverges visibly instead of
    // agreeing with the live path by accident.
    const values = new Float64Array(book.move0)
    for (let i = 0; i < values.length; i++) values[i] += 1
    const bad: OpeningBook = { ...book, move0: values, dictHash: book.dictHash ^ 1 }
    expect(bookLookup(state, dict, bad)).toBeNull()
    const withBad = scoreAllWords(state, dict, bad).scored
    for (let i = 0; i < live.length; i++) expect(withBad[i].score).toBe(live[i].score)
  })
})

describe('rating consistency with the book', () => {
  const { dict, book } = loadBook('ru-4')
  const state = newGame('ru', 4, 4)
  const played = dict.words[3]
  const answers = [11, 29, 47, 83].map((i) => dict.words[i % dict.t1Count])
  state.guesses = [played]
  state.boards = answers.map((a) => ({ feedback: [scoreGuess(played, a)] }))
  const prefix = newGame('ru', 4, 4)

  it('draws the played score and the best score from the same source', () => {
    // Prove the book actually engages for the position being rated (row 0's prefix, i.e.
    // zero guesses played) — otherwise this equivalence would hold trivially even with
    // `bookLookup` stubbed to always return null, since book values are bit-identical to
    // live ones by construction (see 'move-0 book equivalence' above).
    expect(bookLookup(prefix, dict, book)).not.toBeNull()

    const live = rateGuessRow(state, 0, dict, defaultOptions(), null)
    const withBook = rateGuessRow(state, 0, dict, defaultOptions(), book)
    expect(withBook).not.toBeNull()
    expect(withBook!.score).toBe(live!.score)
    expect(withBook!.bestWord).toBe(live!.bestWord)
    expect(withBook!.bestScore).toBe(live!.bestScore)
  })

  it("a perturbed entry at the played word's index moves rateGuessRow's score, and scoreAllWords agrees", () => {
    // The equivalence above is bit-identical to live scoring by construction (book values
    // are computed to match live entropy exactly), so it cannot distinguish "mine reads
    // the book" from "mine reads live scoring that happens to agree numerically". Perturb
    // the *played word's* own book entry and require the reported score to move — and to
    // match what `scoreAllWords` reports for that same word under the same perturbed book,
    // which is the actual claim: `mine` and `scored` are drawn from one source.
    const playedIdx = dict.index.get(played)!
    const values = new Float64Array(book.move0) // the typed-array ctor copies, it does not alias
    values[playedIdx] += 1e-9
    const perturbedBook: OpeningBook = { ...book, move0: values }

    const base = rateGuessRow(state, 0, dict, defaultOptions(), book)
    const perturbed = rateGuessRow(state, 0, dict, defaultOptions(), perturbedBook)
    expect(base).not.toBeNull()
    expect(perturbed).not.toBeNull()
    expect(perturbed!.score).not.toBe(base!.score)

    const { scored } = scoreAllWords(prefix, dict, perturbedBook)
    const scoredPlayed = scored.find((s) => s.word === played)
    expect(scoredPlayed).toBeDefined()
    expect(perturbed!.score).toBe(scoredPlayed!.score)
  })

  it('rateGuesses forwards the book consistently with rateGuessRow', () => {
    const rows = rateGuesses(state, dict, defaultOptions(), book)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual(rateGuessRow(state, 0, dict, defaultOptions(), book))
  })
})

describe('suggest with a book', () => {
  it('returns the same suggestions as the live path at move 0', () => {
    const { dict, book } = loadBook('ru-4')
    const state = newGame('ru', 4, 4)
    const live = suggest(state, dict, defaultOptions(), null)
    const withBook = suggest(state, dict, defaultOptions(), book)
    expect(withBook.suggestions.map((s) => s.word)).toEqual(live.suggestions.map((s) => s.word))
    expect(withBook.suggestions.map((s) => s.score)).toEqual(live.suggestions.map((s) => s.score))
    expect(withBook.boards.map((b) => b.candidatesLeft)).toEqual(live.boards.map((b) => b.candidatesLeft))
  })

  it('is not vacuous: a perturbed book entry changes suggest scores (entropy phase, ru-4 has no opener entry)', () => {
    // ru-4 has no entry in openers.json, so move 0 here goes straight to Phase 3 (entropy).
    // The equivalence test above is bit-identical to live scoring by construction (book
    // values are computed to match live entropy exactly), so it cannot distinguish "suggest
    // reads the book" from "suggest ignores its book argument and reads live scoring that
    // happens to agree numerically". Perturb one entry and require the reported score for
    // that exact word to move.
    const { dict, book } = loadBook('ru-4')
    const state = newGame('ru', 4, 4)
    const opts = defaultOptions()
    const live = suggest(state, dict, opts, null)
    expect(live.suggestions[0].source).toBe('entropy') // sanity: confirms this is the entropy-phase call site

    const target = live.suggestions[0]
    const targetIdx = dict.index.get(target.word)!
    const values = new Float64Array(book.move0)
    values[targetIdx] += 1e-9
    const tweaked: OpeningBook = { ...book, move0: values }

    const withTweak = suggest(state, dict, opts, tweaked)
    const tweakedEntry = withTweak.suggestions.find((s) => s.word === target.word)
    expect(tweakedEntry).toBeDefined()
    expect(tweakedEntry!.score).not.toBe(target.score)
  })

  it('threads the book through the opener phase too (ru-5x4 has an opener entry)', () => {
    // Separate call site from the previous test: openerKey('ru-5x4') is in openers.json,
    // so move 0 here takes Phase 1 (opener) and calls suggestEntropy for the *rest* of the
    // top-N list. Perturb a word we know appears in that rest list and require its score to move.
    const { dict, book } = loadBook('ru-5')
    const state = newGame('ru', 5, 4)
    const opts = defaultOptions()
    const live = suggest(state, dict, opts, null)
    expect(live.suggestions[0].source).toBe('opener') // sanity: confirms this is the opener-phase call site
    expect(live.suggestions.length).toBeGreaterThan(1)

    const restTarget = live.suggestions[1]
    const targetIdx = dict.index.get(restTarget.word)!
    const values = new Float64Array(book.move0)
    values[targetIdx] += 1e-9
    const tweaked: OpeningBook = { ...book, move0: values }

    const withTweak = suggest(state, dict, opts, tweaked)
    expect(withTweak.suggestions[0].source).toBe('opener')
    expect(withTweak.suggestions[0].word).toBe(live.suggestions[0].word) // opener word itself is unaffected
    const tweakedEntry = withTweak.suggestions.find((s) => s.word === restTarget.word)
    expect(tweakedEntry).toBeDefined()
    expect(tweakedEntry!.score).not.toBe(restTarget.score)
  })

  it('threads the book through the endgame phase too (third, distinct call site)', () => {
    // Tiny fixture (mirrors `d` above) whose 3-candidate single board fits well inside
    // opts.endgameJointLimit, so Phase 2 (endgame) fires at move 0 and calls suggestEntropy
    // for the *rest* of the top-N list, same shape as the opener-phase test but a different
    // call site in solver.ts.
    const dict = makeDictionary('en', 3, ['bat', 'cat', 'hat'], ['bch'])
    const state = newGame('en', 3, 1, 6)
    const opts = defaultOptions()
    const live = suggest(state, dict, opts, null)
    expect(live.suggestions[0].source).toBe('endgame') // sanity: confirms this is the endgame-phase call site

    const restTarget = live.suggestions.find((s) => s.source === 'entropy')!
    expect(restTarget).toBeDefined()
    const targetIdx = dict.index.get(restTarget.word)!
    const book: OpeningBook = { dictHash: dictHashOf(dict), move0: new Float64Array(dict.words.length) }
    const values = new Float64Array(book.move0)
    values[targetIdx] += 1e-9
    const tweaked: OpeningBook = { ...book, move0: values }

    const withTweak = suggest(state, dict, opts, tweaked)
    expect(withTweak.suggestions[0].source).toBe('endgame')
    expect(withTweak.suggestions[0].word).toBe(live.suggestions[0].word) // endgame word itself is unaffected
    const tweakedEntry = withTweak.suggestions.find((s) => s.word === restTarget.word)
    expect(tweakedEntry).toBeDefined()
    expect(tweakedEntry!.score).not.toBe(restTarget.score)
  })
})

describe('move-0 assets', () => {
  // `dictHash` only pins the word list: a change to `answerWeight` or to `entropyOf` itself
  // would leave every committed .m0.bin silently stale, and only ru-4 is checked by value
  // above. Parse + sample every config instead. Cheap: one dictionary parse
  // plus six `entropyOf` calls over T1 per config.
  const move0Configs = ['ru', 'en'].flatMap((lang) => WORD_LENGTHS.map((len) => `${lang}-${len}`))

  for (const cfg of move0Configs) {
    it(`${cfg}: parses, and sampled values match a live entropyOf`, () => {
      // loadBook throws unless the asset parses, which also checks magic, version, language,
      // word length, dictHash, word count and t1Count for this config.
      const { dict, book } = loadBook(cfg)
      expect(book.move0.length).toBe(dict.words.length)
      expect(dict.t1Count).toBeLessThan(dict.words.length) // a T2 tier exists, so the boundary samples are real

      const t1 = dict.words.slice(0, dict.t1Count)
      const w = weightsFor(t1, dict)
      const rng = mulberry32(djb2(`${cfg}:m0`))
      // Ends, both sides of the T1/T2 boundary, and one seeded pick inside each tier.
      const sampled = [
        0,
        dict.t1Count - 1,
        dict.t1Count,
        dict.words.length - 1,
        Math.floor(rng() * dict.t1Count),
        dict.t1Count + Math.floor(rng() * (dict.words.length - dict.t1Count)),
      ]
      expect(new Set(sampled).size).toBeGreaterThanOrEqual(5) // the seeded picks may collide with an end
      for (const i of sampled) {
        // Exact, not toBeCloseTo: the builder wrote Float64 `entropyOf` output verbatim.
        expect(book.move0[i]).toBe(entropyOf(dict.words[i], t1, w))
      }
    })
  }
})
