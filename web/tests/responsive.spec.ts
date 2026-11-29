import { captureScreen } from './capture'

import { expect, test } from '@playwright/test'
import { blockTiles, compareRoutes, noHorizontalOverflow, openDemoPreferences, signIn } from './passenger'

const viewports = [
  [320, 640], [360, 800], [384, 832], [390, 844], [430, 932],
  [768, 1024], [1024, 768], [1366, 768], [1440, 900], [1920, 1080],
] as const

for (const [width, height] of viewports) {
  test(`fits the planner and route screens at ${width} × ${height}`, async ({ page, context }, info) => {
    test.skip(info.project.name !== 'chromium' && !(info.project.name === 'webkit' && width === 390),
      'Viewport matrix runs in Chromium plus iPhone WebKit at 390 × 844.')
    await page.setViewportSize({ width, height })
    await blockTiles(context)
    await page.goto('/')
    await expect(page.getByRole('tab', { name: 'Create Account' })).toBeVisible()
    await noHorizontalOverflow(page)
    await captureScreen(page, info, 'welcome')
    await signIn(page)
    await page.getByRole('button', { name: /^Departure time/ }).click()
    const departure = page.getByRole('dialog')
    await expect(departure.getByLabel('Departure time (Pune)')).toBeVisible()
    await expect(departure.getByRole('button', { name: 'Set time' })).toBeInViewport()
    await page.keyboard.press('Escape')
    await expect(departure).toBeHidden()
    await noHorizontalOverflow(page)
    await captureScreen(page, info, 'planner')
    await openDemoPreferences(page)
    await expect(page.getByRole('button', { name: 'Find routes' })).toBeInViewport()
    await noHorizontalOverflow(page)
    await captureScreen(page, info, 'preferences')
    await compareRoutes(page, () => captureScreen(page, info, 'checks'))
    await noHorizontalOverflow(page)
    await expect(page.getByRole('button', { name: 'View journey details' })).toBeInViewport()
    await captureScreen(page, info, 'comparison')
    await page.getByRole('button', { name: 'View journey details' }).click()
    await noHorizontalOverflow(page)
    await expect(page.getByRole('button', { name: 'Start journey' })).toBeInViewport()
    await captureScreen(page, info, 'details')
  })
}

test('fits a phone in landscape with enlarged text', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'chromium', 'Landscape and enlarged text run in Chromium.')
  await page.setViewportSize({ width: 640, height: 320 })
  await blockTiles(context)
  await signIn(page)
  await page.evaluate(() => { document.documentElement.style.fontSize = '125%' })
  await noHorizontalOverflow(page)
  await openDemoPreferences(page)
  await noHorizontalOverflow(page)
  await expect(page.getByRole('button', { name: 'Find routes' })).toBeInViewport()
})
