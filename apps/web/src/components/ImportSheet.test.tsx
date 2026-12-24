import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { newGame, serializeGameFile } from '@wordsolv/solver-core'
import { beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n'
import type { Session } from '../state/types'
import { ImportSheet } from './ImportSheet'

const game = newGame('ru', 5, 4)
const onGame = vi.fn<(s: Session) => void>()
const onRestored = vi.fn<(games: number) => void>()
beforeEach(() => {
  localStorage.clear()
  onGame.mockClear()
  onRestored.mockClear()
  render(<I18nProvider lang="ru"><ImportSheet onGame={onGame} onRestored={onRestored} onClose={() => {}} /></I18nProvider>)
})
const type = (text: string): void => void fireEvent.change(screen.getByTestId('import-text'), { target: { value: text } })
const choose = (content: BlobPart): void => void fireEvent.change(screen.getByTestId('import-file'), { target: { files: [new File([content], 'game.txt')] } })

it('opens a pasted game', () => {
  type(serializeGameFile(game))
  fireEvent.click(screen.getByTestId('import-submit'))
  expect(onGame.mock.calls[0][0].state).toEqual(game)
})

it('opens a chosen file at once', async () => {
  choose(serializeGameFile(game))
  await waitFor(() => expect(onGame.mock.calls[0]?.[0].state).toEqual(game))
})

it('restores a file with all data', async () => {
  choose(JSON.stringify({ 'wordsolv:sessions': '{"storageVersion":1,"sessions":[]}' }))
  await waitFor(() => expect(onRestored).toHaveBeenCalledWith(0))
})

it('explains what is wrong, keeps the text for a correction, and forgets the message then', async () => {
  choose('lang ru\nlen 5\nboards 1\nтеркк -----\nтерка ----\n')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Строка 5'))
  expect(screen.getByTestId<HTMLTextAreaElement>('import-text').value).toContain('теркк')
  type('lang ru')
  expect(screen.queryByRole('alert')).toBeNull()
  expect(onGame).not.toHaveBeenCalled()
})
