import type { Item } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'
import { weakText } from './contrast.ts'
import { check, dayList, field, message, openDay, sheet, undo, words } from './day.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin } from './twin.ts'

// Things that repeat, on the made-up Friday. All days of one are one row, until something happens to a single day.
test.use({ timezoneId: 'UTC' })

const meant = (page: Page) => page.locator('.meant')
const strip = (page: Page) => page.getByRole('radiogroup', { name: 'Open day' })
const go = async (page: Page, day: RegExp) => {
  await strip(page).getByRole('radio', { name: day }).click()
  await expect(strip(page).getByRole('radio', { name: day })).toBeChecked()
}
const nextWeek = (page: Page) => page.getByRole('region', { name: 'Day list' }).getByRole('button', { name: 'Week after' }).click()
const line = (page: Page, title: string) => page.locator('[data-line]:not([inert])').filter({ hasText: title })
const scope = (page: Page, name: string) => sheet(page).getByRole('radiogroup', { name: 'Change' }).getByRole('radio', { name })
const how = (page: Page, name: string) => sheet(page).getByRole('radiogroup', { name: 'Repeats' }).getByRole('radio', { name, exact: true })
const ok = (page: Page) => sheet(page).getByRole('button', { name: 'OK' }).click()

async function type(page: Page, text: string) {
  await field(page).fill(text)
  await field(page).press('Enter')
  await expect(field(page)).toHaveValue('')
}

test('typed words say what they mean before they add it, and then it stands on its days', { tag: '@safari' }, async ({ page }) => {
  await openDay(page)
  await field(page).fill('stretch mon wed fri 18:00 until october')
  await expect(meant(page)).toHaveText('Stretch, every Mon, Wed and Fri 18:00, 30 min workout, until Thu 30 Sep')
  await field(page).fill('stretch every mon fri 18:00 until 21 september')
  await expect(meant(page)).toHaveText('Stretch, every Mon and Fri 18:00, 30 min workout, until Tue 21 Sep')
  await field(page).press('Enter')
  await expect(line(page, 'Stretch').getByLabel('Repeats')).toBeVisible()

  await go(page, /^Saturday, 11/)
  await expect(line(page, 'Stretch')).toHaveCount(0)
  await nextWeek(page)
  await go(page, /^Monday, 13/)
  await expect(line(page, 'Stretch')).toHaveCount(1)
  await nextWeek(page)
  await go(page, /^Monday, 20/)
  await expect(line(page, 'Stretch')).toHaveCount(1)
  await go(page, /^Friday, 24/)
  await expect(line(page, 'Stretch')).toHaveCount(0)

  // It is one row, also after everything here is forgotten.
  await forgetCopy(page)
  const rows = ((await onTwin(page, 'items')) as Item[]).filter(({ title }) => title === 'Stretch')
  expect(rows).toHaveLength(1)
})

test('days without "every" can become every week with one click', async ({ page }) => {
  await openDay(page)
  await field(page).fill('yoga tue thu')
  await expect(meant(page).locator('p')).toHaveCount(2)
  await meant(page).getByRole('button', { name: 'Every week' }).click()
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('yoga tue thu every week')
  await expect(meant(page)).toHaveText(/^Yoga, every Tue and Thu, 30 min workout, from Tue 14 Sep$/)
})

test('what it can not do is said, and nothing is added', async ({ page }) => {
  await openDay(page)
  const before = await dayList(page)
  await field(page).fill('run 3 times a week')
  await field(page).press('Enter')
  await expect(meant(page)).toHaveAttribute('data-asked', '')
  await expect(meant(page)).toContainText('make a habit')
  await expect(field(page)).toHaveValue('run 3 times a week')
  expect(await dayList(page)).toEqual(before)
})

