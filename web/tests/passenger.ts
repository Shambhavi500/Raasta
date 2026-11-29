import { expect, type BrowserContext, type Page } from '@playwright/test'

export async function blockTiles(context: BrowserContext) {
  await context.route('https://tile.openstreetmap.org/**', route => route.abort('internetdisconnected'))
}

export async function signIn(page: Page) {
  await page.goto('/')
  await page.getByLabel('Demo code').fill('123456')
  await page.getByRole('button', { name: 'Verify and continue' }).click()
  await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible()
}

export async function openDemoPreferences(page: Page) {
  await page.locator('.place-row', { hasText: 'Deccan Gymkhana' }).click()
  await page.getByRole('button', { name: /^Departure time/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Departure time (Pune)').fill('16:00')
  await dialog.getByRole('button', { name: 'Set time' }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your travel preferences' })).toBeVisible()
  await page.getByRole('button', { name: /^Cost/ }).click()
}

export async function compareRoutes(page: Page, captureChecks?: () => Promise<void>) {
  await page.getByRole('button', { name: 'Find routes' }).click()
  await expect(page.getByRole('heading', { name: 'Checking routes' })).toBeVisible()
  const compare = page.getByRole('button', { name: /^Compare [1-9]\d* routes$/ })
  await expect(compare).toBeEnabled()
  await captureChecks?.()
  await compare.click()
  await expect(page.getByRole('heading', { name: 'Compare routes' })).toBeVisible()
}

export async function startDemoJourney(page: Page) {
  await page.getByRole('button', { name: 'Explore demos' }).click()
  const dialog = page.getByRole('dialog', { name: 'Explore demos' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: /Missed bus/ }).click()
  await expect(page).toHaveURL(/\/journey$/)
}

export async function noHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const root = document.documentElement
    return root.scrollWidth - root.clientWidth
  })).toBeLessThanOrEqual(1)
}
