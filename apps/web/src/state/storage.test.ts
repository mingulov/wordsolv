import { afterEach, expect, it, vi } from 'vitest'
import { keepStorage } from './storage'

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

it('asks the browser to keep the data only once, because some browsers show a question', () => {
  const persist = vi.fn(async () => false)
  vi.stubGlobal('navigator', { storage: { persist } })
  keepStorage()
  keepStorage()
  expect(persist).toHaveBeenCalledTimes(1)
})

it('does nothing in browsers that cannot do that', () => {
  vi.stubGlobal('navigator', {})
  expect(keepStorage).not.toThrow()
})
