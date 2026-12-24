import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultSettings, loadSettings } from './settingsStore'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

it('replaces unknown values by defaults and keeps the rest', () => {
  localStorage.setItem('wordsolv:settings', JSON.stringify({ uiLang: 'de', theme: 'neon', glyphs: 'yes', modeOverride: 7 }))
  expect(loadSettings()).toEqual(defaultSettings())
  localStorage.setItem('wordsolv:settings', JSON.stringify({ uiLang: 'ru', theme: 'dark', future: 1 }))
  expect(loadSettings()).toMatchObject({ uiLang: 'ru', theme: 'dark', glyphs: false, future: 1 })
})

it.each(['null', '[]', '5', '{'])('survives %s', (raw) => {
  localStorage.setItem('wordsolv:settings', raw)
  expect(loadSettings()).toMatchObject(defaultSettings())
})
