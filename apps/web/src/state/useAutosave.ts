import { useEffect, useRef, useState } from 'react'
import type { SaveResult } from './storage'

export type SaveStatus = 'ok' | 'failed' | 'newer'

interface Store<T> {
  save: (value: T) => SaveResult<T>
  /** What another window saved since this one last looked, or null. */
  changed: () => T | null
  adopt: (theirs: T) => void
}

/** Save every change at once, and take over changes made in other windows instead of overwriting them. */
export function useAutosave<T extends object>(value: T, store: Store<T>): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>('ok')
  const latest = useRef(store)
  latest.current = store

  useEffect(() => {
    const result = latest.current.save(value)
    if (typeof result === 'object') latest.current.adopt(result)
    else setStatus(result)
  }, [value])

  useEffect(() => {
    const check = (): void => {
      const theirs = latest.current.changed()
      if (theirs) latest.current.adopt(theirs)
    }
    window.addEventListener('storage', check)
    document.addEventListener('visibilitychange', check) // a window that was asleep gets no storage events
    return () => {
      window.removeEventListener('storage', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  return status
}
