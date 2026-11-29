import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { blockTiles, compareRoutes, noHorizontalOverflow, openDemoPreferences, signIn } from './passenger'

async function captureOnePass(page: Page, name: string, fullPage = false) {
  if (process.env.RAASTA_CAPTURE_ONEPASS !== '1') return
  const dir = resolve('..', 'docs', 'screenshots', 'onepass')
  await mkdir(dir, { recursive: true })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.screenshot({ path: resolve(dir, `${name}.png`), animations: 'disabled', fullPage })
}

test.beforeEach(async ({ context }) => {
  await blockTiles(context)
})

test('complete Register -> PIN Login -> Route -> Booking Confirmation -> OnePass -> Start Journey -> Disruption Recovery -> Updated Tickets workflow', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Full OnePass end-to-end flow runs in Chromium.')
  await page.setViewportSize({ width: 390, height: 844 })

  // 1. Register
  await signIn(page)

  // Verify clean consumer login screen after locking session (no Judge Demo Mode, no Returning User badge, footer disclosure)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Lock session / Sign out' }).click()
  await expect(page.getByText('Welcome back, Priya Deshmukh')).toBeVisible()
  await expect(page.getByText(/Mobile:\s*\+91\s*••••••3210/)).toBeVisible()
  await expect(page.getByText(/Judge Demo/i)).toHaveCount(0)
  await expect(page.getByText('Returning User')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Forgot PIN?' })).toBeVisible()
  await expect(page.locator('.auth-footer-disclosure')).toBeVisible()
  await captureOnePass(page, '00-clean-pin-login-mobile', false)

  // 2. PIN Login
  await page.getByLabel('6-digit security PIN').fill('246810')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible()

  // 3. Select Route
  await openDemoPreferences(page)
  await compareRoutes(page)

  // Verify every supported route card exposes View Route, Book Entire Journey, and Start Journey
  const busCard = page.locator('.route-card', { hasText: 'Bus 235 + Metro' }).first()
  await expect(busCard.getByRole('button', { name: 'View Route' })).toBeVisible()
  await expect(busCard.getByRole('button', { name: 'Book Entire Journey' })).toBeVisible()
  await expect(busCard.getByRole('button', { name: 'Start Journey' })).toBeVisible()

  // 4. Proactive Booking Assistant first prompt -> Book Now -> Confirm Now
  const assistant = page.getByLabel('Raasta OnePass booking assistant')
  await expect(assistant).toBeVisible()
  await expect(assistant.getByText('Would you like Raasta to book all the required tickets for this journey?')).toBeVisible()
  await assistant.getByRole('button', { name: 'Book Now' }).click()
  await expect(assistant.getByText('Confirm complete fare breakdown & providers')).toBeVisible()
  await assistant.getByRole('button', { name: 'Confirm Now' }).click()

  // 5. Generate All Tickets -> Unified OnePass
  await expect(page).toHaveURL(/\/pass$/)
  await expect(page.getByRole('heading', { name: 'Raasta OnePass' })).toBeVisible()
  await expect(page.getByRole('article', { name: /Bus Ticket/i })).toBeVisible()
  await expect(page.getByRole('article', { name: /Metro Ticket/i })).toBeVisible()
  await expect(page.getByText('Priya Deshmukh').first()).toBeVisible()
  await expect(page.getByText('DEMO — NOT VALID FOR TRAVEL').first()).toBeVisible()
  await expect(page.locator('.onepass-qr-svg')).toHaveCount(2)
  await noHorizontalOverflow(page)
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([])
  await captureOnePass(page, '02-journey-pass-mobile', false)

  // Persists across full page reload
  await page.reload()
  await expect(page).toHaveURL(/\/pass$/)
  await expect(page.getByRole('article', { name: /Bus Ticket/i })).toBeVisible()

  // 6. Start Journey -> Seamless Experience & Persistent My Tickets without restarting
  await page.getByRole('button', { name: 'Start Journey' }).click()
  await expect(page).toHaveURL(/\/journey$/)
  const activeBar = page.getByLabel('Raasta OnePass active pass')
  await expect(activeBar).toBeVisible()
  await expect(activeBar.getByText(/First boarding guide:/)).toBeVisible()
  await expect(activeBar.getByText(/Remaining fare:/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'SOS', exact: true })).toBeVisible()

  await page.getByRole('button', { name: /My Tickets/i }).click()
  const ticketsDialog = page.getByRole('dialog', { name: /My Tickets · Raasta OnePass/i })
  await expect(ticketsDialog).toBeVisible()
  await expect(ticketsDialog.getByRole('article', { name: /Bus Ticket/i })).toBeVisible()
  await expect(ticketsDialog.getByRole('article', { name: /Metro Ticket/i })).toBeVisible()
  await ticketsDialog.getByRole('button', { name: 'Close', exact: true }).click()

  // 7. Disruption Recovery -> Updated Tickets
  const boarding = page.getByRole('button', { name: "I'm on it" })
  for (let step = 0; step < 3 && !(await boarding.isVisible()); step++) {
    await page.getByRole('button', { name: 'Skip to next step' }).click()
  }
  await expect(boarding).toBeVisible()
  await page.getByRole('button', { name: "It didn't come" }).click()

  const recovery = page.getByRole('dialog', { name: /didn.t come.*other options/i })
  await expect(recovery).toBeVisible()
  await recovery.getByRole('button', { name: 'Auto + Metro' }).click()
  await recovery.getByRole('button', { name: 'Review & Rebook OnePass' }).click()

  const rebookDialog = page.getByRole('dialog', { name: 'Review OnePass Rebooking' })
  await expect(rebookDialog.getByText(/Unaffected bookings retained/i)).toBeVisible()
  await expect(rebookDialog.getByText(/Affected bookings marked for cancellation/i)).toBeVisible()
  await captureOnePass(page, '03-disruption-rebooking-mobile', false)
  await rebookDialog.getByRole('button', { name: 'Confirm Rebooking & Update Pass' }).click()

  await expect(page.getByText('Journey & OnePass updated. Follow the new steps.')).toBeVisible()
  await page.getByRole('button', { name: 'View Pass' }).click()
  await expect(page).toHaveURL(/\/pass$/)
  await expect(page.getByText(/Rev 2/)).toBeVisible()
  await expect(page.getByRole('article', { name: /Auto Reservation/i })).toBeVisible()
  await expect(page.getByRole('article', { name: /Metro Ticket/i })).toBeVisible()
  await noHorizontalOverflow(page)
})

