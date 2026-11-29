import { expect, test, type Page } from '@playwright/test'
import { captureScreen } from './capture'
import { blockTiles, noHorizontalOverflow, signIn, startDemoJourney } from './passenger'

async function waitForBus(page: Page) {
  const boarding = page.getByRole('button', { name: "I'm on it" })
  for (let step = 0; step < 3 && !(await boarding.isVisible()); step++) {
    await page.getByRole('button', { name: 'Skip to next step' }).click()
  }
  await expect(boarding).toBeVisible()
}

async function finishJourney(page: Page) {
  const skip = page.getByRole('button', { name: 'Skip to next step' })
  const board = page.getByRole('button', { name: "I'm on it" })
  const arrival = page.getByRole('heading', { name: /You.ve arrived/ })
  for (let step = 0; step < 16; step++) {
    const action = skip.and(page.locator(':enabled')).or(board).or(arrival)
    await expect(action.first()).toBeVisible()
    if (await arrival.isVisible()) return
    if (await board.isVisible()) await board.click()
    else await skip.click()
  }
  await expect(arrival).toBeVisible()
}

test.beforeEach(async ({ context }) => {
  await blockTiles(context)
})

test('recovers from a missed connection and persists feedback and report states', async ({ page }, info) => {
  if (info.project.name === 'chromium') await page.setViewportSize({ width: 390, height: 844 })
  if (info.project.name === 'firefox') await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page)
  await startDemoJourney(page)
  await waitForBus(page)
  await captureScreen(page, info, 'active-journey')
  await page.reload()
  await expect(page.getByRole('button', { name: "I'm on it" })).toBeVisible()
  await page.getByRole('button', { name: 'SOS', exact: true }).click()
  const help = page.getByRole('dialog', { name: 'SOS & Emergency Assist' })
  await expect(help).toBeVisible()
  await expect(help.getByText('Checking mapped places near simulated leg…')).toHaveCount(0)
  await captureScreen(page, info, 'help')
  // In demo simulation mode, switch to Live Device Actions to verify genuine tel: dialer link without placing a call
  const simSwitch = help.getByRole('switch', { name: /Demo Simulation Mode/i })
  if (await simSwitch.isChecked()) await simSwitch.uncheck()
  await help.getByRole('button', { name: /Call 112/ }).first().click()
  await expect(help.getByRole('link', { name: /Continue to call 112/ })).toHaveAttribute('href', 'tel:112')
  await help.getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: 'Report problem' }).click()
  await captureScreen(page, info, 'disruption')
  await page.getByRole('button', { name: 'I missed a connection' }).click()
  const recovery = page.getByRole('dialog', { name: /missed a connection: other options/i })
  await expect(recovery.getByText(/already paid/).first()).toBeVisible()
  await expect(recovery.locator('.recovery-map .leaflet-overlay-pane path').first()).toBeVisible()
  await expect.poll(async () => {
    const mapBox = await recovery.locator('.recovery-map').boundingBox()
    const pathBox = await recovery.locator('.recovery-map .leaflet-overlay-pane path').first().boundingBox()
    return Boolean(mapBox && pathBox && pathBox.width > 5 && pathBox.x + pathBox.width > mapBox.x && pathBox.x < mapBox.x + mapBox.width)
  }).toBe(true)
  await captureScreen(page, info, 'recovery')
  await recovery.getByRole('button', { name: 'Auto all the way' }).click()
  await recovery.getByRole('button', { name: 'Use this recovery route' }).click()
  await expect(page.getByText('Journey updated. Follow the new steps.')).toBeVisible()
  await finishJourney(page)
  await expect(page.getByRole('heading', { name: /You.ve arrived/ })).toBeVisible()
  await noHorizontalOverflow(page)
  await captureScreen(page, info, 'arrival')
  await page.getByRole('button', { name: 'Good', exact: true }).click()
  await page.getByRole('button', { name: 'Missed connection', exact: true }).click()
  await page.getByRole('button', { name: 'Footpath problem', exact: true }).click()
  await page.getByRole('button', { name: 'Send feedback' }).click()
  await expect(page.getByRole('heading', { name: 'Thanks for the feedback' })).toBeVisible()
  await captureScreen(page, info, 'feedback')
  await page.getByRole('button', { name: 'Your reports' }).click()
  const missed = page.getByRole('article').filter({ hasText: 'Missed connection' })
  const footpath = page.getByRole('article').filter({ hasText: 'Footpath problem' })
  await expect(missed.getByText('Waiting for review')).toBeVisible()
  await missed.getByRole('button', { name: 'Verify' }).click()
  await footpath.getByRole('button', { name: 'Reject' }).click()
  await page.reload()
  await expect(missed.getByText('Verified', { exact: true })).toBeVisible()
  await expect(footpath.getByText('Rejected', { exact: true })).toBeVisible()
  await expect(page.getByText('Good', { exact: true })).toBeVisible()
  await captureScreen(page, info, 'reports')

  await page.goto('/')
  await page.getByRole('button', { name: 'Account', exact: true }).click()
  await page.getByRole('button', { name: 'Reset demo', exact: true }).click()
  await page.getByRole('dialog', { name: 'Reset demo?' }).getByRole('button', { name: 'Reset demo', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Create Account' })).toBeVisible()
  await signIn(page)
  await page.goto('/reports')
  await expect(page.getByText(/No reports yet/)).toBeVisible()
})

test('supports a failed bus and lets a passenger keep the plan and confirm boarding', async ({ page }) => {
  await signIn(page)
  await startDemoJourney(page)
  await waitForBus(page)
  await page.getByRole('button', { name: "It didn't come" }).click()
  const recovery = page.getByRole('dialog', { name: /didn.t come.*other options/i })
  await expect(recovery.getByRole('button', { name: 'Use this recovery route' })).toBeVisible()
  await recovery.getByRole('button', { name: 'Keep my current plan' }).click()
  await page.getByRole('button', { name: "I'm on it" }).click()
  await expect(page.getByRole('button', { name: "I'm on it" })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Skip to next step' })).toBeEnabled()
  await finishJourney(page)
})
