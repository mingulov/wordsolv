import type { JSX } from 'react'

const PATHS = {
  back: <path d="M15 5l-7 7 7 7" />,
  undo: <path d="M9 4 4 9l5 5M4 9h10a6 6 0 0 1 0 12h-3" />,
  redo: <path d="m15 4 5 5-5 5M20 9H10a6 6 0 0 0 0 12h3" />,
  more: <path d="M12 5v.01M12 12v.01M12 19v.01" strokeWidth="3.4" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  enter: <path d="M5 12.5 9.5 17 19 7.5" />,
  erase: <path d="M9 6h11v12H9l-6-6zM12 9.5l5 5M17 9.5l-5 5" />,
  settings: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5" />,
  trash: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />,
  camera: <path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z" />,
  copy: <path d="M9 9h11v11H9zM15 9V4H4v11h5" />,
} as const

export function Icon({ name }: { name: keyof typeof PATHS }): JSX.Element {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}
