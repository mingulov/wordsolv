import { read, remove, storedKeys } from './storage'

/** Everything this app keeps on the device. Other projects share the same web origin, so never touch anything else. */
const OWN_KEY = /^wordsolv[:.]/
const OWN_CACHES = ['dict-assets', 'move1-books', 'first-moves', 'semantic-vectors', 'semantic-meta', 'shared-pictures']

export function ownData(): Record<string, string> {
  return Object.fromEntries(storedKeys().filter((key) => OWN_KEY.test(key)).map((key) => [key, read(key) ?? '']))
}

export async function deleteOwnData(): Promise<void> {
  for (const key of Object.keys(ownData())) remove(key)
  try {
    const scope = new URL(import.meta.env.BASE_URL, location.href).href
    const names = (await caches.keys()).filter((n) => OWN_CACHES.includes(n) || n.endsWith(`-${scope}`))
    await Promise.all(names.map((n) => caches.delete(n)))
    await (await navigator.serviceWorker.getRegistration())?.unregister() // the next visit installs a complete one
  } catch {
    /* no caches in this browser or in private mode */
  }
}

export function saveFile(name: string, text: string): void {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000) // some browsers start the download late
}

export function downloadOwnData(): void {
  saveFile('wordsolv-data.json', JSON.stringify(ownData(), null, 1))
}
