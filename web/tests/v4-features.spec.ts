import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { blockTiles, compareRoutes, noHorizontalOverflow, openDemoPreferences, signIn } from './passenger'

async function captureV4(page: Page, name: string, fullPage = true) {
  if (process.env.RAASTA_CAPTURE_V4 !== '1') return
  const dir = resolve('..', 'docs', 'v4', 'screenshots')
  await mkdir(dir, { recursive: true })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.screenshot({ path: resolve(dir, `${name}.png`), animations: 'disabled', fullPage })
}

test.beforeEach(async ({ context }) => {
  await blockTiles(context)
})

test('onboarding registration, PIN validation, returning PIN login, and profile-to-SOS sync', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'V4 auth & profile flow runs in Chromium.')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')

  // Switch to Create account tab
  await page.getByRole('tab', { name: /Create account/i }).click()
  await captureV4(page, 'v4-register-mobile', false)

  // Validation: invalid mobile & PIN mismatch
  await page.getByLabel('Full name').fill('Priya Deshmukh')
  await page.getByLabel('Personal mobile number').fill('12345')
  await page.getByLabel('Trusted contact name').fill('Sunita Deshmukh')
  await page.getByLabel('Trusted contact mobile').fill('9822011223')
  await page.getByLabel('6-digit security PIN', { exact: true }).fill('246810')
  await page.getByLabel('Confirm security PIN').fill('111111')
  await page.getByRole('button', { name: 'Create account & continue' }).click()
  await expect(page.locator('#err-mobileNumber')).toContainText(/valid 10-digit Indian mobile/i)
  await expect(page.locator('#err-regConfirmPin')).toContainText(/PIN confirmation does not match/i)

  // Fix inputs & confirm emergency consent
  await page.getByLabel('Personal mobile number').fill('9876543210')
  await page.getByLabel('Confirm security PIN').fill('246810')
  await page.getByLabel(/consent to save and use my emergency contact/i).check()
  await page.getByRole('button', { name: 'Create account & continue' }).click()

  await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible()
  await expect(page.getByText(/Signed in as/i)).toContainText('Priya Deshmukh')
  await noHorizontalOverflow(page)

  // Verify SOS immediately shows registered trusted contact
  await page.getByRole('button', { name: 'Assist' }).click()
  await expect(page.getByText('Sunita Deshmukh').first()).toBeVisible()
  await expect(page.getByText('+91 9822011223').first()).toBeVisible()

  // Update trusted contact in Settings and verify immediate sync in SOS
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Full name').first().fill('Priya D. Kulkarni')
  await page.getByRole('button', { name: 'Save profile details' }).click()
  await expect(page.getByText('Profile details saved.')).toBeVisible()
  await page.getByLabel('Contact 1 name').fill('Ramesh Kulkarni')
  await page.getByRole('button', { name: 'Save trusted contacts' }).click()
  await expect(page.getByText('Trusted family contacts saved.')).toBeVisible()

  await page.getByRole('button', { name: 'Assist' }).click()
  await expect(page.getByText('Priya D. Kulkarni').first()).toBeVisible()
  await expect(page.getByText('Ramesh Kulkarni').first()).toBeVisible()

  // Lock session / Sign out -> Returning user PIN login
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Lock session / Sign out' }).click()
  await expect(page.getByText(/Welcome back, Priya D\. Kulkarni/i)).toBeVisible()
  await captureV4(page, 'v4-pin-login-mobile', false)

  // Accessibility scan on returning PIN login screen
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()).violations).toEqual([])

  // Incorrect PIN rejected
  const pinInput = page.getByLabel('6-digit security PIN')
  await pinInput.fill('000000')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('alert')).toContainText(/Incorrect PIN/i)

  // Show/hide PIN toggle & correct PIN login
  await page.getByRole('button', { name: /Show PIN/i }).click()
  await expect(pinInput).toHaveAttribute('type', 'text')
  await pinInput.fill('246810')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('heading', { name: 'Plan a journey' })).toBeVisible()
})

test('enhanced SOS and Silent SOS handle GPS granted and denied without real calls or messages', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'V4 SOS flow runs in Chromium.')
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (ok: PositionCallback) =>
          ok({
            coords: {
              latitude: 18.5204,
              longitude: 73.8567,
              accuracy: 18,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          } as GeolocationPosition),
      },
    })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)

  await page.getByRole('button', { name: 'Assist' }).click()
  await expect(page).toHaveURL(/\/assist$/)

  // Verify 4+ emergency categories + no fabricated OSM hospital/police phone numbers
  await expect(page.getByText('National Emergency Response').first()).toBeVisible()
  await expect(page.getByText('112').first()).toBeVisible()
  await expect(page.getByText(/Women.?s Helpline/i).first()).toBeVisible()
  await expect(page.getByText('1091').first()).toBeVisible()
  await expect(page.getByText('Sunita Deshmukh').first()).toBeVisible()
  await expect(page.getByText('Phone unavailable in OSM snapshot').first()).toBeVisible()

  // Trigger Silent SOS — I cannot speak (with GPS granted)
  await page.getByRole('button', { name: /Silent SOS.*cannot speak/i }).click()
  const preview = page.locator('section[aria-label="Distress message and silent channels"] pre')
  await expect(preview).toBeVisible()
  await expect(preview).toContainText('https://www.google.com/maps?q=18.520400,73.856700')
  const message = (await preview.textContent()) ?? ''
  expect(message).toContain('URGENT: I need help. I may be in danger and may not be able to speak.')
  expect(message).toContain('Priya Deshmukh')
  expect(message).toContain('Sent through Raasta SOS.')
  await captureV4(page, 'v4-silent-sos-mobile', true)

  // Simulation mode prevents real external dial/SMS and logs in timeline
  const simSwitch = page.getByLabel(/Demo Simulation Mode/i)
  if (!(await simSwitch.isChecked())) await simSwitch.check()
  await page.getByRole('button', { name: /Simulate SMS to Trusted Contact/i }).click()
  await expect(page.getByText(/\[Simulated\] Prefill SMS/i).first()).toBeVisible()

  // Cancel SOS session
  await page.getByRole('button', { name: 'Cancel SOS' }).click()
  await expect(page.getByText(/Cancelled SOS session/i)).toBeVisible()

  // Now simulate denied/unavailable geolocation
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_ok: PositionCallback, err: PositionErrorCallback) =>
          err({ code: 1, message: 'User denied Geolocation', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError),
      },
    })
  })
  await page.getByRole('button', { name: /Silent SOS.*cannot speak/i }).click()
  await expect(preview).toContainText('Unavailable (location permission denied / GPS unavailable)')
  const deniedMessage = (await preview.textContent()) ?? ''
  expect(deniedMessage).not.toContain('google.com/maps?q=')
  await noHorizontalOverflow(page)
})

