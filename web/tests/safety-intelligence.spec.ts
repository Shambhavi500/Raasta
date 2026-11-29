import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { blockTiles, noHorizontalOverflow, signIn } from './passenger'

test.beforeEach(async ({ context }) => {
  await blockTiles(context)
})

test('Safety Intelligence map, layers, area search, safe route comparison, and reporting flow', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Safety Intelligence E2E runs in Chromium.')
  await page.setViewportSize({ width: 1280, height: 860 })
  await signIn(page)

  // Open Safety Intelligence via bottom nav
  await page.getByRole('button', { name: 'Safety' }).click()
  await expect(page).toHaveURL(/\/safety$/)
  await expect(page.getByRole('heading', { name: 'Safety Intelligence' })).toBeVisible()
  await expect(page.getByText(/does not predict criminal activity or guarantee personal safety/i)).toBeVisible()
  await noHorizontalOverflow(page)

  // Wait for geospatial bundle & interactive map canvas to render
  await expect(page.getByText(/Factor breakdown \(transparent weights\)/)).toBeVisible()
  await expect(page.locator('.si-map-frame .leaflet-container')).toBeVisible()
  await expect(page.locator('.si-map-frame canvas.si-smooth-heatmap')).toBeVisible()
  await expect(page.locator('.si-legend-card')).toContainText(/Green:.*Lower concern/i)

  // Switch time-of-day lens
  await page.getByRole('button', { name: 'Nighttime' }).click()
  await expect(page.getByText('Time lens: NIGHT')).toBeVisible()

  // Toggle layers dropdown
  await page.getByText(/Layers \(/).click()
  await page.getByLabel(/Pedestrian infrastructure/).check()
  await page.getByLabel(/Lighting & late-hour proxy/).check()
  await page.getByText(/Layers \(/).click()

  // Check an Area + debounced search + Day vs Night comparison
  await page.getByRole('button', { name: 'Check an Area' }).click()
  await page.getByRole('searchbox', { name: /Search neighbourhood/ }).fill('Deccan')
  await expect(page.getByText(/Time-aware comparison:/)).toBeVisible()
  await expect(page.getByText(/Daytime mapped activity/)).toBeVisible()
  await expect(page.getByText(/Nighttime mapped activity/)).toBeVisible()

  // Safe Route Planner: compare Fastest, Lower Observed Concern, and Balanced
  await page.getByRole('button', { name: 'Safe Route Planner' }).click()
  await page.getByRole('button', { name: 'Compare Safe Route Options' }).click()
  await expect(page.getByText(/FASTEST/i).first()).toBeVisible()
  await expect(page.getByText(/LOWER CONCERN/i).first()).toBeVisible()
  await expect(page.getByText(/BALANCED/i).first()).toBeVisible()

  // Report a Safety Concern (sensitive category masks photo & exact coordinates)
  await page.getByRole('button', { name: 'Report a Concern' }).click()
  await page.getByLabel('Category').selectOption('HARASSMENT_CONCERN')
  await expect(page.getByText(/Sensitive category: exact coordinates and photo attachments are disabled/i)).toBeVisible()
  await page.getByLabel(/Observation description/).fill('Poorly lit waiting zone near junction.')
  await page.getByLabel(/enters moderation review before affecting route scores/i).check()
  await page.getByRole('button', { name: 'Submit Safety Observation' }).click()
  await expect(page.getByText(/Submitted \(AWAITING_REVIEW\)/)).toBeVisible()

  // Safety Insights overview
  await page.getByRole('button', { name: 'Safety Insights' }).click()
  await expect(page.getByText(/Official Crime Data Status/i)).toBeVisible()
  await expect(page.getByText(/Street-level available: No/i)).toBeVisible()
  await expect(page.getByRole('link', { name: /Call 112/ })).toHaveAttribute('href', 'tel:112')

  // Accessibility check on Safety Intelligence page
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([])
})

test('Safety Intelligence mobile layout has no horizontal overflow', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Mobile Safety Intelligence check runs in Chromium.')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await page.getByRole('button', { name: 'Safety' }).click()
  await expect(page).toHaveURL(/\/safety$/)
  await expect(page.getByText(/Factor breakdown \(transparent weights\)/)).toBeVisible()
  await noHorizontalOverflow(page)
})
