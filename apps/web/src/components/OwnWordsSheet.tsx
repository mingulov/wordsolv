import type { JSX } from 'react'
import { useState } from 'react'
import { normalizeWord } from '@wordsolv/solver-core'
import { useSettings } from '../App'
import { useI18n } from '../i18n'
import { wordsKey } from '../state/settingsStore'
import type { GameKind } from '../state/types'
import { Sheet } from './Sheet'

const LISTS = ['openings', 'refused', 'learned'] as const
type List = (typeof LISTS)[number]

/** The user's own words for one language and length: first words, words that the game refuses, and answers that we didn't know. */
export function OwnWordsSheet({ game, onClose }: { game: GameKind; onClose: () => void }): JSX.Element {
  const { t, n } = useI18n()
  const { settings, update } = useSettings()
  const key = wordsKey(game)
  const [texts, setTexts] = useState(() => Object.fromEntries(LISTS.map((l) => [l, (settings[l][key] ?? []).join(' ')])) as Record<List, string>)
  const [bad, setBad] = useState<List | null>(null)

  const save = (): void => {
    const lists = LISTS.map((list) => [list, texts[list].split(/[\s,]+/).filter(Boolean).map((w) => normalizeWord(game.language, w))] as const)
    const wrong = lists.find(([, words]) => words.some((w) => w === null || w.length !== game.wordLength))
    if (wrong) return setBad(wrong[0])
    update(Object.fromEntries(lists.map(([list, words]) => [list, { ...settings[list], [key]: [...new Set(words as string[])] }])))
    onClose()
  }

  return (
    <Sheet title={t('words.title')} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {LISTS.map((list) => (
          <label key={list} className="own">
            <b>{t(`words.${list}`)}</b>
            <small className="dim">{t(`words.${list}Hint`)}</small>
            <input
              type="text" data-testid={`${list}-text`} value={texts[list]} aria-invalid={bad === list}
              autoCapitalize="off" autoComplete="off" spellCheck={false}
              onChange={(e) => {
                setTexts({ ...texts, [list]: e.target.value })
                setBad(null)
              }}
            />
          </label>
        ))}
        {bad && <p className="banner error" role="alert">{t('words.bad', { letters: n('n.letters', game.wordLength) })}</p>}
        <div className="actions">
          <button className="btn primary" type="submit" data-testid="openings-save">{t('words.save')}</button>
        </div>
      </form>
    </Sheet>
  )
}
