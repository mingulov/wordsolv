import { read, write } from './storage'
import type { Settings } from './types'

const KEY = 'wordsolv:settings'

const ALLOWED: { [K in keyof Settings]: readonly Settings[K][] } = {
  uiLang: ['en', 'ru'],
  theme: ['auto', 'light', 'dark'],
  glyphs: [false, true],
  modeOverride: ['auto', 'deep', 'lite'],
}

export function defaultSettings(): Settings {
  const ru = typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('ru')
  return { uiLang: ru ? 'ru' : 'en', theme: 'auto', glyphs: false, modeOverride: 'auto' }
}

export function loadSettings(): Settings {
  const defaults = defaultSettings()
  let stored: unknown = null
  try {
    stored = JSON.parse(read(KEY) ?? 'null')
  } catch {
    /* damaged: use the defaults */
  }
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return defaults
  const merged: Record<string, unknown> = { ...defaults, ...stored }
  for (const [key, allowed] of Object.entries(ALLOWED))
    if (!(allowed as readonly unknown[]).includes(merged[key])) merged[key] = defaults[key as keyof Settings]
  return merged as unknown as Settings
}

export function saveSettings(settings: Settings): void {
  write(KEY, JSON.stringify(settings))
}
