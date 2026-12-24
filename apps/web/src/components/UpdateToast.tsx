import type { JSX } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useI18n } from '../i18n'

export function UpdateToast(): JSX.Element | null {
  const { t } = useI18n()
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  if (!needRefresh) return null
  return (
    <div className="notice" role="status">
      <span>{t('update.available')}</span>
      <button data-testid="update-later" onClick={() => setNeedRefresh(false)}>{t('update.later')}</button>
      <button data-testid="update-now" onClick={() => void updateServiceWorker(true)}>{t('update.reload')}</button>
    </div>
  )
}
