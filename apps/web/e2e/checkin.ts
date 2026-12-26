import { expect, type Page } from '@playwright/test'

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
