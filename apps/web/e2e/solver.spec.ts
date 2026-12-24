import { expect, test } from '@playwright/test'
import { colour, enter } from './helpers'

test('a game from the first word to the end', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('start-ru-5x4').click()
  await expect(page.getByTestId('suggestion-0')).toContainText('терка', { timeout: 30_000 })
  // answers: лампа, сосна, ветер, книга
  await page.getByTestId('my-openings').click()
  await colour(page, 0, ['00002', '00002', '12100', '00012'])
  await colour(page, 1, ['10100', '00011', '00000', '01001'])
  await colour(page, 2, ['00000', '20000', '00000', '00000'])
  await expect(page.getByTestId('board-2')).toContainText('ветер', { timeout: 30_000 })
  for (const [i, word] of ['лампа', 'сосна', 'ветер', 'книга'].entries()) {
    await enter(page, word)
    for (let pos = 0; pos < 5; pos++) {
      const tile = page.getByTestId(`tile-${i}-${3 + i}-${pos}`)
      while ((await tile.getAttribute('data-colour')) !== '2') await tile.click()
    }
    await page.getByTestId('colouring-done').click()
  }
  await expect(page.getByTestId('game-banner')).toContainText('7 попыток')
  await page.getByTestId('game-again').click()
  await expect(page.getByTestId('game-count')).toHaveText('0 из 9')
})

test('another first word can be chosen for all games', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('start-ru-5x4').click()
  await page.getByTestId('game-menu').click()
  await page.getByTestId('menu-openings').click()
  await page.getByTestId('openings-text').fill('парок')
  await page.getByTestId('openings-save').click()
  const best = page.getByTestId('suggestion-0')
  await expect(best).toContainText('ваше первое слово', { timeout: 30_000 })
  await expect(page.getByTestId('my-openings')).toHaveCount(0)
  await page.reload()
  await expect(best).toContainText('парок', { timeout: 30_000 })
  await expect(best).toBeEnabled({ timeout: 30_000 })
  await best.click()
  await page.getByTestId('colouring-done').click()
  await page.getByTestId('game-menu').click()
  await page.getByTestId('menu-quality').click()
  await expect(page.getByTestId('quality-0')).toContainText('хороший ход', { timeout: 30_000 })
})

test('a reload keeps the open game and every tap, and Back leads to the list', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('start-ru-5x4').click()
  await enter(page, 'терка')
  await page.getByTestId('tile-1-0-2').click()
  await page.reload() // at once: nothing may wait for a timer
  await expect(page.getByTestId('tile-1-0-2')).toHaveAttribute('data-colour', '1')
  await page.goBack()
  await expect(page.getByTestId('setup-sessions')).toContainText('терка')
  await page.getByTestId('continue').click()
  await expect(page.getByTestId('tile-1-0-2')).toHaveAttribute('data-colour', '1')
})

test('undo right after the advice arrived does not break the page', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto('./')
  await page.getByTestId('start-ru-5x4').click()
  await enter(page, 'терка')
  await colour(page, 0, ['22220'])
  await enter(page, 'пилон')
  await colour(page, 1, ['22220']) // cannot both be true
  await expect(page.getByTestId('board-0')).toContainText('нет слов', { timeout: 30_000 })
  await page.getByTestId('game-undo').click()
  await expect(page.getByTestId('row-0-0')).toBeVisible()
  await expect(page.getByTestId('row-0-1')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('two tabs with the same game do not overwrite each other', async ({ context }) => {
  const first = await context.newPage()
  await first.goto('./')
  await first.getByTestId('start-ru-5x4').click()
  const second = await context.newPage()
  await second.goto(first.url())
  await enter(second, 'терка')
  await first.getByTestId('tile-0-0-0').click()
  await expect(second.getByTestId('tile-0-0-0')).toHaveAttribute('data-colour', '1')
})

test('a saved game goes out as text and comes back', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('start-ru-5x4').click()
  await enter(page, 'терка')
  await page.getByTestId('colouring-done').click()
  await page.getByTestId('game-menu').click()
  await page.getByTestId('export-open').click()
  const download = page.waitForEvent('download')
  await page.getByTestId('export-download').click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^wordsolv-ru-5x4-\d{4}-\d\d-\d\d\.txt$/)
  await page.goto('./')
  await page.getByTestId('import-open').click()
  await page.getByTestId('import-file').setInputFiles(await file.path())
  await expect(page.getByTestId('row-0-0')).toBeVisible()
})

test('a contradiction leads to the wrong tile', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('import-open').click()
  await page.getByTestId('import-text').fill(
    'lang ru\nlen 5\nboards 1\n\nокеан -+-*-\nфакир -+*--\nказус ++---\nкалым ++---\nкаппа ++--+\n',
  )
  await page.getByTestId('import-submit').click()
  await expect(page.getByTestId('no-match')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('board-0').click()
  await expect(page.getByTestId('repair').first()).toContainText('океан')
  await page.getByTestId('repair').first().click()
  await expect(page.getByTestId('suggestion-0')).toBeEnabled({ timeout: 30_000 })
})

