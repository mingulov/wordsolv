import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { deleteOwnData, ownData } from './ownData'

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

it('deletes the data and downloads of this app only', async () => {
  localStorage.setItem('wordsolv:sessions', 'a')
  localStorage.setItem('wordsolv.semantic.v1', 'b')
  localStorage.setItem('other-project', 'c')
  const names = ['dict-assets', 'semantic-vectors', `workbox-precache-v2-${location.origin}/`, `workbox-precache-v2-${location.origin}/other/`]
  const deleted: string[] = []
  vi.stubGlobal('caches', { keys: async () => names, delete: async (n: string) => deleted.push(n) })
  expect(ownData()).toEqual({ 'wordsolv:sessions': 'a', 'wordsolv.semantic.v1': 'b' })
  await deleteOwnData()
  expect(Object.keys(localStorage)).toEqual(['other-project'])
  expect(deleted).toEqual(names.slice(0, 3))
})
