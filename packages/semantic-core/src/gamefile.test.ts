import { describe, expect, it } from 'vitest'
import { parsePaste, serializeState } from './gamefile'
import type { SemanticState } from './types'

describe('parsePaste', () => {
  it('parses word-then-rank in several separators', () => {
    const { state } = parsePaste('вода 299\nснег: 206\nручей\t272', 'contextno-ru')
    expect(state.observations).toEqual([
      { word: 'вода', feedback: { kind: 'rank', rank: 299 } },
      { word: 'снег', feedback: { kind: 'rank', rank: 206 } },
      { word: 'ручей', feedback: { kind: 'rank', rank: 272 } },
    ])
  })

  it('parses rank-then-word', () => {
    const { state } = parsePaste('299 вода', 'contextno-ru')
    expect(state.observations[0]).toEqual({ word: 'вода', feedback: { kind: 'rank', rank: 299 } })
  })

  it('records rejected words', () => {
    const { state } = parsePaste('смартфон не найдено\nбиткоин ?', 'contextno-ru')
    expect(state.rejected).toEqual(['смартфон', 'биткоин'])
    expect(state.observations).toEqual([])
  })

  it('normalises case and ё', () => {
    const { state } = parsePaste('ЛЁД 966', 'contextno-ru')
    expect(state.observations[0].word).toBe('лед')
  })

  it('reads letters that were copied as a letter and a separate accent', () => {
    expect(parsePaste('чай 12\nёлка 30\n'.normalize('NFD'), 'contextno-ru')).toMatchObject({
      ignored: [], state: { observations: [{ word: 'чай' }, { word: 'елка' }] },
    })
  })

  it('refuses a game of another provider: its numbers mean something else', () => {
    expect(() => parsePaste('{"schemaVersion":1,"providerId":"other","observations":[],"rejected":[]}', 'contextno-ru')).toThrow(/"other"/)
  })

  it('ignores blanks and comments', () => {
    const { state } = parsePaste('# заметка\n\nвода 299\n', 'contextno-ru')
    expect(state.observations).toHaveLength(1)
  })

  it('warns and skips a duplicate word', () => {
    const { state, ignored } = parsePaste('вода 299\nвода 300', 'contextno-ru')
    expect(state.observations).toHaveLength(1)
    expect(ignored).toEqual(['2: вода 300'])
  })

  it.each([
    'озеро abc', 'Основные правила', 'вода 0', 'вода -5', 'вода 3.5', 'вода 99999999999999999999', '299 вода лишнее', '4 / попыток',
  ])('skips "%s" and still reads the rest', (line) => {
    const { state, ignored } = parsePaste(`снег 206\n${line}\nлес 111`, 'contextno-ru')
    expect(state.observations.map((o) => o.word)).toEqual(['снег', 'лес'])
    expect(ignored).toEqual([`2: ${line}`])
  })

  it('reads numbers with spaces or a number sign, words with a hyphen, and notes after "#"', () => {
    const { state, ignored } = parsePaste('вода 1 234\nбизнес-центр\n12 345\nлес №7\nснег 206 # близко\n1 500 поле\n4 попыток', 'contextno-ru')
    expect(state.observations.map((o) => [o.word, o.feedback.kind === 'rank' && o.feedback.rank])).toEqual([
      ['вода', 1234], ['бизнес-центр', 12345], ['лес', 7], ['снег', 206], ['поле', 1500],
    ])
    expect(ignored).toEqual(['7: 4 попыток'])
  })

  it('accepts all rejected markers', () => {
    const markers = ['—', '-', '?', 'не найдено', 'unknown', 'not found']
    for (const marker of markers) {
      const { state } = parsePaste(`слово ${marker}`, 'contextno-ru')
      expect(state.rejected).toContain('слово')
      expect(state.observations).toHaveLength(0)
    }
  })

  it('rejects markers are case-insensitive', () => {
    const { state: state1 } = parsePaste('слово UNKNOWN', 'contextno-ru')
    const { state: state2 } = parsePaste('слово НЕ НАЙДЕНО', 'contextno-ru')
    expect(state1.rejected).toEqual(['слово'])
    expect(state2.rejected).toEqual(['слово'])
  })

  it('parses JSON state', () => {
    const json = JSON.stringify({
      schemaVersion: 1,
      providerId: 'contextno-ru',
      observations: [{ word: 'вода', feedback: { kind: 'rank', rank: 299 } }],
      rejected: [],
    })
    const { state } = parsePaste(json, 'contextno-ru')
    expect(state.observations[0].word).toBe('вода')
  })

  it('preserves providerId in round-trip', () => {
    const { state } = parsePaste('вода 299', 'my-provider')
    const again = parsePaste(serializeState(state), 'my-provider').state
    expect(again.providerId).toBe('my-provider')
  })

  // Finding 3: JSON detection must cover arrays too, and malformed JSON must not leak
  // a bare SyntaxError with no "line N:"-style context.
  it('routes a top-level JSON array through JSON parsing, not the line grammar', () => {
    expect(() => parsePaste('["a","b"]', 'contextno-ru')).toThrow(/object/)
  })

  it('wraps malformed JSON in a clear "invalid JSON" error instead of a raw SyntaxError', () => {
    expect(() => parsePaste('{not valid json', 'contextno-ru')).toThrow(/invalid JSON/i)
  })

  // Finding 5a: CRLF line endings (as pasted from a browser) must not corrupt the last token.
  it('parses lines with Windows CRLF line endings', () => {
    const { state } = parsePaste('вода 299\r\nснег 206\r\n', 'contextno-ru')
    expect(state.observations).toEqual([
      { word: 'вода', feedback: { kind: 'rank', rank: 299 } },
      { word: 'снег', feedback: { kind: 'rank', rank: 206 } },
    ])
  })

  describe('page-dump paste (word and rank on separate lines)', () => {
    it('pairs a word-only line with the integer-only line that follows it', () => {
      const { state, ignored } = parsePaste('вода\n299', 'contextno-ru')
      expect(state.observations).toEqual([{ word: 'вода', feedback: { kind: 'rank', rank: 299 } }])
      expect(ignored).toEqual([])
    })

    it('skips a label line and its dangling value', () => {
      const { state, ignored } = parsePaste('Игра:\nИгра #30\nвода\n299', 'contextno-ru')
      expect(state.observations).toEqual([{ word: 'вода', feedback: { kind: 'rank', rank: 299 } }])
      expect(ignored).toEqual([])
    })

    it('skips a bare label with no following line', () => {
      const { state } = parsePaste('вода\n299\nПопыток:', 'contextno-ru')
      expect(state.observations).toEqual([{ word: 'вода', feedback: { kind: 'rank', rank: 299 } }])
    })

    it('skips lines that cannot be part of a word: emoji, symbols, and stray "#" content', () => {
      const { state, ignored } = parsePaste('🏆\n✕\nИгра #30\nвода\n299', 'contextno-ru')
      expect(state.observations).toEqual([{ word: 'вода', feedback: { kind: 'rank', rank: 299 } }])
      expect(ignored).toEqual([])
    })

    it('warns and skips a word-only line with no following rank', () => {
      const { state, ignored } = parsePaste('подсказка\n\nвода\n299', 'contextno-ru')
      expect(state.observations).toEqual([{ word: 'вода', feedback: { kind: 'rank', rank: 299 } }])
      expect(ignored).toEqual(['1: подсказка'])
    })

    it('warns and skips a multi-word phrase with no rank (page footer/ad text)', () => {
      const { state, ignored } = parsePaste(
        'вода\n299\nПроверить сочинение ЕГЭ',
        'contextno-ru',
      )
      expect(state.observations).toEqual([{ word: 'вода', feedback: { kind: 'rank', rank: 299 } }])
      expect(ignored).toEqual(['3: Проверить сочинение ЕГЭ'])
    })

    it('warns and skips an integer-only line with no preceding word', () => {
      const { state, ignored } = parsePaste('4\nвода\n299', 'contextno-ru')
      expect(state.observations).toEqual([{ word: 'вода', feedback: { kind: 'rank', rank: 299 } }])
      expect(ignored).toEqual(['1: 4'])
    })

    it('silently drops an exact multi-line duplicate (same word, same rank)', () => {
      const { state, ignored } = parsePaste('дерево\n33\nдерево\n33', 'contextno-ru')
      expect(state.observations).toEqual([{ word: 'дерево', feedback: { kind: 'rank', rank: 33 } }])
      expect(ignored).toEqual([])
    })

    it('still warns on a multi-line duplicate with a conflicting rank', () => {
      const { state, ignored } = parsePaste('дерево\n33\nдерево\n40', 'contextno-ru')
      expect(state.observations).toEqual([{ word: 'дерево', feedback: { kind: 'rank', rank: 33 } }])
      expect(ignored).toEqual(['3: дерево 40'])
    })

    it('mixes single-line and multi-line pairs in the same paste', () => {
      const { state, ignored } = parsePaste('лес 111\nполе\n222\nречка: 333', 'contextno-ru')
      expect(state.observations).toEqual([
        { word: 'лес', feedback: { kind: 'rank', rank: 111 } },
        { word: 'поле', feedback: { kind: 'rank', rank: 222 } },
        { word: 'речка', feedback: { kind: 'rank', rank: 333 } },
      ])
      expect(ignored).toEqual([])
    })

    // Verbatim capture from контекстно.рф via Android Chrome's "copy" action: word and
    // rank land on separate lines, wrapped in page chrome (logo, hint button, header
    // labels with their values on the next line, and a trailing ad footer). The most
    // recent guess ("дерево") is additionally repeated as a highlighted row above the
    // list, so it appears twice with the same rank — an exact duplicate, not a conflict.
    const ANDROID_CHROME_DUMP = [
      'КОНТЕКСТНО',
      '',
      '🏆',
      '',
      'подсказка',
      '',
      'Игра:',
      'Игра #30',
      'Попыток:',
      '4',
      'дерево',
      '33',
      'дерево',
      '33',
      'снег',
      '206',
      'вода',
      '299',
      'кот',
      '3612',
      'Проверить сочинение ЕГЭ',
      'Бесплатная проверка сочинений ЕГЭ и ОГЭ по критериям ФИПИ',
      '✕',
    ].join('\n')

    it('extracts exactly the four distinct guesses from the real Android page dump', () => {
      const { state, ignored } = parsePaste(ANDROID_CHROME_DUMP, 'contextno-ru')
      expect(state.observations).toEqual([
        { word: 'дерево', feedback: { kind: 'rank', rank: 33 } },
        { word: 'снег', feedback: { kind: 'rank', rank: 206 } },
        { word: 'вода', feedback: { kind: 'rank', rank: 299 } },
        { word: 'кот', feedback: { kind: 'rank', rank: 3612 } },
      ])
      expect(state.rejected).toEqual([])
      // The trap: "Попыток:" / "4" must never be read as a guess "попыток" ranked 4.
      expect(state.observations.some((o) => o.word === 'попыток')).toBe(false)
      expect(state.observations.some((o) => o.word === 'игра')).toBe(false)
      // Every skipped word-with-no-rank produced a warning, not a thrown error.
      expect(ignored.length).toBeGreaterThan(0)
    })

    it('round-trips the real Android page dump through parsePaste -> serializeState -> parsePaste', () => {
      const first = parsePaste(ANDROID_CHROME_DUMP, 'contextno-ru')
      const again = parsePaste(serializeState(first.state), 'contextno-ru')
      expect(again.state.observations).toEqual(first.state.observations)
      expect(again.state.rejected).toEqual(first.state.rejected)
    })
  })
})

