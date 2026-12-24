import type { JSX } from 'react'
import { useState } from 'react'
import { normalizeWord } from '@wordsolv/solver-core'
import { useSettings } from '../App'
import { useI18n } from '../i18n'
import { openingsKey } from '../state/settingsStore'
import type { GameKind } from '../state/types'
import { Sheet } from './Sheet'

/** The words the user always starts with, for one language and word length. */
export function OpeningsSheet({ game, onClose }: { game: GameKind; onClose: () => void }): JSX.Element {
  const { t, n } = useI18n()
  const { settings, update } = useSettings()
  const key = openingsKey(game)
  const [text, setText] = useState((settings.openings[key] ?? []).join(' '))
  const [bad, setBad] = useState(false)

  const save = (): void => {
    const words = text.split(/[\s,]+/).filter(Boolean).map((w) => normalizeWord(game.language, w))
    if (words.some((w) => w === null || w.length !== game.wordLength)) {
      setBad(true)
      return
    }
    update({ openings: { ...settings.openings, [key]: [...new Set(words as string[])] } })
    onClose()
  }

  return (
    <Sheet title={t('openings.title')} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <p className="dim">{t('openings.hint')}</p>
        <input
          type="text" data-testid="openings-text" value={text} aria-label={t('openings.title')} aria-invalid={bad}
          autoCapitalize="off" autoComplete="off" spellCheck={false}
          onChange={(e) => {
            setText(e.target.value)
            setBad(false)
          }}
        />
        {bad && <p className="banner error" role="alert">{t('openings.bad', { letters: n('n.letters', game.wordLength) })}</p>}
        <div className="actions">
          <button className="btn primary" type="submit" data-testid="openings-save">{t('openings.save')}</button>
        </div>
      </form>
    </Sheet>
  )
}
