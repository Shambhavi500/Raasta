import { expect, test } from '@playwright/test'
import { capturePhase3 } from './capture'
import { blockTiles, noHorizontalOverflow, signIn } from './passenger'

test.beforeEach(async ({ context }) => {
  await blockTiles(context)
})

test('completes community report submission, corroboration, institutional moderation and resolution', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Community + Insights lifecycle runs in Chromium.')
  await page.setViewportSize({ width: 1280, height: 860 })
  await signIn(page)

  // Navigate via bottom nav to Community
  await capturePhase3(page, 'desktop', 'planner-desktop', false)
  await page.getByRole('button', { name: 'Community' }).click()
  await expect(page).toHaveURL(/\/community$/)
  await expect(page.getByRole('heading', { name: 'Community safety' })).toBeVisible()
  await noHorizontalOverflow(page)

  // Corroborate an existing report (once per session)
  const firstCorroborate = page.getByRole('button', { name: 'Confirm concern' }).first()
  await expect(firstCorroborate).toBeVisible()
  await firstCorroborate.click()
  await expect(page.getByRole('button', { name: 'Confirmed by you' }).first()).toBeDisabled()
  await capturePhase3(page, 'desktop', 'community-desktop')

  // Submit a new unsafe crossing concern
  await page.getByRole('button', { name: 'Report a concern' }).click()
  await expect(page).toHaveURL(/\/community\/report$/)
  await page.getByRole('button', { name: /Unsafe crossing/ }).click()
  await page.getByLabel(/Corridor area/).selectOption('deccan-gymkhana')
  await page.getByPlaceholder(/Streetlight out/i).fill('Pedestrian signal phase too short at rush hour.')
  await page.getByLabel(/moderation and uses coarse corridor area/i).check()
  await capturePhase3(page, 'desktop', 'report-concern-desktop')
  await page.getByRole('button', { name: 'Submit concern' }).click()
  await expect(page.getByRole('heading', { name: 'Concern submitted' })).toBeVisible()
  await page.getByRole('button', { name: 'View in Community' }).click()
  await expect(page).toHaveURL(/\/community$/)

  // Open Raasta Insights and execute moderation -> assignment -> resolution
  await page.getByRole('button', { name: 'Open Raasta Insights' }).click()
  await expect(page).toHaveURL(/\/insights$/)
  await expect(page.getByText('Institutional Accountability & Impact Overview')).toBeVisible()
  await capturePhase3(page, 'desktop', 'insights-desktop')
  await noHorizontalOverflow(page)

  // Approve pending concern, then resolve it
  await page.getByRole('button', { name: 'Needs review', exact: true }).click()
  await page.getByRole('button', { name: 'Approve (Moderate)' }).first().click()
  await page.getByRole('button', { name: 'Active', exact: true }).click()
  await page.getByRole('button', { name: 'Mark resolved' }).first().click()
  await page.getByRole('button', { name: 'Resolved', exact: true }).click()
  await expect(page.getByText(/Issue verified resolved in institutional workflow/i).first()).toBeVisible()
})

test('supports consent-based trusted sharing, separate private incident notes, multilingual persistence, and deep URL refreshes', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'Assist + Settings + i18n flow runs in Chromium.')
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)

  // Assist page: trusted share & private note
  await capturePhase3(page, 'mobile', 'planner-mobile', false)
  await page.getByRole('button', { name: 'Assist' }).click()
  await expect(page).toHaveURL(/\/assist$/)
  await page.getByRole('button', { name: 'Share selected details' }).click()
  await expect(page.getByText(/Saved share records \(1\)/)).toBeVisible()
  await page.getByRole('button', { name: 'Revoke link' }).click()
  await expect(page.getByText('Revoked')).toBeVisible()

  await page.getByPlaceholder(/Personal record/i).fill('Unlit wait area near pickup turn.')
  await page.getByLabel(/Save only to this browser/i).check()
  await page.getByRole('button', { name: 'Save private record' }).click()
  await expect(page.getByText(/Your private records \(1\)/)).toBeVisible()
  await capturePhase3(page, 'mobile', 'assist-mobile')
  await noHorizontalOverflow(page)

  // Private note must NEVER appear in Insights even after reloading /insights directly
  await page.goto('/insights')
  await expect(page.getByText('Institutional Accountability & Impact Overview')).toBeVisible()
  await capturePhase3(page, 'mobile', 'insights-mobile')
  await expect(page.getByText('Unlit wait area near pickup turn.')).toHaveCount(0)

  // Deep URL refresh on /settings and language persistence (en -> mr -> hi -> en)
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/settings$/)
  await page.getByRole('button', { name: /मराठी/ }).click()
  await expect(page.getByRole('heading', { name: 'सेटिंग्ज व गोपनीयता' })).toBeVisible()
  await capturePhase3(page, 'mobile', 'settings-marathi-mobile')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'सेटिंग्ज व गोपनीयता' })).toBeVisible()

  await page.getByRole('button', { name: /हिन्दी/ }).click()
  await expect(page.getByRole('heading', { name: 'सेटिंग्स और गोपनीयता' })).toBeVisible()
  await capturePhase3(page, 'mobile', 'settings-hindi-mobile')
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page.getByRole('heading', { name: 'Settings & privacy' })).toBeVisible()

  // Delete private data cleanly
  await page.getByRole('button', { name: 'Delete private notes & shares' }).click()
  await expect(page.getByText(/0 private notes, 0 share tokens/)).toBeVisible()
})