test('custom map route drawing connects waypoints sequentially without premature destination shortcuts, supports transport/fare, and compares cleanly', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'V4 custom route drawing runs in Chromium.')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await openDemoPreferences(page)
  await compareRoutes(page)

  // Sixth option: Draw My Own Route
  const drawBtn = page.getByRole('button', { name: 'Draw My Own Route' })
  await expect(drawBtn).toBeVisible()
  await drawBtn.click()
  await expect(page).toHaveURL(/\/custom-route$/)

  // 0 waypoints: zero route polylines (origin and destination are NOT prematurely connected!)
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(0)

  // Add P1 via map click -> connects Origin -> P1 ONLY (1 active continuous polyline = 2 path elements: outer + inner)
  await page.locator('.raasta-map-canvas').click({ position: { x: 230, y: 110 } })
  await expect(page.getByText(/1 custom waypoint placed/)).toBeVisible()
  await expect(page.locator('.raasta-map-dot--waypoint')).toHaveCount(1)
  await expect(page.locator('.raasta-map-dot--waypoint').first()).toHaveText('1')
  await expect.poll(() => page.locator('.leaflet-overlay-pane path').count()).toBe(2)

  // Rapidly add P2, P3, P4, P5 -> single continuous polyline (still 2 path elements, numbered 1..5, zero stale/duplicate lines)
  await page.locator('.raasta-map-canvas').click({ position: { x: 205, y: 120 } })
  await page.locator('.raasta-map-canvas').click({ position: { x: 185, y: 130 } })
  await page.locator('.raasta-map-canvas').click({ position: { x: 165, y: 138 } })
  await page.locator('.raasta-map-canvas').click({ position: { x: 145, y: 148 } })
  await expect(page.getByText(/5 custom waypoints placed/)).toBeVisible()
  await expect(page.locator('.raasta-map-dot--waypoint')).toHaveCount(5)
  await expect(page.locator('.raasta-map-dot--waypoint').nth(4)).toHaveText('5')
  await expect.poll(() => page.locator('.leaflet-overlay-pane path').count()).toBe(2)
  await captureV4(page, 'v4-custom-route-draw-mobile', false)

  // Undo removes latest waypoint (back to 4), Remove last removes another (3), Clear removes all geometry (0 paths)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText(/4 custom waypoints placed/)).toBeVisible()
  await page.getByRole('button', { name: 'Remove last waypoint' }).click()
  await expect(page.getByText(/3 custom waypoints placed/)).toBeVisible()
  await page.getByRole('button', { name: 'Clear route' }).click()
  await expect(page.getByText(/custom waypoint/)).toHaveCount(0)
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(0)

  // Draw sequential route via Add midpoint (P1, P2) and Finish drawing -> connects to Destination once
  await page.getByRole('button', { name: 'Add midpoint' }).click()
  await page.getByRole('button', { name: 'Add midpoint' }).click()
  await page.getByRole('button', { name: 'Finish drawing' }).click()

  // Verify Safety Intelligence assessment & transport mode selection -> Auto fare + OnePass eligibility
  await expect(page.getByRole('heading', { name: 'Assessment summary' })).toBeVisible()
  await expect(page.getByText(/Select transport mode/i).first()).toBeVisible()
  await page.getByRole('button', { name: 'Auto', exact: true }).click()
  await expect(page.getByText(/Published auto meter rate/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /Book Demo OnePass \(Auto\)/i })).toBeVisible()
  await expect(page.getByText(/Observed concern:/i)).toBeVisible()
  await expect(page.getByText(/Evidence confidence:/i)).toBeVisible()
  await captureV4(page, 'v4-custom-route-assessed-mobile', false)

  // Save route & compare in CompareRoutes
  await page.getByRole('button', { name: 'Save route' }).click()
  await expect(page).toHaveURL(/\/compare$/)
  const customCard = page.getByRole('article', { name: 'Custom Route comparison card' })
  await expect(customCard).toBeVisible()
  await expect(customCard.getByText('User-defined')).toBeVisible()
  await expect(customCard.getByRole('button', { name: 'Compare' })).toHaveAttribute('aria-pressed', 'true')
  await captureV4(page, 'v4-compare-with-custom-mobile', true)
  await noHorizontalOverflow(page)

  // Also verify desktop layout for custom route drawer
  await page.setViewportSize({ width: 1280, height: 860 })
  await customCard.getByRole('button', { name: 'Edit' }).click()
  await expect(page).toHaveURL(/\/custom-route$/)
  await expect(page.locator('.raasta-map-canvas')).toBeVisible()
  await noHorizontalOverflow(page)
})
