import type { JSX, ReactNode } from 'react'

interface Props {
  className: string
  label?: string
  testId: string
  onPictures: (pictures: Blob[]) => void
  children: ReactNode
}

/** Looks like a button and opens the phone's choice of pictures. */
export function PictureButton({ className, label, testId, onPictures, children }: Props): JSX.Element {
  return (
    <label className={`picture ${className}`}>
      <input
        type="file" accept="image/*" multiple aria-label={label} data-testid={testId}
        onChange={(e) => {
          const pictures = Array.from(e.target.files ?? [])
          e.target.value = '' // so that the same picture can be chosen again
          if (pictures.length > 0) onPictures(pictures)
        }}
      />
      {children}
    </label>
  )
}
