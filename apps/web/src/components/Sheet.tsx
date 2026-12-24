import type { JSX, ReactNode } from 'react'
import { useEffect, useRef } from 'react'
import { useI18n } from '../i18n'
import { Icon } from './Icon'

/** A dialog: at the bottom of a phone screen, in the middle of a large one. Escape and a tap outside close it. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }): JSX.Element {
  const { t } = useI18n()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    if (dialog.showModal && !dialog.open) dialog.showModal()
    else dialog.setAttribute('open', '')
    return () => dialog.close?.()
  }, [])
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <button className="ico" data-testid="sheet-close" aria-label={t('dialog.close')} onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
