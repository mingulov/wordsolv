import { expect, it } from 'vitest'
import { newGame } from '@wordsolv/solver-core'
import { dictUrlFor, m0UrlFor } from './types'

it('the scores of the first word lie beside the dictionary', () => {
  const s = newGame('ru', 5, 4)
  expect(m0UrlFor(s)).toBe(dictUrlFor(s).replace(/\.txt$/, '.m0.bin'))
})
