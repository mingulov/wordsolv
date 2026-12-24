import type { JSX } from 'react'
import { useState } from 'react'
import { serializeGameFile, type GameState } from '@wordsolv/solver-core'
import { useI18n } from '../i18n'
import { copyText } from '../state/clipboard'
import { saveFile } from '../state/ownData'
import { Sheet } from './Sheet'

const twoDigits = (n: number): string => String(n).padStart(2, '0')

/** The game as text, to keep or to send. ImportSheet on the start page reads it back. */
export function ExportSheet({ game, onClose }: { game: GameState; onClose: () => void }): JSX.Element {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const text = serializeGameFile(game)
  const download = (): void => {
    const now = new Date()
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(twoDigits).join('-')
    saveFile(`wordsolv-${game.language}-${game.wordLength}x${game.boardCount}-${day}.txt`, text)
  }
  return (
    <Sheet title={t('export.title')} onClose={onClose}>
      <textarea data-testid="export-text" readOnly rows={8} aria-label={t('export.title')} value={text} />
      <p className="dim">{t('export.hint')}</p>
      <div className="actions">
        <button className="btn primary" data-testid="export-copy" onClick={() => void copyText(text).then(setCopied)}>{t(copied ? 'dialog.copied' : 'dialog.copy')}</button>
        <button className="btn" data-testid="export-download" onClick={download}>{t('export.download')}</button>
      </div>
    </Sheet>
  )
}
