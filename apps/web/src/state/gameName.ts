import type { I18n } from '../i18n'
import type { GameKind } from './types'

const NAMES: Record<string, string> = {
  'ru-5x1': 'Вордли', 'ru-5x4': 'Квордли',
  'en-5x1': 'Wordle', 'en-5x2': 'Dordle', 'en-5x4': 'Quordle', 'en-5x8': 'Octordle', 'en-5x16': 'Sedecordle', 'en-5x32': 'Duotrigordle',
}

/** Equal for two games of the same kind. The number of guesses does not count. */
export const kindKey = (g: GameKind): string =>
  `${g.language}-${g.wordLength}x${g.boardCount}${g.hard ? '-hard' : ''}${g.oneByOne ? '-one-by-one' : ''}${g.practice ? '-practice' : ''}`

const nameOf = (g: GameKind): string | undefined => NAMES[`${g.language}-${g.wordLength}x${g.boardCount}`]

export const gameName = (g: GameKind, { n }: I18n): string => nameOf(g) ?? n('n.boards', g.boardCount)

/** What the name leaves out. */
export function gameDetails(g: GameKind, { n, t, lang }: I18n): string {
  const letters = n('n.letters', g.wordLength)
  const extras = [g.hard && t('kind.hard'), g.oneByOne && t('kind.oneByOne'), g.practice && t('kind.practice')]
  const parts = nameOf(g) ? [n('n.boards', g.boardCount), letters] : [letters, g.language !== lang && g.language.toUpperCase()]
  return [...parts, ...extras].filter(Boolean).join(' · ')
}
