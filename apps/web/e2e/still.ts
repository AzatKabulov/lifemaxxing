import type { Page } from '@playwright/test'

/** Waits until the font is there and nothing moves any more. For measuring places and colors, never before a click test. */
export async function still(page: Page): Promise<void> {
  // Before the page is drawn for the first time nothing moves either.
  await page.locator('main').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  // The browser only knows its own animations. A line that makes room is moved by a script, so its place has to stay the same too.
  // Exactly the same: a spring gets very slow at its end, less than a tenth of a pixel from picture to picture.
  await page.evaluate(() => Reflect.deleteProperty(window, 'places'))
  await page.waitForFunction(() => {
    const all = window as unknown as { places?: string }
    const before = all.places
    all.places = Array.from(document.body.querySelectorAll('*'), (one) => {
      const { left, top } = one.getBoundingClientRect()
      return `${left} ${top}`
    }).join()
    return all.places === before && document.getAnimations().every(({ playState }) => playState !== 'running')
  })
}
