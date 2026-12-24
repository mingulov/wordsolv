import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { colour, enter } from './helpers'

const PICTURES = fileURLToPath(new URL('../../../packages/screen-reader/test/pictures/', import.meta.url))
const FILE = `${PICTURES}turquoise-ru5x4.png`
const { words, boards } = JSON.parse(readFileSync(`${PICTURES}truth.json`, 'utf8'))['turquoise-ru5x4'] as { words: string[]; boards: string[][] }
const digits = (row: string): string => [...row].map((c) => 'XYG'.indexOf(c)).join('')

async function expectRead(page: Page): Promise<void> {
  await expect(page.getByTestId('read-result')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId(/^read-word-/)).toHaveCount(words.length)
  for (const [i, word] of words.entries()) await expect(page.getByTestId(`read-word-${i}`)).toHaveValue(word)
  for (const [b, rows] of boards.entries())
    for (const [r, row] of rows.entries())
      expect(await page.getByTestId(new RegExp(`^read-${b}-${r}-`)).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.colour).join(''))).toBe(digits(row))
}

test('a screenshot becomes a game, also without internet', async ({ page, context }) => {
  await page.goto('./')
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state), { timeout: 30_000 }).toBe('activated')
  await page.reload()
  await context.setOffline(true)
  await page.getByTestId('picture').setInputFiles(FILE)
  await expectRead(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  await page.getByTestId('read-new').click()
  await expect(page.getByTestId('game-count')).toHaveText(`${words.length} из 9`)
  await expect(page.getByTestId('suggestion-0')).toBeEnabled({ timeout: 30_000 })
})

test('a JPEG of the open game updates it, and that can be taken back', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('start-ru-5x4').click()
  await enter(page, words[0])
  await colour(page, 0, boards.map((b) => digits(b[0])))
  const jpeg = await page.evaluate(async (png) => {
    const image = await createImageBitmap(await (await fetch(png)).blob()), canvas = new OffscreenCanvas(image.width, image.height)
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer())
    return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
  }, `data:image/png;base64,${readFileSync(FILE).toString('base64')}`)
  await page.getByTestId('picture').setInputFiles({ name: 'screen.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') })
  await expectRead(page)
  await page.getByTestId('read-update').click()
  await expect(page.getByTestId('game-count')).toHaveText(`${words.length} из 9`)
  await page.getByTestId('notice-action').click()
  await expect(page.getByTestId('game-count')).toHaveText('1 из 9')
})

test('a picture that another app shared opens in this one', async ({ page }) => {
  await page.goto('./')
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state), { timeout: 30_000 }).toBe('activated')
  await page.reload()
  // Exactly what Android sends for the share_target in the manifest.
  const target = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel=manifest]')!
    const { share_target: t } = await (await fetch(link.href)).json()
    const field = t.params.files[0].name as string
    document.body.insertAdjacentHTML('beforeend', `<form id="share" method="${t.method}" enctype="${t.enctype}" action="${new URL(t.action, link.href)}"><input type="file" name="${field}"></form>`)
    return field
  })
  await page.locator(`#share input[name=${target}]`).setInputFiles(FILE)
  await page.evaluate(() => document.querySelector<HTMLFormElement>('#share')!.submit())
  await expectRead(page)
  await page.reload() // the picture is given out only once
  await expect(page.getByTestId('start-ru-5x4')).toBeVisible()
  await expect(page.getByTestId('read-result')).toHaveCount(0)
})

test('a picture without a game is explained', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('picture').setInputFiles(fileURLToPath(new URL('../public/icon-512.png', import.meta.url)))
  await expect(page.getByTestId('read-problem')).toContainText('Не нашлось полей', { timeout: 30_000 })
  await page.getByTestId('read-again').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') })
  await expect(page.getByTestId('read-problem')).toContainText('Не получилось открыть')
})
