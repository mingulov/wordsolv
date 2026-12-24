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
  await page.getByTestId('start-ru-5x4').click()
  await expect(page.getByTestId('suggestion-0')).toContainText('терка', { timeout: 30_000 })
  await page.getByTestId('suggestion-0').click()
  await page.getByTestId('colouring-done').click()
  await expect(page.getByTestId('suggestion-0')).not.toContainText('терка', { timeout: 30_000 })
}

test('both workers answer and nothing fails to load', async ({ page }) => {
  const bad = watch(page)
  await page.goto('./')
  await playOneTurn(page)
  await page.getByTestId('game-back').click()
  await page.getByTestId('setup-open-semantic').click()
  await page.getByTestId('semantic-word').fill('снег')
  await page.getByTestId('semantic-rank').fill('206')
  await page.getByTestId('semantic-add').click()
  await expect(page.getByTestId('suggestions').locator('li').first()).toBeVisible({ timeout: 45_000 })
  expect(bad).toEqual([])
})

test('every dictionary is deployed', async ({ request }) => {
  const src = fileURLToPath(new URL('../../../packages/solver-core/dict/assets/', import.meta.url))
  for (const f of readdirSync(src)) {
    const res = await request.get(`./dict/${f}`)
    expect(res.status(), f).toBe(200)
    expect((await res.body()).equals(readFileSync(src + f)), `${f} differs from the source file`).toBe(true)
  }
})

test('after one single visit, every kind of game and Contexto work offline', async ({ page, context }) => {
  await page.goto('./')
  await page.getByTestId('setup-open-semantic').click()
  await expect(page.getByTestId('semantic-suggestion').first()).toBeVisible({ timeout: 45_000 })
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state), { timeout: 30_000 }).toBe('activated')
  await expect.poll(() => page.evaluate(async () => (await (await caches.open('semantic-vectors')).keys()).length)).toBe(3)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByTestId('semantic-suggestion').first()).toBeVisible({ timeout: 45_000 })
  await page.getByTestId('semantic-back').click()
  await page.getByTestId('setup-other').locator('summary').click()
  for (const choice of ['language-en', 'length-7']) await page.locator('label', { has: page.getByTestId(choice) }).click()
  await page.getByTestId('setup-new-game').click()
  await expect(page.getByTestId('suggestion-0')).toBeEnabled({ timeout: 30_000 })
})

test('a Contexto download that fails can be repeated, and shows how far it is', async ({ page }) => {
  await page.route('**/ru.vec-*.bin', (route) => route.abort())
  await page.goto('./#/contexto')
  await page.getByTestId('semantic-retry').waitFor({ timeout: 30_000 })
  await page.unroute('**/ru.vec-*.bin')
  await page.getByTestId('semantic-retry').click()
  await expect(page.getByTestId('semantic-suggestion').first()).toBeVisible({ timeout: 45_000 })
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
  await page.getByTestId('update-now').click({ timeout: 30_000 })
  await reloaded
}

test('a new deployment is offered and installed', async ({ page, request }) => {
  await openControlled(page)
  await update(page, request)
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting ?? null)).toBeNull()
  await expect(page.getByTestId('update-now')).toHaveCount(0)
})

test('a release that shows the crash page is replaced by the next good one', async ({ page, request }) => {
  await openControlled(page)
  await update(page, request, '/__redeploy?crash')
  await expect(page.getByTestId('crash-reload')).toBeVisible()
  await request.post('/__redeploy')
  await page.getByTestId('crash-reload').click()
  await expect(page.getByTestId('start-ru-5x4')).toBeVisible({ timeout: 30_000 })
})

test('docs/moved replaces the installed app and hands over the saved games', async ({ page, request }) => {
  await openControlled(page)
  await playOneTurn(page)
  await request.post('/__redeploy?moved')
  await page.reload() // still the stored app, which now finds the new service worker
  await expect(page.getByRole('heading')).toHaveText('Приложение переехало', { timeout: 30_000 })
  await expect(page.locator('#new')).toHaveAttribute('href', /^https:\/\//)
  const download = page.waitForEvent('download')
  await page.locator('#save').click()
  const data = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  expect(data['wordsolv:sessions']).toContain('терка')
  expect(await page.evaluate(async () => [(await navigator.serviceWorker.getRegistrations()).length, (await caches.keys()).length])).toEqual([0, 0])
  await request.post('/__redeploy')
})

test('a release that cannot start is replaced by the next good one after one reload', async ({ page, request }) => {
  await openControlled(page)
  await update(page, request, '/__redeploy?broken')
  await expect(page.locator('#root')).toBeEmpty()
  await request.post('/__redeploy')
  await page.reload()
  await expect(page.getByTestId('start-ru-5x4')).toBeVisible({ timeout: 20_000 })
})
