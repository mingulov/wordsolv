import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { defaultSettings, loadSettings } from './settingsStore'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

it('replaces unknown values by defaults and keeps the rest', () => {
  localStorage.setItem('wordsolv:settings', JSON.stringify({ uiLang: 'de', theme: 'neon', glyphs: 'yes' }))
  expect(loadSettings()).toEqual(defaultSettings())
  localStorage.setItem('wordsolv:settings', JSON.stringify({ uiLang: 'ru', theme: 'dark', future: 1 }))
  expect(loadSettings()).toMatchObject({ uiLang: 'ru', theme: 'dark', glyphs: false, future: 1 })
})

it.each(['null', '[]', '5', '{'])('survives %s', (raw) => {
  localStorage.setItem('wordsolv:settings', raw)
  expect(loadSettings()).toMatchObject(defaultSettings())
})

it('keeps valid opening words and the last game, and drops impossible ones', () => {
  localStorage.setItem('wordsolv:settings', JSON.stringify({
    openings: { 'ru-5': ['норка', 'силон'], 'ru-4': ['слово'], 'en-5': 'x', 'ru-6': [] },
    last: { language: 'ru', wordLength: 6, boardCount: 2 },
  }))
  const s = loadSettings()
  expect(s.openings).toEqual({ 'ru-5': ['норка', 'силон'], 'ru-6': [] })
  expect(s.last).toEqual({ language: 'ru', wordLength: 6, boardCount: 2 })
  localStorage.setItem('wordsolv:settings', JSON.stringify({ last: { language: 'ru', wordLength: 99, boardCount: 2 } }))
  expect(loadSettings().last).toBeUndefined()
  expect(loadSettings().openings['ru-5']).toEqual(['терка', 'пилон', 'судья'])
})

it('reads the words that the games refused or taught us, and nothing else', () => {
  localStorage.setItem('wordsolv:settings', JSON.stringify({ refused: { 'ru-5': ['силон'], 'ru-4': ['силон'] }, learned: [1], contextoRefused: ['вот', 5] }))
  expect(loadSettings()).toMatchObject({ refused: { 'ru-5': ['силон'] }, learned: {}, contextoRefused: ['вот'] })
})