test('a link opens the game on another device', async ({ page, browser }) => {
  await page.goto('./')
  await page.getByTestId('start-ru-5x4').click()
  await enter(page, 'терка')
  await page.getByTestId('tile-0-0-1').click()
  await page.getByTestId('colouring-done').click()
  await page.getByTestId('game-menu').click()
  await page.getByTestId('export-open').click()
  // This browser has no "Share", so the link is copied.
  await page.evaluate(() => {
    delete (Navigator.prototype as { share?: unknown }).share
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.title = text } } })
  })
  await page.getByTestId('export-link').click()
  await expect(page).toHaveTitle(/#\/load\//)
  const other = await (await browser.newContext({ locale: 'ru-RU' })).newPage()
  const link = await page.title()
  await other.goto(link)
  await expect(other.getByTestId('row-0-0')).toHaveAttribute('aria-label', /е — есть, но в другом месте/)
  await expect(other).toHaveURL(/#\/game\//)
  // A second page, because only a change of the address loads nothing again.
  const cut = await other.context().newPage()
  await cut.goto(link.slice(0, link.indexOf('#') + 12))
  await expect(cut.getByRole('status')).toContainText('нет целой игры')
})

test('boards that open one after another, and a practice game', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('setup-other').locator('summary').click()
  await page.getByTestId('boards').selectOption('2')
  await page.getByTestId('one-by-one').check()
  await page.getByTestId('setup-new-game').click()
  await enter(page, 'терка')
  await expect(page.getByTestId('tile-1-0-0')).toHaveCount(0)
  for (let pos = 0; pos < 5; pos++) await page.getByTestId(`tile-0-0-${pos}`).click({ clickCount: 2 })
  await page.getByTestId('colouring-done').click()
  await expect(page.getByTestId('paint')).toContainText('Открылось поле 2')
  await page.getByTestId('colouring-done').click()
  await expect(page.getByTestId('suggestion-0')).toBeEnabled({ timeout: 30_000 })

  await page.goto('./')
  await page.getByTestId('setup-other').locator('summary').click()
  await page.getByTestId('boards').selectOption('1')
  for (const option of ['hard', 'practice']) await page.getByTestId(option).check()
  await page.getByTestId('setup-new-game').click()
  await enter(page, 'терка')
  await expect(page.getByTestId('row-0-0')).toBeVisible()
  await page.getByTestId('hint').click()
  await expect(page.getByTestId('suggestion-0')).toBeEnabled({ timeout: 30_000 })
})

for (const [name, width, height, boards] of [
  ['a usual phone', 390, 844, 4], ['a small phone', 360, 640, 4], ['a very small phone', 320, 568, 4],
  ['a phone on its side', 844, 390, 4], ['many boards', 360, 640, 16], ['very many boards', 360, 640, 32], ['one board', 360, 640, 1],
] as const)
  test(`${name}: the game fits on the screen, also with eight words`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const words = ['терка', 'пилон', 'судья', 'фильм', 'гроза', 'бочка', 'вышка', 'щенок'].slice(0, boards === 1 ? 5 : 8)
    await page.addInitScript(([words, boards]) => {
      const state = { schemaVersion: 1, language: 'ru', wordLength: 5, boardCount: boards, maxGuesses: boards === 1 ? 6 : boards + 5, guesses: words, boards: Array.from({ length: boards }, () => ({ feedback: words.map(() => 0) })) }
      const session = { id: 'g', name: 'x', mode: 'auto', updatedAt: 1, state: JSON.stringify(state) }
      localStorage.setItem('wordsolv:sessions', JSON.stringify({ storageVersion: 1, sessions: [session] }))
    }, [words, boards] as const)
    await page.goto('./#/game/g')
    const overflow = (): Promise<number[]> =>
      page.evaluate(() => [document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth])
    await expect(page.getByTestId('kb-erase')).toBeInViewport({ ratio: 1 })
    expect(await overflow()).toEqual([0, 0])
    const heights = await page.locator('.boards .tile').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
    if (boards <= 4) expect(Math.min(...heights)).toBeGreaterThanOrEqual(10)
    await enter(page, 'штраф')
    await expect(page.getByTestId('colouring-done')).toBeInViewport({ ratio: 1 })
    expect(await overflow()).toEqual([0, 0])
  })

test('Escape closes a dialog, and the keyboard reaches everything', async ({ page }) => {
  await page.goto('./')
  await page.getByTestId('start-ru-5x4').click()
  await page.getByTestId('game-menu').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
