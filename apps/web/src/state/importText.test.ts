import { newGame, scoreGuess, serializeGameFile, serializeGameState } from '@wordsolv/solver-core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { translator } from '../i18n'
import { importProblem, importText } from './importText'
import { ownData } from './ownData'
import { loadSessions, newSession, saveSession } from './sessionStore'
import { loadSettings, saveSettings } from './settingsStore'
import type { Session } from './types'

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

const game = newGame('ru', 5, 4)
game.guesses.push('терка')
game.boards.forEach((b, i) => b.feedback.push(scoreGuess('терка', ['жинка', 'курка', 'силка', 'виток'][i])))
const imported = (text: string): Session => {
  const result = importText(text)
  if (!('session' in result)) throw new Error('not a game')
  return result.session
}
/** What the user reads after a failed import. */
const problem = (text: string, lang: 'ru' | 'en' = 'ru'): string => {
  try {
    importText(text)
  } catch (e) {
    return importProblem(e, translator(lang))
  }
  return 'no problem'
}

it('reads the text format and the JSON that older versions of the app exported', () => {
  expect(imported(serializeGameFile(game)).state).toEqual(game)
  expect(imported(` ${serializeGameState(game)}\n`).state).toEqual(game)
  expect(imported(serializeGameFile(game)).id).not.toBe(imported(serializeGameFile(game)).id)
})

it('still reads files that name a solver mode', () => {
  expect(imported(`mode deep\n${serializeGameFile(game)}`).state).toEqual(game)
})

it('brings back everything from "Download my data", without losing newer games', () => {
  const [a, b] = [newSession({ language: 'ru', wordLength: 5, boardCount: 4 }), newSession({ language: 'en', wordLength: 5, boardCount: 1 })]
  saveSession({ ...a, updatedAt: 100 })
  saveSession({ ...b, updatedAt: 100 })
  saveSettings({ ...loadSettings(), openings: { 'ru-5': ['салон'] } })
  localStorage.setItem('wordsolv.semantic.v1', '{"schemaVersion":1,"providerId":"contextno-ru","observations":[],"rejected":["слово"]}')
  const backup = JSON.stringify(ownData())

  localStorage.clear()
  saveSession({ ...a, state: game, updatedAt: 200 }) // played on after the download
  expect(importText(backup)).toEqual({ games: 1 })
  expect(loadSessions()).toHaveLength(2)
  expect(loadSessions().find((s) => s.id === a.id)!.state).toEqual(game)
  expect(loadSettings().openings['ru-5']).toEqual(['салон'])
  expect(localStorage.getItem('wordsolv.semantic.v1')).toContain('слово')
})

it('adds the learned and refused words of a download to the ones that are here', () => {
  saveSettings({ ...loadSettings(), theme: 'dark', openings: { 'ru-5': ['салон'], 'en-5': ['crane'] }, refused: { 'ru-5': ['силон'] }, contextoRefused: ['вот'] })
  const backup = JSON.stringify(ownData())
  saveSettings({ ...loadSettings(), theme: 'light', openings: { 'ru-5': ['терка'], 'en-4': ['tale'] }, refused: { 'ru-5': ['ландо', 'силон'], 'en-5': ['aalii'] }, learned: { 'ru-5': ['кринж'] }, contextoRefused: ['это'] })
  importText(backup)
  expect(loadSettings()).toMatchObject({
    theme: 'dark', openings: { 'ru-5': ['салон'], 'en-5': ['crane'], 'en-4': ['tale'] },
    refused: { 'ru-5': ['ландо', 'силон'], 'en-5': ['aalii'] }, learned: { 'ru-5': ['кринж'] }, contextoRefused: ['это', 'вот'],
  })
})

it('explains in the language of the user what is wrong, and where', () => {
  const head = 'lang ru\nlen 5\nboards 2\n'
  expect(problem('привет, как дела')).toMatch(/^Это не похоже на сохранённую игру/)
  expect(problem('')).toMatch(/^Это не похоже на сохранённую игру/)
  expect(problem(`${head}терка ----- --?--`)).toBe('Строка 4: поле 2: непонятный знак «?»')
  expect(problem(`${head}терка -----`)).toMatch(/^Строка 4: .*1.*2/)
  expect(problem(`${head}терка -----`, 'en')).toMatch(/^Line 4: .*1.*2/)
  expect(problem('format 2\nlang ru')).toMatch(/более новая версия/)
  expect(problem(serializeGameState(game).replace('"schemaVersion":1', '"schemaVersion":2'))).toMatch(/более новая версия/)
  for (const text of ['{"a":1}', '{broken', serializeGameState(game).replace('"wordLength":5', '"wordLength":0')]) expect(problem(text)).toMatch(/повреждён/)
})

it('works on a page that was opened over plain http', () => {
  vi.stubGlobal('crypto', { getRandomValues: <T extends Uint8Array>(a: T): T => a.fill(7) }) // randomUUID exists only over https
  expect(imported(serializeGameFile(game)).id).toMatch(/^[0-9a-f-]{8,}$/)
  expect(newSession({ language: 'ru', wordLength: 5, boardCount: 4 }).id).toMatch(/^[0-9a-f-]{8,}$/)
})
