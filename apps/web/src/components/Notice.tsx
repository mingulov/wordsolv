import type { JSX } from 'react'
import { useEffect } from 'react'

export interface NoticeContent {
  text: string
  action?: { label: string; run: () => void }
}

const VISIBLE_MS = 10_000

/** A short message that goes away by itself, usually with "Undo". */
export function Notice({ notice, onClose }: { notice: NoticeContent | null; onClose: () => void }): JSX.Element | null {
  useEffect(() => {
    if (!notice) return
    const h = setTimeout(onClose, VISIBLE_MS)
    return () => clearTimeout(h)
  }, [notice])
  if (!notice) return null
  const { text, action } = notice
  return (
    <div className="notice" role="status">
      <span>{text}</span>
      {action && (
        <button
          data-testid="notice-action"
          onClick={() => {
            onClose()
            action.run()
          }}
        >
          {action.label}
        </button>
      )}
    </div>
  )
}
