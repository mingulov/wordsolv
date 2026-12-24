import type { JSX, ReactNode } from 'react'

interface Props {
  className: string
  label?: string
  testId: string
  /** Kinds of files; without it, any number of pictures. */
  accept?: string
  onFiles: (files: File[]) => void
  children: ReactNode
}

/** Looks like a button and opens the phone's choice of files. */
export function FileButton({ className, label, testId, accept = 'image/*', onFiles, children }: Props): JSX.Element {
  return (
    <label className={`picture ${className}`}>
      <input
        type="file" accept={accept} multiple={accept === 'image/*'} aria-label={label} data-testid={testId}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = '' // so that the same file can be chosen again
          if (files.length > 0) onFiles(files)
        }}
      />
      {children}
    </label>
  )
}
