import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Page, TestInfo } from '@playwright/test'

const representative = new Map([[390, 'mobile'], [768, 'tablet'], [1440, 'desktop']])

export async function captureScreen(page: Page, info: TestInfo, name: string) {
  if (process.env.RAASTA_CAPTURE !== '1') return
  const viewport = page.viewportSize()
  const group = viewport && representative.get(viewport.width)
  if (!group || (info.project.name !== 'chromium' && !(info.project.name === 'firefox' && group === 'desktop'))) return
  const destination = resolve('..', 'docs', 'web', 'screenshots', group)
  await mkdir(destination, { recursive: true })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.screenshot({
    path: resolve(destination, name + '.png'),
    animations: 'disabled',
    fullPage: ['arrival', 'checks', 'feedback', 'reports'].includes(name),
  })
}

export async function capturePhase3(page: Page, folder: 'mobile' | 'desktop', name: string, fullPage = true) {
  if (process.env.RAASTA_CAPTURE_PHASE3 !== '1') return
  const destination = resolve('..', 'docs', 'phase3', 'screenshots', folder)
  await mkdir(destination, { recursive: true })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await page.screenshot({
    path: resolve(destination, `${name}.png`),
    animations: 'disabled',
    fullPage,
  })
}

