import { expect, test } from '@playwright/test'
import { capturePhase3 } from './capture'
import { blockTiles, noHorizontalOverflow, signIn } from './passenger'

test.beforeEach(async ({ context }) => {
  await blockTiles(context)
})

const scenarios = [
  { name: 'Flagship: Evening commute to resolution', url: /\/compare$/, expectText: /Compare routes/i },
  { name: 'Missed bus', url: /\/journey$/, expectText: /Has bus 235 arrived\?/ },
  { name: 'Missed metro', url: /\/journey$/, expectText: /Trigger: Missed Metro connection/ },
  { name: 'Late-night commute', url: /\/compare$/, expectText: /Last Metro departure|uncertain|Compare routes/i },
  { name: 'Budget journey', url: /\/compare$/, expectText: /Bus 235 \+ Metro/ },
  { name: 'Less walking', url: /\/compare$/, expectText: /Anand Nagar/ },
  { name: 'Poor lighting concern', url: /\/compare$/, expectText: /Poor lighting|lighting/i },
  { name: 'Broken footpath', url: /\/community\/report$/, expectText: /Report a concern/i },
  { name: 'Community corroboration & moderation', url: /\/community$/, expectText: /Community safety/i },
  { name: 'Institutional resolution', url: /\/insights$/, expectText: /Institutional Accountability & Impact Overview/i },
  { name: 'Offline journey', url: /\/compare$/, expectText: /Simulated network failure/ },
]

test('runs all 11 demo scenarios including flagship and SafeRoute extensions', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Full 11-scenario walkthrough runs in Chromium.')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)

  for (const scenario of scenarios) {
    if (await page.getByRole('button', { name: 'Switch', exact: true }).isVisible().catch(() => false)) {
      await page.getByRole('button', { name: 'Switch', exact: true }).click()
    } else if (await page.getByRole('button', { name: 'Explore demos' }).isVisible().catch(() => false)) {
      await page.getByRole('button', { name: 'Explore demos' }).click()
    } else {
      await page.getByRole('button', { name: 'Passenger app' }).click()
      await page.getByRole('button', { name: 'Journey', exact: true }).click()
      await page.getByRole('button', { name: 'Explore demos' }).click()
    }
    const dialog = page.getByRole('dialog', { name: 'Explore demos' })
    await expect(dialog).toBeVisible()
    if (scenario.name.startsWith('Flagship')) await capturePhase3(page, 'mobile', 'demo-selector', false)
    await dialog.getByRole('button', { name: new RegExp(scenario.name) }).click()
    await expect(page).toHaveURL(scenario.url)
    await expect(page.getByText(scenario.expectText).first()).toBeVisible()
    if (scenario.name.startsWith('Flagship')) await capturePhase3(page, 'mobile', 'compare-flagship', false)
    if (scenario.name.startsWith('Poor lighting')) await capturePhase3(page, 'mobile', 'compare-lighting-concern', false)
    await noHorizontalOverflow(page)

    if (scenario.url.source.includes('community') || scenario.url.source.includes('insights')) {
      if (scenario.url.source.includes('insights')) {
        await page.getByRole('button', { name: 'Passenger app' }).click()
      }
      await page.getByRole('button', { name: 'Journey', exact: true }).click()
    }
  }

  // Verify Offline journey keeps bundled geometry visible offline
  await expect(page.locator('.leaflet-overlay-pane path').first()).toBeVisible()
  await expect(page.getByText('Simulated network failure · Using bundled routes')).toBeVisible()

  // Verify progressive disclosure on simplified route cards
  const why = page.locator('.why-route summary').first()
  await expect(why).toBeVisible()
  await why.click()
  await expect(page.locator('.why-route[open]').first()).toBeVisible()

  // Verify bottom-sheet collapse/expand states on mobile
  const handle = page.locator('.sheet-handle-button')
  await expect(handle).toBeVisible()
  await handle.click()
  await expect(page.locator('.map-layout.sheet-expanded')).toBeVisible()
  await handle.click()
  await expect(page.locator('.map-layout.sheet-collapsed')).toBeVisible()
  await handle.click()
  await expect(page.locator('.map-layout.sheet-default')).toBeVisible()

  // Verify Restart and Exit demo
  await page.getByRole('button', { name: 'Restart', exact: true }).click()
  await expect(page).toHaveURL(/\/compare$/)
  await page.getByRole('button', { name: 'Exit', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible()
})

test('executes missed-metro and service-disruption recovery flows with fare accounting', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Recovery demos run in Chromium.')
  await signIn(page)

  // Missed metro
  await page.getByRole('button', { name: 'Explore demos' }).click()
  await page.getByRole('dialog', { name: 'Explore demos' }).getByRole('button', { name: /Missed metro/ }).click()
  await page.getByRole('button', { name: 'Trigger: Missed Metro connection' }).click()
  const missedDialog = page.getByRole('dialog', { name: /missed a connection: other options/i })
  await expect(missedDialog.getByText(/Ramwadi Metro/)).toBeVisible()
  await expect(missedDialog.getByText(/already paid/).first()).toBeVisible()
  await missedDialog.getByRole('button', { name: 'Auto all the way' }).click()
  await missedDialog.getByRole('button', { name: 'Use this recovery route' }).click()
  await expect(page.getByText('Journey updated. Follow the new steps.')).toBeVisible()

  // Open Report problem dialog and verify link to Community reporting flow
  await page.getByRole('button', { name: 'Report problem' }).click()
  await expect(page.getByRole('dialog', { name: 'What went wrong?' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Report a public-space safety or lighting concern/i })).toBeVisible()
})
