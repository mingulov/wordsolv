import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import { useI18n } from '../i18n'
import { Sheet } from './Sheet'

export function AboutDialog({ onClose }: { onClose: () => void }): JSX.Element {
  const { t } = useI18n()
  const [sources, setSources] = useState('…')
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}dict/SOURCES.md`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setSources)
      .catch((e: Error) => setSources(e.message))
  }, [])
  return (
    <Sheet title={t('dialog.about')} onClose={onClose}>
      <p>{t('app.about')}</p>
      <h3>{t('about.sources')}</h3>
      <pre>{sources}</pre>
    </Sheet>
  )
}
