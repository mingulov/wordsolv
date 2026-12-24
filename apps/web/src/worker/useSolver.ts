import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameState } from '@wordsolv/solver-core'
import { dictUrlFor, m0UrlFor } from '../state/types'
import type { ErrorReply, ProgressReply, Reply, SuggestRequest, WorkerReply } from './protocol'

export interface SolverHook {
  reply: Reply | null
  /** the exact state `reply` was computed for */
  replyState: GameState | null
  progress: ProgressReply['message'] | null
  error: ErrorReply['message'] | null
  requestSuggest: (state: GameState, refused?: string[], learned?: string[], firstWord?: string) => void
}

export function useSolver(): SolverHook {
  const workerRef = useRef<Worker | null>(null)
  const idRef = useRef(0)
  const lastReq = useRef<SuggestRequest | null>(null)
  const retried = useRef(false)
  const [answer, setAnswer] = useState<{ reply: Reply; state: GameState } | null>(null)
  const [progress, setProgress] = useState<ProgressReply['message'] | null>(null)
  const [error, setError] = useState<ErrorReply['message'] | null>(null)

  const spawn = useCallback((): Worker => {
    const w = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const msg = e.data
      if (msg.id !== idRef.current) return // stale reply
      setProgress(msg.type === 'progress' ? msg.message : null)
      if (msg.type === 'progress') return
      if (msg.type === 'error') return setError(msg.message)
      retried.current = false
      if (msg.type === 'details') return setAnswer((a) => a && { ...a, reply: { ...a.reply, ratings: msg.ratings, repairs: msg.repairs } })
      const { result, contradictions, unknownGuesses } = msg
      setError(null)
      setAnswer({ reply: { result, contradictions, unknownGuesses, ratings: null, repairs: [] }, state: lastReq.current!.state })
    }
    w.onerror = () => {
      w.terminate()
      workerRef.current = null
      if (retried.current) {
        setProgress(null)
        setError('engine')
      } else {
        retried.current = true
        workerRef.current = spawn()
        workerRef.current.postMessage(lastReq.current)
      }
    }
    return w
  }, [])

  useEffect(() => () => workerRef.current?.terminate(), [])

  const requestSuggest = useCallback(
    (state: GameState, refused: string[] = [], learned: string[] = [], firstWord?: string) => {
      workerRef.current ??= spawn()
      lastReq.current = { id: ++idRef.current, type: 'suggest', state, refused, learned, firstWord, dictUrl: dictUrlFor(state), m0Url: m0UrlFor(state) }
      workerRef.current.postMessage(lastReq.current)
    },
    [spawn],
  )

  return { reply: answer?.reply ?? null, replyState: answer?.state ?? null, progress, error, requestSuggest }
}
