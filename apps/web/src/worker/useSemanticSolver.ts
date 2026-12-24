import { useCallback, useEffect, useRef, useState } from 'react'
import type { SemanticResult, SemanticState } from '@wordsolv/semantic-core'
import SemanticWorker from './semantic.worker?worker'
import { semanticAssetUrls } from '../state/semanticAssets'
import type { SemanticReply } from './semanticProtocol'

export interface SemanticSolverHook {
  result: SemanticResult | null
  busy: boolean
  /** Bytes of the big data file received so far, while it is being downloaded. */
  loaded: number | null
  error: 'network' | 'engine' | null
  /** The browser has no room to keep the data. */
  notKept: boolean
  retry: () => void
}

export function useSemanticSolver(state: SemanticState, refused: string[], limit: number): SemanticSolverHook {
  const workerRef = useRef<Worker | null>(null)
  const idRef = useRef(0)
  const [result, setResult] = useState<SemanticResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState<number | null>(null)
  const [error, setError] = useState<SemanticSolverHook['error']>(null)

  const [notKept, setNotKept] = useState(false)

  const spawn = (): Worker => {
    const worker = new SemanticWorker()
    const finish = (problem: SemanticSolverHook['error']): void => {
      setBusy(false)
      setLoaded(null)
      setError(problem)
    }
    worker.onmessage = ({ data: reply }: MessageEvent<SemanticReply>) => {
      if ('notKept' in reply) return setNotKept(true)
      if (reply.id !== idRef.current) return // stale reply: a newer request is current
      if ('loaded' in reply) return setLoaded(reply.loaded)
      finish('error' in reply ? reply.error : null)
      if ('result' in reply) setResult(reply.result)
    }
    worker.onerror = () => {
      worker.terminate()
      workerRef.current = null // the next request starts a new one
      finish('engine')
    }
    return worker
  }

  const request = useCallback((): void => {
    setBusy(true)
    setError(null)
    workerRef.current ??= spawn()
    workerRef.current.postMessage({ id: ++idRef.current, state, refused, limit, urls: semanticAssetUrls() })
  }, [state, refused, limit])

  useEffect(request, [request])
  useEffect(() => () => {
    workerRef.current?.terminate()
    workerRef.current = null
  }, [])

  return { result, busy, loaded, error, notKept, retry: request }
}