test('verifies 5s reminder, opt-in 10s automatic demo booking countdown, cancellation safety, Auto + Metro, Direct Auto, and Custom Route', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Auto-booking countdown and provider modes run in Chromium.')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await openDemoPreferences(page)
  await compareRoutes(page)

  // Verify 5-second reminder appears WITHOUT auto-booking when opt-in is off
  const assistant = page.getByLabel('Raasta OnePass booking assistant')
  await expect(assistant.getByText('Would you like Raasta to book all the required tickets for this journey?')).toBeVisible()
  await expect(assistant.getByText('Booking reminder — confirm your OnePass tickets?')).toBeVisible({ timeout: 8000 })
  await expect(assistant.getByText(/prepared automatically in/i)).toHaveCount(0)

  // Enable opt-in 10-second automatic demo booking, then verify Cancel Booking stops it and creates no pass
  await assistant.getByLabel(/Auto-prepare demo booking with 10s countdown/i).check()
  await expect(assistant.getByText(/Your demo journey booking will be prepared automatically in \d+ seconds\./)).toBeVisible()
  await assistant.getByRole('button', { name: 'Cancel Booking' }).click()
  await expect(page).toHaveURL(/\/compare$/)
  await expect(page.getByText(/Booking skipped/i)).toBeVisible()

  // Select Auto + Metro route, re-open assistant, and verify opt-in 10s countdown automatically creates OnePass
  await page.locator('.route-card', { hasText: 'Auto + Metro' }).first().getByRole('button', { name: 'Auto + Metro' }).click()
  const autoMetroAssistant = page.getByLabel('Raasta OnePass booking assistant')
  await autoMetroAssistant.getByLabel(/Enable 10-second automatic demo booking/i).check()
  await autoMetroAssistant.getByRole('button', { name: 'Book Now' }).click()
  await expect(autoMetroAssistant.getByText(/Your demo journey booking will be prepared automatically in \d+ seconds\./)).toBeVisible()
  await expect(page).toHaveURL(/\/pass$/, { timeout: 14_000 })
  await expect(page.getByRole('article', { name: /Auto Reservation/i })).toBeVisible()
  await expect(page.getByRole('article', { name: /Metro Ticket/i })).toBeVisible()

  // Verify Direct Auto via Booking Summary & Cancel Demo Booking
  await page.goto('/')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Find routes' }).click()
  await page.getByRole('button', { name: /^Compare [1-9]\d* routes$/ }).click()

  const directAutoCard = page.locator('.route-card', { hasText: 'Auto all the way' }).first()
  await directAutoCard.getByRole('button', { name: 'Book Entire Journey' }).click()
  await expect(page).toHaveURL(/\/book$/)
  await page.getByRole('radio', { name: 'Ola Auto' }).click()
  await captureOnePass(page, '01-booking-summary-mobile', false)
  await page.getByRole('button', { name: 'Confirm Demo Booking' }).click()
  await expect(page).toHaveURL(/\/pass$/)
  await expect(page.getByRole('article', { name: /Auto Reservation · Ola Auto/i })).toBeVisible()

  await page.getByRole('button', { name: 'Cancel Demo Booking' }).click()
  await page.getByRole('button', { name: 'Confirm Cancellation' }).click()
  await expect(page.getByText('Cancelled').first()).toBeVisible()

  // Custom Route without supported transit legs generates no fictional tickets
  await page.goto('/')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Find routes' }).click()
  await page.getByRole('button', { name: /^Compare [1-9]\d* routes$/ }).click()
  await page.getByRole('button', { name: 'Draw My Own Route' }).click()
  await page.getByRole('button', { name: 'Add midpoint' }).click()
  await page.getByRole('button', { name: 'Finish drawing' }).click()
  await page.getByRole('button', { name: 'Save route' }).click()

  const customCard = page.getByRole('article', { name: 'Custom Route comparison card' })
  await customCard.getByRole('button', { name: 'Book Entire Journey' }).click()
  await expect(page).toHaveURL(/\/book$/)
  await expect(page.getByText('Custom Route Assessment Only')).toBeVisible()
  await expect(page.getByText('Not estimated', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Confirm Demo Booking' })).toHaveCount(0)
  await noHorizontalOverflow(page)
})