describe('serializeState', () => {
  it('round-trips through parsePaste', () => {
    const { state } = parsePaste('вода 299\nсмартфон не найдено', 'contextno-ru')
    const again = parsePaste(serializeState(state), 'contextno-ru').state
    expect(again.observations).toEqual(state.observations)
    expect(again.rejected).toEqual(state.rejected)
  })

  // Finding 1: similarity feedback (Semantle-family) must survive serialize -> parse
  // with both its kind and its (possibly fractional) value intact.
  it('round-trips similarity feedback, including a fractional score, losslessly', () => {
    const state: SemanticState = {
      schemaVersion: 1,
      providerId: 'semantle-en',
      observations: [
        { word: 'water', feedback: { kind: 'similarity', score: 0.732 } },
        { word: 'ice', feedback: { kind: 'rank', rank: 5 } },
      ],
      rejected: ['distant'],
    }
    const serialized = serializeState(state)
    const { state: again } = parsePaste(serialized, 'semantle-en')
    expect(again.observations).toEqual(state.observations)
    expect(again.rejected).toEqual(state.rejected)
  })

  it('emits JSON when any observation carries similarity feedback', () => {
    const state: SemanticState = {
      schemaVersion: 1,
      providerId: 'semantle-en',
      observations: [{ word: 'water', feedback: { kind: 'similarity', score: 0.732 } }],
      rejected: [],
    }
    expect(serializeState(state).trim().startsWith('{')).toBe(true)
  })
})
