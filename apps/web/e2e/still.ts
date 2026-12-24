import type { Page } from '@playwright/test'

/** Waits until the font is there and nothing moves any more. For measuring places and colors, never before a click test. */
export async function still(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => document.getAnimations().every(({ playState }) => playState !== 'running'))
}
