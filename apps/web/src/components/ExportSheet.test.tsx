import { fireEvent, render, screen } from '@testing-library/react'
import { newGame, parseGameFile } from '@wordsolv/solver-core'
import { afterEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n'
import { saveFile } from '../state/ownData'
import { ExportSheet } from './ExportSheet'

vi.mock('../state/ownData', () => ({ saveFile: vi.fn() }))
afterEach(() => vi.useRealTimers())

it('shows the game as text and downloads it under a name that tells which game it is', () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 24, 23, 30), toFake: ['Date'] })
  const game = newGame('ru', 5, 4)
  render(<I18nProvider lang="en"><ExportSheet game={game} onClose={() => {}} /></I18nProvider>)
  const text = screen.getByTestId<HTMLTextAreaElement>('export-text').value
  expect(parseGameFile(text).state).toEqual(game)
  fireEvent.click(screen.getByTestId('export-download'))
  expect(saveFile).toHaveBeenCalledWith('wordsolv-ru-5x4-2026-12-24.txt', text)
})
