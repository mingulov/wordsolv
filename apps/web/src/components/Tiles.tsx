import type { I18n } from '../i18n'

const NAME = ['tile.gray', 'tile.yellow', 'tile.green'] as const

export const colourAt = (pattern: number, pos: number): number => Math.floor(pattern / 3 ** pos) % 3

export const colourName = (colour: number, t: I18n['t']): string => t(NAME[colour])

/** "терка: т — нет в слове, …" for screen readers. */
export function describeRow(word: string, pattern: number, t: I18n['t']): string {
  return `${word}: ${Array.from(word, (ch, pos) => `${ch} — ${colourName(colourAt(pattern, pos), t)}`).join(', ')}`
}
