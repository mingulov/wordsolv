import type { JSX } from 'react'
import { useI18n } from '../i18n'
import type { SaveStatus } from '../state/useAutosave'

export function StorageWarning({ status }: { status: SaveStatus }): JSX.Element | null {
  const { t } = useI18n()
  if (status === 'ok') return null
  return (
    <p className="banner warn" data-testid="storage-warning">
      {t(status === 'newer' ? 'data.newer' : 'game.storageFull')}
    </p>
  )
}
