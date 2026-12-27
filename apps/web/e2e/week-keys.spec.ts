import { expect, type Page } from '@playwright/test'
import { message, sheet } from './day.ts'
import { test } from './test.ts'
import { block, openWeek } from './week.ts'

test.use({ timezoneId: 'UTC' })

const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key)
}

test('the week is one stop for Tab, and the arrows go from block to block', async ({ page }) => {
  await openWeek(page)
  // And the tray beside it is another one.
  for (const card of ['.week-card', '.week-tray']) await expect(page.locator(`${card} [data-block][tabindex="0"]`)).toHaveCount(1)
  await block(page, 'Gym').focus()
  await press(page, 'ArrowDown')
  await expect(block(page, 'Call Mum')).toBeFocused()
  await press(page, 'ArrowUp', 'ArrowUp')
  await expect(block(page, 'Deep work', '2027-09-10')).toBeFocused()
  await press(page, 'ArrowRight')
  await expect(block(page, 'Market')).toBeFocused()
  await press(page, 'End')
  await expect(block(page, 'Party')).toBeFocused()
  await expect(block(page, 'Party')).toBeInViewport()
  await press(page, 'ArrowLeft')
  await expect(block(page, 'Film night')).toBeFocused()
  await press(page, 'Home')
  await expect(block(page, 'Read 20 pages')).toBeFocused()
  await expect(page.locator('.week-card [data-block][tabindex="0"]')).toHaveCount(1)
  await press(page, 'Tab', 'Shift+Tab')
  await expect(block(page, 'Read 20 pages')).toBeFocused()
})

test('Ctrl and an arrow move a block, and it keeps the focus', { tag: '@safari' }, async ({ page }) => {
  await openWeek(page)
  await block(page, 'Gym').focus()
  await press(page, 'Control+ArrowDown')
  await expect(message(page)).toContainText('Gym: 14:00 to 14:15')
  await press(page, 'Control+ArrowRight')
  await expect(message(page)).toContainText('Gym: Fri to Sat')
  await expect(block(page, 'Gym', '2027-09-11')).toBeFocused()
  await press(page, 'Control+ArrowUp', 'Control+ArrowUp')
  await expect(block(page, 'Gym')).toHaveAccessibleName(/^Gym, 13:45 to 14:45/)

  await press(page, 'Control+Home')
  await expect(message(page)).toContainText('Gym: 13:45 to anytime')
  await expect(block(page, 'Gym')).toBeFocused()
  // Back at the first time that is free: the market begins at 10.
  await press(page, 'Control+ArrowDown')
  await expect(block(page, 'Gym')).toHaveAccessibleName(/^Gym, 09:00 to 10:00/)
  await expect(block(page, 'Gym')).toBeFocused()
})

test('Shift and an arrow make it longer and shorter', async ({ page }) => {
  await openWeek(page)
  await block(page, 'Tidy up').focus()
  await press(page, 'Shift+ArrowDown', 'Shift+ArrowDown')
  await expect(block(page, 'Tidy up')).toHaveAccessibleName(/^Tidy up, 17:00 to 18:15/)
  await expect(message(page)).toContainText('Tidy up: 60 min to 75 min')
  await press(page, 'Shift+ArrowUp')
  await expect(block(page, 'Tidy up')).toHaveAccessibleName(/^Tidy up, 17:00 to 18:00/)
  await expect(block(page, 'Tidy up')).toBeFocused()
})

test('over the end of the week a block takes the page along', async ({ page }) => {
  await openWeek(page)
  await block(page, 'Brunch').focus()
  await press(page, 'Control+ArrowRight')
  await expect(page).toHaveURL('/week?day=2027-09-13')
  await expect(page.locator('.page-head')).toContainText('13 to 19 September')
  await expect(block(page, 'Brunch', '2027-09-13')).toBeFocused()
  await press(page, 'Control+ArrowLeft')
  await expect(page.locator('.page-head')).toContainText('6 to 12 September')
  await expect(block(page, 'Brunch', '2027-09-12')).toBeFocused()
})

test('Enter opens, Delete removes, and Ctrl+Z brings it back', async ({ page }) => {
  await openWeek(page)
  await block(page, 'Gym').focus()
  await press(page, 'Enter')
  await expect(sheet(page)).toHaveAccessibleName('Gym')
  await press(page, 'Escape')
  await expect(block(page, 'Gym')).toBeFocused()
  await press(page, 'Delete')
  await expect(message(page)).toContainText('Gym removed')
  // The one that takes its place gets the keys.
  await expect(block(page, 'Call Mum')).toBeFocused()
  await press(page, 'Control+z')
  await expect(block(page, 'Gym')).toBeVisible()
})

test('habits and what is done stay with the keys too', async ({ page }) => {
  await openWeek(page)
  await block(page, 'Swim').focus()
  await press(page, 'Control+ArrowDown', 'Shift+ArrowDown', 'Control+ArrowRight')
  await block(page, 'Vitamin D, Omega-3', '2027-09-10').focus()
  await press(page, 'Control+ArrowDown', 'Shift+ArrowDown', 'Control+ArrowRight', 'Delete')
  await expect(block(page, 'Swim')).toHaveAccessibleName(/^Swim, 08:00 to 09:00/)
  await expect(block(page, 'Vitamin D, Omega-3', '2027-09-10')).toBeFocused()
  await expect(message(page)).toBeEmpty()
})