test('one day is ticked, moved and removed, and the others stay as they were', { tag: '@safari' }, async ({ page }) => {
  await openDay(page)
  await type(page, 'tidy up every day 18:00')
  await check(page, 'Tidy up').click()
  await expect(check(page, 'Tidy up')).toBeChecked()

  await go(page, /^Saturday, 11/)
  await expect(check(page, 'Tidy up')).not.toBeChecked()
  await words(page, 'Tidy up').click()
  await expect(scope(page, 'Only this day')).toBeChecked()
  await expect(sheet(page)).toContainText('It comes every day 18:00.')
  await sheet(page).getByRole('textbox', { name: 'Time' }).fill('9:00')
  await ok(page)
  await expect(message(page)).toContainText('Tidy up moved to 09:00')
  await expect(line(page, 'Tidy up').locator('time')).toHaveText('09:00')

  await go(page, /^Sunday, 12/)
  await expect(line(page, 'Tidy up').locator('time')).toHaveText('18:00')
  await words(page, 'Tidy up').click()
  await sheet(page).getByRole('button', { name: 'Remove this day' }).click()
  await expect(line(page, 'Tidy up')).toHaveCount(0)
  await undo(page)
  await expect(line(page, 'Tidy up')).toHaveCount(1)
  await line(page, 'Tidy up').getByRole('checkbox').press('Delete')
  await expect(line(page, 'Tidy up')).toHaveCount(0)

  await nextWeek(page)
  await go(page, /^Monday, 13/)
  await expect(line(page, 'Tidy up').locator('time')).toHaveText('18:00')
})

test('a line begins to repeat in its sheet, and changes from one day on', async ({ page }) => {
  await openDay(page)
  await type(page, 'Water the plants 19:00')
  await words(page, 'Water the plants').click()
  await expect(how(page, 'Never')).toBeChecked()
  await how(page, 'Weekly').click()
  await expect(sheet(page).getByRole('button', { name: 'Friday' })).toHaveAttribute('aria-pressed', 'true')
  await sheet(page).getByRole('button', { name: 'Tuesday' }).click()
  await expect(sheet(page)).toContainText('It comes every Tue and Fri.')
  await sheet(page).getByRole('textbox', { name: 'Until' }).fill('november')
  await ok(page)
  await expect(message(page)).toContainText('Water the plants repeats every Tue and Fri 19:00, until Sun 31 Oct')

  // From Tuesday on it is later, and today stays.
  await nextWeek(page)
  await go(page, /^Tuesday, 14/)
  await words(page, 'Water the plants').click()
  await scope(page, 'From here on').click()
  await expect(sheet(page).getByRole('textbox', { name: 'Until' })).toHaveValue('Sun 31 Oct')
  await sheet(page).getByRole('textbox', { name: 'Time' }).fill('20:00')
  await ok(page)
  await expect(message(page)).toContainText('every Tue and Fri 20:00')
  await go(page, /^Friday, 17/)
  await expect(line(page, 'Water the plants').locator('time')).toHaveText('20:00')
  await page.getByRole('button', { name: 'Back to today' }).click()
  await expect(line(page, 'Water the plants').locator('time')).toHaveText('19:00')

  // And from Friday on it is gone.
  await nextWeek(page)
  await words(page, 'Water the plants').click()
  await scope(page, 'From here on').click()
  await sheet(page).getByRole('button', { name: 'Remove from here on' }).click()
  await expect(message(page)).toContainText('Water the plants removed from Fri 17 Sep on')
  await expect(line(page, 'Water the plants')).toHaveCount(0)
  await go(page, /^Tuesday, 14/)
  await expect(line(page, 'Water the plants')).toHaveCount(1)
})

test('looking at what can change is no change', async ({ page }) => {
  await openDay(page)
  await type(page, 'stretch every day 18:00')
  await go(page, /^Saturday, 11/)
  await words(page, 'Stretch').click()
  await scope(page, 'From here on').click()
  await ok(page)
  await expect(sheet(page)).toHaveCount(0)
  await expect.poll(async () => ((await onTwin(page, 'items')) as Item[]).filter(({ title }) => title === 'Stretch')).toHaveLength(1)
  await page.keyboard.press('Control+z')
  await expect(message(page)).toContainText('Undone: Stretch, every day 18:00')
})

test('everything in the sheet can be read, and no button is cut off on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDay(page)
  await type(page, 'stretch every mon fri 18:00')
  await words(page, 'Stretch').click()
  await scope(page, 'From here on').click()
  await sheet(page).getByRole('textbox', { name: 'Every' }).scrollIntoViewIfNeeded()
  await still(page)
  expect(await weakText(page)).toEqual([])
  const cut = await sheet(page).evaluate((panel) => {
    const right = panel.getBoundingClientRect().right
    return [...panel.querySelectorAll('button, input')].filter((one) => one.getBoundingClientRect().right > right + 0.5).length
  })
  expect(cut).toBe(0)
})
