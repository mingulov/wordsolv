import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { deleteOwnData, ownData } from './ownData'
import { read, write } from './storage'

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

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

it('includes and deletes what is only in memory, because the storage is full', async () => {
  localStorage.setItem('wordsolv:sessions', 'old')
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError') })
  write('wordsolv:sessions', 'new')
  write('wordsolv:settings', 'only here')
  expect(ownData()).toEqual({ 'wordsolv:sessions': 'new', 'wordsolv:settings': 'only here' })
  await deleteOwnData()
  expect(ownData()).toEqual({})
  expect(read('wordsolv:sessions')).toBeNull()
})
