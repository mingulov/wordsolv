/** Give up when nothing arrives for so long. A slow download is fine, a dead one is not. */
const SILENCE_MS = 20_000

export class DownloadError extends Error {}

/** Download a file and tell how many bytes have arrived. Fails with a DownloadError. */
export async function download(url: string, onProgress: (bytes: number) => void = () => {}): Promise<Uint8Array<ArrayBuffer>> {
  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const alive = (): void => {
    clearTimeout(timer)
    timer = setTimeout(() => abort.abort(), SILENCE_MS)
  }
  try {
    onProgress(0)
    alive()
    const res = await fetch(url, { signal: abort.signal })
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
    const chunks: Uint8Array[] = []
    let size = 0
    for (const reader = res.body.getReader(); ; ) {
      const { done, value } = await reader.read()
      if (done) break
      alive()
      chunks.push(value)
      size += value.length
      onProgress(size)
    }
    const all = new Uint8Array(size)
    let at = 0
    for (const c of chunks) {
      all.set(c, at)
      at += c.length
    }
    return all
  } catch (e) {
    throw new DownloadError(`${url}: ${String(e)}`)
  } finally {
    clearTimeout(timer)
  }
}
