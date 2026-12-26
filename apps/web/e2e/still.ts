import type { Page } from '@playwright/test'

/** Waits until the font is there and nothing moves any more. For measuring places and colors, never before a click test. */
export async function still(page: Page): Promise<void> {
  // Before the page is drawn for the first time nothing moves either.
  await page.locator('main').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => document.getAnimations().every(({ playState }) => playState !== 'running'))
}
