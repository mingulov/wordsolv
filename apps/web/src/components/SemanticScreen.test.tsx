import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsContext } from '../App'
import { I18nProvider } from '../i18n'
import { defaultSettings } from '../state/settingsStore'
import { SemanticScreen } from './SemanticScreen'

vi.mock('../worker/useSemanticSolver', () => ({
  useSemanticSolver: (state: { observations: unknown[] } | null) => ({
    result: state && state.observations.length
      ? { regime: 'exploit', bestRank: 206, unvectorised: [],
          suggestions: [{ word: 'трава', score: 1, source: 'fit' }, { word: 'мох', score: 2, source: 'fit' }] }
      : null,
    busy: false, error: null,
  }),
}))

const view = () => render(
  <SettingsContext.Provider value={{ settings: defaultSettings(), update: () => {} }}>
    <I18nProvider lang="ru"><SemanticScreen onExit={() => {}} /></I18nProvider>
  </SettingsContext.Provider>,
)

describe('SemanticScreen', () => {
  beforeEach(() => localStorage.clear())

  it('adds a guess and shows suggestions', async () => {
    view()
    fireEvent.change(screen.getByLabelText(/слово/i), { target: { value: 'снег' } })
    fireEvent.change(screen.getByLabelText(/ранг|номер/i), { target: { value: '206' } })
    fireEvent.click(screen.getByRole('button', { name: /добав/i }))
    await waitFor(() => expect(screen.getByText('снег')).toBeTruthy())
    expect(screen.getByText('206')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('трава')).toBeTruthy())
  })

  it('rejects a rank below 1', async () => {
    view()
    fireEvent.change(screen.getByLabelText(/слово/i), { target: { value: 'снег' } })
    fireEvent.change(screen.getByLabelText(/ранг|номер/i), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: /добав/i }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy())
    expect(screen.queryByText('снег')).toBeNull()
  })

  it.each(['два слова', '123', ''])('explains that %j is not a word', (word) => {
    view()
    fireEvent.change(screen.getByLabelText(/слово/i), { target: { value: word } })
    fireEvent.click(screen.getByTestId('semantic-notfound'))
    expect(screen.getByRole('alert').textContent).toContain('одно слово')
    expect(localStorage.getItem('wordsolv.semantic.v1') ?? '').not.toContain('123')
  })

  it('explains in the language of the user that a pasted file is damaged', () => {
    view()
    fireEvent.click(screen.getByTestId('semantic-paste-open'))
    fireEvent.change(screen.getByTestId('semantic-paste-text'), { target: { value: '{broken' } })
    fireEvent.click(screen.getByTestId('semantic-paste-apply'))
    expect(screen.getByRole('alert').textContent).toMatch(/повреждён/)
  })

  it('sorts guesses best rank first', async () => {
    view()
    for (const [w, r] of [['вода', '299'], ['снег', '206']] as const) {
      fireEvent.change(screen.getByLabelText(/слово/i), { target: { value: w } })
      fireEvent.change(screen.getByLabelText(/ранг|номер/i), { target: { value: r } })
      fireEvent.click(screen.getByRole('button', { name: /добав/i }))
    }
    await waitFor(() => expect(screen.getByText('вода')).toBeTruthy())
    const rows = screen.getAllByTestId('guess-row').map((n) => n.textContent)
    expect(rows[0]).toContain('снег')
  })

  it('records a rejected word', async () => {
    view()
    fireEvent.change(screen.getByLabelText(/слово/i), { target: { value: 'смартфон' } })
    fireEvent.click(screen.getByRole('button', { name: /не найдено/i }))
    await waitFor(() => expect(screen.getByTestId('rejected-list').textContent).toContain('смартфон'))
  })

  const add = (word: string, rank: string): void => {
    fireEvent.change(screen.getByLabelText(/слово/i), { target: { value: word } })
    fireEvent.change(screen.getByLabelText(/ранг|номер/i), { target: { value: rank } })
    fireEvent.click(screen.getByRole('button', { name: /добав/i }))
  }
  const reject = (word: string): void => {
    fireEvent.change(screen.getByLabelText(/слово/i), { target: { value: word } })
    fireEvent.click(screen.getByTestId('semantic-notfound'))
  }
  const rows = (): (string | null)[] => screen.queryAllByTestId('guess-row').map((n) => n.querySelector('.guess-text')!.textContent)
  const undo = (): void => void fireEvent.click(screen.getByTestId('notice-action'))
  const paste = (text: string): void => {
    fireEvent.click(screen.getByTestId('semantic-paste-open'))
    fireEvent.change(screen.getByTestId('semantic-paste-text'), { target: { value: text } })
    fireEvent.click(screen.getByTestId('semantic-paste-apply'))
  }

  it('entering a word again corrects its number, with undo', () => {
    view()
    add('снег', '206')
    add('снег', '300')
    expect(rows()).toEqual(['снег 300'])
    undo()
    expect(rows()).toEqual(['снег 206'])
  })

  it('moves a word between guesses and rejected words', () => {
    view()
    reject('смартфон')
    add('смартфон', '50')
    expect(rows()).toEqual(['смартфон 50'])
    expect(screen.getByTestId('rejected-list').textContent).not.toContain('смартфон')
    reject('смартфон')
    expect(rows()).toEqual([])
    expect(screen.getByTestId('rejected-list').textContent).toContain('смартфон')
  })

  it('removes a guess and a rejected word, with undo', () => {
    view()
    add('снег', '206')
    reject('смартфон')
    fireEvent.click(screen.getByTestId('remove-снег'))
    expect(rows()).toEqual([])
    undo()
    expect(rows()).toEqual(['снег 206'])
    fireEvent.click(screen.getByTestId('remove-смартфон'))
    expect(screen.getByTestId('rejected-list').textContent).toBe('')
  })

  it('a tap on a guess puts it into the form', () => {
    view()
    add('снег', '206')
    fireEvent.click(screen.getByTestId('edit-снег'))
    expect((screen.getByTestId('semantic-word') as HTMLInputElement).value).toBe('снег')
    expect((screen.getByTestId('semantic-rank') as HTMLInputElement).value).toBe('206')
  })

  it.each(['', '   ', 'Реклама', '# note'])('a paste without a guess (%j) changes nothing', (text) => {
    view()
    add('снег', '206')
    paste(text)
    expect(rows()).toEqual(['снег 206'])
    expect(screen.getByRole('alert')).toBeTruthy()
  })

  it('a partial paste is added to the game, with undo', () => {
    view()
    add('снег', '206')
    paste('лес 40')
    expect(rows()).toEqual(['лес 40', 'снег 206'])
    undo()
    expect(rows()).toEqual(['снег 206'])
  })

  it('Enter in the word field leads to the number, and a tap on a suggestion fills in the word', () => {
    view()
    const [word, rank] = [screen.getByTestId('semantic-word') as HTMLInputElement, screen.getByTestId('semantic-rank')]
    fireEvent.change(word, { target: { value: 'снег' } })
    fireEvent.submit(word.form!)
    expect(document.activeElement).toBe(rank)
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.change(rank, { target: { value: '206' } })
    fireEvent.submit(word.form!)
    expect(rows()).toEqual(['снег 206'])
    fireEvent.click(screen.getAllByTestId('semantic-suggestion')[0])
    expect(word.value).toBe('трава')
  })

  it('warns when it cannot save', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    view()
    add('снег', '206')
    expect(screen.getByTestId('storage-warning')).toBeTruthy()
    vi.restoreAllMocks()
  })

  it('does not crash when localStorage holds a corrupt session', () => {
    localStorage.setItem('wordsolv.semantic.v1', 'not json{{{')
    expect(() => view()).not.toThrow()
    expect(screen.getAllByTestId('rejected-list')).toHaveLength(1)
  })

  it('starts a new game immediately when the board is empty', async () => {
    view()
    fireEvent.click(screen.getByTestId('semantic-new'))
    await waitFor(() => expect(screen.queryAllByTestId('guess-row')).toHaveLength(0))
    // no confirmation step when there is nothing to lose
    expect(screen.queryByTestId('semantic-new-cancel')).toBeNull()
  })

  it('asks before discarding a game in progress, and does not clear on the first click', async () => {
    view()
    fireEvent.change(screen.getByLabelText(/слово/i), { target: { value: 'снег' } })
    fireEvent.change(screen.getByLabelText(/ранг|номер/i), { target: { value: '206' } })
    fireEvent.click(screen.getByRole('button', { name: /добав/i }))
    await waitFor(() => expect(screen.getAllByTestId('guess-row')).toHaveLength(1))

    fireEvent.click(screen.getByTestId('semantic-new'))
    // still there — one click must not destroy the session
    expect(screen.getAllByTestId('guess-row')).toHaveLength(1)
    expect(screen.getByTestId('semantic-new-cancel')).toBeTruthy()

    fireEvent.click(screen.getByTestId('semantic-new'))
    await waitFor(() => expect(screen.queryAllByTestId('guess-row')).toHaveLength(0))
  })

  it('cancelling the confirmation keeps the game', async () => {
    view()
    fireEvent.change(screen.getByLabelText(/слово/i), { target: { value: 'снег' } })
    fireEvent.change(screen.getByLabelText(/ранг|номер/i), { target: { value: '206' } })
    fireEvent.click(screen.getByRole('button', { name: /добав/i }))
    await waitFor(() => expect(screen.getAllByTestId('guess-row')).toHaveLength(1))

    fireEvent.click(screen.getByTestId('semantic-new'))
    fireEvent.click(screen.getByTestId('semantic-new-cancel'))
    expect(screen.getAllByTestId('guess-row')).toHaveLength(1)
    expect(screen.queryByTestId('semantic-new-cancel')).toBeNull()
  })

  it('a new game does not come back after a reload', async () => {
    view()
    fireEvent.change(screen.getByLabelText(/слово/i), { target: { value: 'снег' } })
    fireEvent.change(screen.getByLabelText(/ранг|номер/i), { target: { value: '206' } })
    fireEvent.click(screen.getByRole('button', { name: /добав/i }))
    await waitFor(() => expect(screen.getAllByTestId('guess-row')).toHaveLength(1))
    fireEvent.click(screen.getByTestId('semantic-new'))
    fireEvent.click(screen.getByTestId('semantic-new'))
    await waitFor(() => expect(screen.queryAllByTestId('guess-row')).toHaveLength(0))
    cleanup()
    view()   // remount reads localStorage again
    await waitFor(() => expect(screen.queryAllByTestId('guess-row')).toHaveLength(0))
  })
})
