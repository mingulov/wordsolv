import type { I18n } from '../i18n'
import type { GameKind } from './types'

const NAMES: Record<string, string> = {
  'ru-5x1': 'Вордли', 'ru-5x4': 'Квордли',
  'en-5x1': 'Wordle', 'en-5x2': 'Dordle', 'en-5x4': 'Quordle', 'en-5x8': 'Octordle', 'en-5x16': 'Sedecordle',
}

const nameOf = (g: GameKind): string | undefined => NAMES[`${g.language}-${g.wordLength}x${g.boardCount}`]

export const gameName = (g: GameKind, { n }: I18n): string => nameOf(g) ?? n('n.boards', g.boardCount)

/** What the name leaves out. */
export function gameDetails(g: GameKind, { n, lang }: I18n): string {
  const letters = n('n.letters', g.wordLength)
  if (nameOf(g)) return `${n('n.boards', g.boardCount)} · ${letters}`
  return g.language === lang ? letters : `${letters} · ${g.language.toUpperCase()}`
}
