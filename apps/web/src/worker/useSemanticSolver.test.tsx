import { act, renderHook } from '@testing-library/react'
import type { SemanticResult, SemanticState } from '@wordsolv/semantic-core'
import { beforeEach, expect, it, vi } from 'vitest'
import type { SemanticReply, SemanticRequest } from './semanticProtocol'
import { useSemanticSolver } from './useSemanticSolver'

const workers = vi.hoisted(() => [] as FakeWorker[])
interface FakeWorker { posted: SemanticRequest[]; onmessage: (e: { data: SemanticReply }) => void; onerror: () => void }
vi.mock('./semantic.worker?worker', () => ({
  default: class {
    posted: SemanticRequest[] = []
    constructor() { workers.push(this as unknown as FakeWorker) }
    postMessage(m: SemanticRequest): void { this.posted.push(m) }
    terminate(): void {}
  },
}))
beforeEach(() => { workers.length = 0 })

const NONE: string[] = []
const state = (): SemanticState => ({ schemaVersion: 1, providerId: 'contextno-ru', observations: [], rejected: [] })
const result = (bestRank: number): SemanticResult => ({ regime: 'exploit', bestRank, suggestions: [], unvectorised: [] })
const reply = (data: SemanticReply): void => act(() => workers.at(-1)!.onmessage({ data }))

it('shows the newest result, and never one that arrives late', () => {
  const { result: hook, rerender } = renderHook(({ s }) => useSemanticSolver(s, NONE, 10), { initialProps: { s: state() } })
  rerender({ s: state() })
  expect(workers[0].posted.map((m) => m.id)).toEqual([1, 2])
  expect(hook.current.busy).toBe(true)
  reply({ id: 2, result: result(2) })
  reply({ id: 1, result: result(1) })
  expect(hook.current).toMatchObject({ busy: false, result: { bestRank: 2 } })
})

it('shows progress, then a problem, and can try again', () => {
  const { result: hook } = renderHook(() => useSemanticSolver(STATE, NONE, 10))
  reply({ id: 1, loaded: 5_000_000 })
  expect(hook.current.loaded).toBe(5_000_000)
  reply({ id: 1, error: 'network' })
  expect(hook.current).toMatchObject({ busy: false, loaded: null, error: 'network' })
  act(() => hook.current.retry())
  expect(hook.current).toMatchObject({ busy: true, error: null })
  reply({ id: 2, result: result(7) })
  expect(hook.current.result?.bestRank).toBe(7)
})

it('starts a new worker after a crash', () => {
  const { result: hook } = renderHook(() => useSemanticSolver(STATE, NONE, 10))
  act(() => workers[0].onerror())
  expect(hook.current.error).toBe('engine')
  act(() => hook.current.retry())
  expect(workers).toHaveLength(2)
  expect(workers[1].posted).toHaveLength(1)
})

const STATE = state()

it('says that the browser cannot keep the data, whenever that turns out', () => {
  const { result: hook } = renderHook(() => useSemanticSolver(STATE, NONE, 10))
  expect(hook.current.notKept).toBe(false)
  reply({ id: 0, notKept: true })
  expect(hook.current.notKept).toBe(true)
})
