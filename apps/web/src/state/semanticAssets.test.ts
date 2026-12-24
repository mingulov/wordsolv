import { statSync } from 'node:fs'
import { expect, it } from 'vitest'
import { VECTORS_BYTES } from './semanticAssets'

it('knows the size of the big data file', () => {
  expect(statSync('../../packages/semantic-core/dict/assets/ru.vec.bin').size).toBe(VECTORS_BYTES)
})
