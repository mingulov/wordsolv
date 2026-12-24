import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { newGame } from '@wordsolv/solver-core'
import { expect, it, vi } from 'vitest'
import { I18nProvider } from '../i18n'
import { noteError } from '../state/report'
import { AboutDialog } from './AboutDialog'

const writeText = vi.fn(async (_: string) => {})
Object.defineProperty(navigator, 'clipboard', { value: { writeText } })

it('names the authors and licences of all data', () => {
  render(<I18nProvider lang="ru"><AboutDialog onClose={() => {}} /></I18nProvider>)
  const text = screen.getByRole('dialog', { hidden: true }).textContent!
  // The licences CC BY and CC BY-SA demand it.
  for (const name of ['Russian-Nouns', 'ENABLE1', 'FrequencyWords', 'CC BY-SA 4.0', 'RusVectōrēs', 'CC BY 4.0', 'MIT']) expect(text).toContain(name)
  expect(screen.getByTestId('project-link').getAttribute('href')).toBe('https://github.com/mingulov/wordsolv')
})

it('copies what a bug report needs: version, browser, the last errors and the game', async () => {
  noteError(new TypeError('something broke'))
  const game = newGame('ru', 5, 4)
  render(<I18nProvider lang="ru"><AboutDialog game={game} onClose={() => {}} /></I18nProvider>)
  fireEvent.click(screen.getByTestId('report-copy'))
  await waitFor(() => expect(screen.getByTestId('report-copy').textContent).toBe('Скопировано'))
  const report = writeText.mock.calls[0][0]
  expect(report).toMatch(/^wordsolv \d+\.\d+\.\d+/)
  expect(report).toContain(navigator.userAgent)
  expect(report).toContain('TypeError: something broke')
  expect(report).toContain('lang ru\nlen 5\nboards 4')
})
