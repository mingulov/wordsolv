import { expect, test } from '@playwright/test'

test('Contexto: a word and its number lead to suggestions', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('./')
  await page.getByTestId('setup-open-semantic').click()
  await page.getByTestId('semantic-word').fill('снег')
  await page.keyboard.press('Enter')
  await page.keyboard.type('206')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('guess-row')).toContainText('снег 206')
  await expect(page.getByTestId('semantic-suggestion').first()).toHaveText(/\p{Script=Cyrillic}+/u, { timeout: 150_000 })
  await page.getByTestId('semantic-back').click()
  await expect(page.getByTestId('start-ru-5x4')).toBeVisible()
})
