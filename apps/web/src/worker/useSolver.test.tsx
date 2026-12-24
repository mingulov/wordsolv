import { act, renderHook } from '@testing-library/react'
import { newGame } from '@wordsolv/solver-core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { WorkerReply } from './protocol'
import { useSolver } from './useSolver'

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage: ((e: MessageEvent<WorkerReply>) => void) | null = null
  onerror: ((e: unknown) => void) | null = null
  posted: unknown[] = []
  constructor() {
    FakeWorker.instances.push(this)
  }
  postMessage(m: unknown): void {
    this.posted.push(m)
  }
  terminate(): void {}
  emit(reply: WorkerReply): void {
    this.onmessage?.({ data: reply } as MessageEvent<WorkerReply>)
  }
}

beforeEach(() => {
  FakeWorker.instances = []
  vi.stubGlobal('Worker', FakeWorker)
})
afterEach(() => { vi.unstubAllGlobals() })

const state = newGame('ru', 5, 4)
const RESULT = { result: { suggestions: [], boards: [] }, contradictions: [], unknownGuesses: [] }
const worker = (): FakeWorker => FakeWorker.instances.at(-1)!

it('delivers the latest result, drops stale replies, and adds the details later', () => {
  const { result } = renderHook(() => useSolver())
  act(() => result.current.requestSuggest(state))
  act(() => result.current.requestSuggest(state))
  expect(worker().posted[1]).toMatchObject({ id: 2, dictUrl: '/dict/ru-5.txt', m0Url: '/dict/ru-5.m0.bin' })
  act(() => worker().emit({ id: 1, type: 'result', ...RESULT }))
  expect(result.current.reply).toBeNull()
  act(() => worker().emit({ id: 2, type: 'result', ...RESULT }))
  expect(result.current.reply).toMatchObject({ ratings: null, repairs: [] })
  expect(result.current.replyState).toBe(state)
  act(() => worker().emit({ id: 2, type: 'details', ratings: [], repairs: [{ board: 0 } as never] }))
  expect(result.current.reply).toMatchObject({ ratings: [], repairs: [{ board: 0 }] })
})

it('respawns once on crash and reposts the latest request', () => {
  const { result } = renderHook(() => useSolver())
  act(() => result.current.requestSuggest(state))
  act(() => worker().onerror?.({}))
  expect(FakeWorker.instances).toHaveLength(2)
  expect(worker().posted).toHaveLength(1)
  act(() => worker().onerror?.({}))
  expect(result.current.error).toBe('engine')
})

it('surfaces progress and error replies for the current id', () => {
  const { result } = renderHook(() => useSolver())
  act(() => result.current.requestSuggest(state))
  act(() => worker().emit({ id: 1, type: 'progress', message: 'loading-dictionary' }))
  expect(result.current.progress).toBe('loading-dictionary')
  act(() => worker().emit({ id: 1, type: 'error', message: 'network' }))
  expect(result.current).toMatchObject({ error: 'network', progress: null })
})
