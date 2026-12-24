import type { Page } from '@playwright/test'

/** Type a word with the app's own keyboard and enter it. */
export async function enter(page: Page, word: string): Promise<void> {
  for (const ch of word) await page.getByTestId(`kb-${ch}`).click()
  await page.getByTestId('guess-commit').click()
}

/** Set the colours of the word that is being coloured: per board, digits 0 gray, 1 yellow, 2 green. */
export async function colour(page: Page, row: number, boards: string[]): Promise<void> {
  for (const [b, digits] of boards.entries())
    for (const [pos, wanted] of [...digits].entries()) {
      const tile = page.getByTestId(`tile-${b}-${row}-${pos}`)
      while ((await tile.getAttribute('data-colour')) !== wanted) await tile.click()
    }
  await page.getByTestId('colouring-done').click()
}
