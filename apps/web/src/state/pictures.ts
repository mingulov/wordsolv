import { useEffect, useRef } from 'react'
import type { ReadReply, ReadRequest } from '../worker/reader.worker'

const TIMEOUT_MS = 60_000

/** Read one picture in a worker of its own: a picture takes a lot of memory, and this way all of it is returned. */
export function readPicture(picture: Blob): Promise<ReadReply> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('../worker/reader.worker.ts', import.meta.url), { type: 'module' })
    const finish = (reply: ReadReply): void => {
      clearTimeout(timer)
      worker.terminate()
      resolve(reply)
    }
    const timer = setTimeout(() => finish({ error: 'broken' }), TIMEOUT_MS)
    worker.onmessage = (e: MessageEvent<ReadReply>) => finish(e.data)
    worker.onerror = () => finish({ error: 'broken' })
    worker.postMessage({ picture, dictBase: `${import.meta.env.BASE_URL}dict/` } satisfies ReadRequest)
  })
}

const isPicture = (type: string): boolean => type.startsWith('image/')

/** Pictures pasted with the keyboard, for example after a screenshot on a computer. */
export function usePastedPictures(onPictures: (pictures: Blob[]) => void): void {
  const latest = useRef(onPictures)
  latest.current = onPictures
  useEffect(() => {
    const paste = (e: ClipboardEvent): void => {
      const pictures = Array.from(e.clipboardData?.files ?? []).filter((f) => isPicture(f.type))
      if (pictures.length === 0) return
      e.preventDefault()
      latest.current(pictures)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [])
}

/** Whether a button can read the clipboard. The browser asks the user first. */
export const canPastePicture = (): boolean => typeof navigator.clipboard?.read === 'function'

export async function pastePictures(): Promise<Blob[]> {
  try {
    const items = await navigator.clipboard.read()
    const found = items.flatMap((item) => item.types.filter(isPicture).slice(0, 1).map((type) => item.getType(type)))
    return await Promise.all(found)
  } catch {
    return [] // not allowed, or nothing there
  }
}

const SHARED = 'shared-pictures'

/** Pictures that another app shared with this one; `public/sw-extra.js` puts them there. They are given out once. */
export async function takeSharedPictures(): Promise<Blob[]> {
  try {
    const cache = await caches.open(SHARED)
    const pictures = await Promise.all((await cache.matchAll()).map((r) => r.blob()))
    await caches.delete(SHARED)
    return pictures
  } catch {
    return []
  }
}
