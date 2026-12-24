import { serializeGameFile, type GameState } from '@wordsolv/solver-core'
import { version } from '../../package.json'

export const VERSION = version

const errors: string[] = []

/** Remember an error for a bug report. Nothing is sent anywhere. */
export function noteError(error: unknown): void {
  const text = error instanceof Error ? error.stack || String(error) : String(error)
  errors.push(`${new Date().toISOString()} ${text}`)
  if (errors.length > 5) errors.shift()
}

/** What we need to know to find a bug. `game`: the game that was open. */
export function bugReport(game?: GameState): string {
  // The name of the main file tells exactly which build this is.
  const build = /index-([\w-]+)\.js/.exec(document.querySelector<HTMLScriptElement>('script[type=module]')?.src ?? '')?.[1] ?? 'dev'
  const installed = window.matchMedia?.('(display-mode: standalone)').matches ? 'installed' : 'in the browser'
  return [
    `wordsolv ${VERSION} (${build}), ${installed}`,
    navigator.userAgent,
    `${innerWidth}x${innerHeight} at ${devicePixelRatio}, ${navigator.languages?.join(' ')}, ${navigator.onLine ? 'online' : 'offline'}`,
    ...(errors.length > 0 ? ['', ...errors] : []),
    ...(game ? ['', serializeGameFile(game)] : []),
  ].join('\n')
}
