import type { CSSProperties, JSX } from 'react'
import { useEffect, useRef, type ReactNode } from 'react'
import { normalizeWord, type Language } from '@wordsolv/solver-core'
import { useI18n } from '../i18n'
import { Icon } from './Icon'

const KEYS: Record<Language, string[]> = {
  en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  ru: ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю'],
}
/** The same keys on a real keyboard, so that typing works in any layout. */
const CODES = [
  ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'],
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'],
  ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period'],
]

function letterOf(e: KeyboardEvent, language: Language): string | null {
  const typed = e.key.length === 1 ? normalizeWord(language, e.key) : null
  if (typed) return typed
  for (const [row, codes] of CODES.entries()) {
    const at = codes.indexOf(e.code)
    if (at !== -1) return KEYS[language][row][at] ?? null
  }
  return null
}

interface Props {
  language: Language
  length: number
  value: string
  /** Letters that are not in any word that is left. */
  dead: Set<string>
  onChange: (value: string) => void
  onEnter: () => void
  /** Shown between the word and the Enter button. */
  children?: ReactNode
}

/** The word being typed and our own keyboard: the one of the phone would cover the boards. */
export function Entry({ language, length, value, dead, onChange, onEnter, children }: Props): JSX.Element {
  const { t } = useI18n()
  const add = (letter: string): void => {
    if (value.length < length) onChange(value + letter)
  }
  const erase = (): void => onChange(value.slice(0, -1))

  const onKey = useRef<(e: KeyboardEvent) => void>(() => {})
  onKey.current = (e) => {
    const target = e.target as Element | null
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || target?.closest?.('input, textarea, select')) return
    if (e.key === 'Enter') {
      // With an unfinished word, Enter still presses a focused button.
      if (value.length < length) return
      e.preventDefault()
      onEnter()
    } else if (e.key === 'Backspace') {
      erase()
    } else {
      const letter = letterOf(e, language)
      if (letter) add(letter)
    }
  }
  useEffect(() => {
    const listen = (e: KeyboardEvent): void => onKey.current(e)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  return (
    <>
      <div className="entry">
        <div className="cells" style={{ '--len': length } as CSSProperties} role="status" aria-label={`${t('entry.word')}: ${value}`} data-testid="entry">
          {Array.from({ length }, (_, i) => <i key={i} className={i === value.length ? 'on' : ''}>{value[i]}</i>)}
        </div>
        {children}
        <button className="btn primary square" data-testid="guess-commit" aria-label={t('entry.enter')} onClick={onEnter}>
          <Icon name="enter" />
        </button>
      </div>
      <div className="keyboard" style={{ '--keys': KEYS[language][0].length } as CSSProperties} onPointerDown={(e) => e.preventDefault()}>
        {KEYS[language].map((row, r) => (
          <div className="kb-row" key={row}>
            {Array.from(row, (k) => (
              <button key={k} data-testid={`kb-${k}`} className={dead.has(k) ? 'dead' : ''} onClick={() => add(k)}>{k}</button>
            ))}
            {r === KEYS[language].length - 1 && (
              <button className="kb-wide" data-testid="kb-erase" aria-label={t('entry.delete')} onClick={erase}><Icon name="erase" /></button>
            )}
          </div>
        ))}
      </div>
    </>
  )
}
