import { serializeGameFile, type GameState } from '@wordsolv/solver-core'

const LOAD = '#/load/'

/** An address that contains the whole game, so it needs no server. */
export function linkTo(game: GameState): string {
  const text = serializeGameFile(game).replace(/^#.*\n/, '')
  const bytes = String.fromCharCode(...new TextEncoder().encode(text))
  const code = btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  return new URL(import.meta.env.BASE_URL + LOAD + code, location.href).href
}

/** The text of the game in such an address, or null if it is another address. A damaged one gives a text without a game. */
export function gameInLink(hash: string): string | null {
  if (!hash.startsWith(LOAD)) return null
  try {
    const bytes = atob(hash.slice(LOAD.length).replaceAll('-', '+').replaceAll('_', '/'))
    return new TextDecoder().decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0)))
  } catch {
    return ''
  }
}
