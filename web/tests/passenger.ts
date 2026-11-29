import { expect, type BrowserContext, type Page } from '@playwright/test'

export async function blockTiles(context: BrowserContext) {
  await context.route('https://tile.openstreetmap.org/**', route => route.abort('internetdisconnected'))
}

export async function signIn(page: Page, options?: { autoDemoBooking?: boolean }) {
  await page.goto('/')
  const createTab = page.getByRole('tab', { name: 'Create Account' })
  if (await createTab.isVisible().catch(() => false)) {
    await createTab.click()
    await page.getByLabel('Full name').fill('Priya Deshmukh')
    await page.getByLabel('Personal mobile number').fill('9876543210')
    await page.getByLabel('Trusted contact name').fill('Sunita Deshmukh')
    await page.getByLabel('Trusted contact mobile').fill('9822011223')
    await page.getByLabel('6-digit security PIN', { exact: true }).fill('246810')
    await page.getByLabel('Confirm security PIN').fill('246810')
    await page.getByLabel(/consent to save and use my emergency contact/i).check()
    if (options?.autoDemoBooking) {
      await page.getByLabel(/Enable 10-second automatic demo booking/i).check()
    }
    await page.getByRole('button', { name: 'Create account & continue' }).click()
  }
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
