import { expect, type Browser, type Locator, type Page } from '@playwright/test'

// Moving through a check-in, for all tests about them.

export const layer = (page: Page) => page.getByRole('dialog', { name: /check-in/ })
/** The step that is there now. The old one can still be on its way out. */
export const step = (page: Page) => layer(page).locator('.checkin-step:not([inert])')
export const question = (page: Page) => step(page).getByRole('heading', { level: 3 })
/** "Skip", "Next", and what the last step says. */
export const main = (page: Page) => layer(page).locator('.checkin-next')
export const steps = (page: Page) => layer(page).locator('.checkin-dots li').count()

/** Goes on, or back, until this question stands there. */
export async function goTo(page: Page, name: string, button = main(page)) {
  for (;;) {
    const before = await question(page).textContent()
    if (before === name) return
    await button.click()
    await expect(question(page)).not.toHaveText(before!)
  }
}

/** From Today into the evening check-in, with the card or with the button. */
export async function enter(page: Page) {
  await page.getByRole('button', { name: 'Close my day' }).click()
  await expect(layer(page)).toBeVisible()
}

/** Answering a whole check-in takes less than this many clicks or keys. */
export const MOST = 25

/** A hand that counts its clicks and keys. */
export function countingHand(page: Page) {
  let count = 0
  return {
    count: () => count,
    click: async (target: Locator, position?: { x: number; y: number }) => {
      count += 1
      await target.click({ position })
    },
    press: async (...keys: string[]) => {
      count += keys.length
      for (const key of keys) await page.keyboard.press(key)
    },
  }
}

/** Nothing opens by itself, although the page had the time for it. */
export async function staysAway(page: Page) {
  await page.getByRole('region', { name: 'Rings' }).waitFor()
  await page.waitForTimeout(700)
  await expect(layer(page)).toHaveCount(0)
}

/** Opens the planner on another laptop: it only knows what the server has. */
export async function onOtherLaptop(page: Page, browser: Browser): Promise<Page> {
  const rows = await page.evaluate(() => localStorage.getItem('twin')!)
  const other = await (await browser.newContext()).newPage()
  await other.clock.setFixedTime(await page.evaluate(() => Date.now()))
  await other.addInitScript((text) => localStorage.setItem('twin', text), rows)
  await other.goto('/')
  return other
}
