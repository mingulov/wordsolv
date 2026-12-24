import type { JSX } from 'react'
import { useState } from 'react'
import { useI18n } from '../i18n'
import { importProblem, importText } from '../state/importText'
import type { Session } from '../state/types'
import { FileButton } from './FileButton'
import { Sheet } from './Sheet'

interface Props {
  onGame: (session: Session) => void
  /** Everything from "Download my data" was put back, with so many games that were missing here. */
  onRestored: (games: number) => void
  onClose: () => void
}

export function ImportSheet({ onGame, onRestored, onClose }: Props): JSX.Element {
  const i18n = useI18n()
  const { t } = i18n
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)

  const load = (from: string): void => {
    try {
      const result = importText(from)
      if ('session' in result) onGame(result.session)
      else onRestored(result.games)
    } catch (e) {
      setText(from)
      setProblem(importProblem(e, i18n))
    }
  }

  return (
    <Sheet title={t('import.title')} onClose={onClose}>
      <p className="dim">{t('import.hint')}</p>
      <textarea
        data-testid="import-text" rows={8} aria-label={t('import.title')} autoCapitalize="off" spellCheck={false} value={text}
        onChange={(e) => {
          setProblem(null)
          setText(e.target.value)
        }}
      />
      {problem && <p className="banner error" role="alert">{problem}</p>}
      <div className="actions">
        <button className="btn primary" data-testid="import-submit" onClick={() => load(text)}>{t('import.load')}</button>
        <FileButton className="btn" testId="import-file" accept=".txt,.json,text/plain,application/json" onFiles={([file]) => void file.text().then(load)}>{t('import.file')}</FileButton>
      </div>
    </Sheet>
  )
}
