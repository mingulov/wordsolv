// localStorage that never throws. When the browser blocks it or it is full, values stay in memory for this visit.
const memory = new Map<string, string>()
const QUARANTINE = 'wordsolv:quarantine'

/**
 * `ok`: saved. `failed`: only kept in memory. `newer`: the stored data belongs to a newer version of the app and was not touched.
 * Anything else is the copy that another window saved in the meantime; it was not overwritten.
 */
export type SaveResult<T> = 'ok' | 'failed' | 'newer' | T

export function read(key: string): string | null {
  const kept = memory.get(key)
  if (kept !== undefined) return kept
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function write(key: string, value: string): 'ok' | 'failed' {
  try {
    localStorage.setItem(key, value)
    memory.delete(key)
    return 'ok'
  } catch {
    memory.set(key, value)
    return 'failed'
  }
}

export function remove(key: string): void {
  memory.delete(key)
  try {
    localStorage.removeItem(key)
  } catch {
    /* blocked: there is nothing stored */
  }
}

/** The names of all values, also of those that are only in memory. */
export function storedKeys(): string[] {
  let stored: string[] = []
  try {
    stored = Object.keys(localStorage)
  } catch {
    /* blocked */
  }
  return [...new Set([...stored, ...memory.keys()])]
}

/** Move data that cannot be read out of the way, but keep a copy (once) for "Download my data". */
export function setAside(key: string, raw: string): void {
  remove(key) // first: the copy may only fit into the space this frees
  const lines = new Set([...(read(QUARANTINE)?.split('\n') ?? []), ...raw.split('\n')])
  write(QUARANTINE, [...lines].join('\n'))
}

/** Ask the browser, once, not to delete our data when space runs short. Most browsers decide without asking the user. */
export function keepStorage(): void {
  const key = 'wordsolv:asked-to-keep'
  if (read(key) || !navigator.storage?.persist) return
  write(key, '1')
  navigator.storage.persist().catch(() => {})
}
