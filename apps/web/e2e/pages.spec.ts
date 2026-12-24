import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

// What a dependency update can break without touching our code: the production bundle, both workers,
// the service worker, offline use, and the update prompt that delivers every later release.

/** Failed requests, HTTP errors, console errors and uncaught exceptions; a healthy page has none. */
function watch(page: Page): string[] {
  const bad: string[] = []
  page.on('requestfailed', (r) => bad.push(`failed: ${r.url()} ${r.failure()?.errorText}`))
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`HTTP ${r.status()}: ${r.url()}`) })
  page.on('console', (m) => { if (m.type() === 'error') bad.push(`console: ${m.text()}`) })
  page.on('pageerror', (e) => bad.push(`exception: ${e.message}`))
  return bad
}

/** Open the page and reload it once the service worker is active, so the worker controls the page. */
async function openControlled(page: Page): Promise<void> {
  await page.goto('./')
  // Stays below 'activated' when any precached file is missing or sw.js throws.
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state), { timeout: 30_000 }).toBe('activated')
  await page.reload()
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
}

/** RU 5x4: the opener comes from a file, the second suggestion from the engine in the worker. */
async function playOneTurn(page: Page): Promise<void> {
  await page.getByTestId('setup-new-game').click()
  await expect(page.getByTestId('suggestion-0')).toContainText('терка', { timeout: 30_000 })
  await page.getByTestId('suggestion-0').click()
  await page.getByTestId('guess-commit').click()
  await page.getByTestId('colouring-done').click()
  await expect(page.getByTestId('suggestion-0')).not.toContainText('терка', { timeout: 30_000 })
}

test('both workers answer and nothing fails to load', async ({ page }) => {
  const bad = watch(page)
  await page.goto('./')
  await playOneTurn(page)
  await page.getByTestId('game-back').click()
  await page.getByRole('button', { name: /semantic/i }).click()
  await page.getByTestId('semantic-word').fill('снег')
  await page.getByTestId('semantic-rank').fill('206')
  await page.getByTestId('semantic-add').click()
  await expect(page.getByTestId('suggestions').locator('li').first()).toBeVisible({ timeout: 45_000 })
  expect(bad).toEqual([])
})

test('every data file is deployed', async ({ request }) => {
  for (const [pkg, dir] of [['solver-core', 'dict'], ['semantic-core', 'semantic']]) {
    const src = fileURLToPath(new URL(`../../../packages/${pkg}/dict/assets/`, import.meta.url))
    for (const f of readdirSync(src)) {
      const res = await request.get(`./${dir}/${f}`)
      expect(res.status(), f).toBe(200)
      expect((await res.body()).equals(readFileSync(src + f)), `${f} differs from the source file`).toBe(true)
    }
  }
})

test('the app and the solver work offline', async ({ page, context }) => {
  await openControlled(page)
  await context.setOffline(true)
  expect(await page.evaluate(() => fetch('./not-cached').then(() => 'online', () => 'offline'))).toBe('offline')
  await page.reload()
  await playOneTurn(page)
})

/** Deploy again and accept the update prompt. */
async function update(page: Page, request: APIRequestContext, deploy = '/__redeploy'): Promise<void> {
  await request.post(deploy)
  await page.reload()
  const reloaded = page.waitForEvent('load')
  await page.getByRole('button', { name: 'Reload' }).click({ timeout: 30_000 })
  await reloaded
}

test('a new deployment is offered and installed', async ({ page, request }) => {
  await openControlled(page)
  await update(page, request)
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting ?? null)).toBeNull()
  await expect(page.getByRole('button', { name: 'Reload' })).toHaveCount(0)
})

test('a release that cannot start is replaced by the next good one after one reload', async ({ page, request }) => {
  await openControlled(page)
  await update(page, request, '/__redeploy?broken')
  await expect(page.locator('#root')).toBeEmpty()
  await request.post('/__redeploy')
  await page.reload()
  await expect(page.getByTestId('setup-new-game')).toBeVisible({ timeout: 20_000 })
})
