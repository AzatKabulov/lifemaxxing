import { COLORS } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'
import { weakText } from './contrast.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { block, loose, openWeek } from './week.ts'

test.use({ timezoneId: 'UTC' })

const MONTH = '/week?view=month'
const day = (page: Page, name: string) => page.getByRole('link', { name: `Open ${name}` })
const area = (page: Page, name: string) => page.getByRole('group', { name: 'Life areas' }).getByRole('button', { name, exact: true })
const small = (page: Page) => page.locator('.page-head p')

test('the month shows what there is to do, and a click opens the day', { tag: '@safari' }, async ({ page }) => {
  await openWeek(page)
  await page.getByRole('radio', { name: 'Month' }).click()
  await expect(page).toHaveURL('/week?view=month')
  await expect(small(page)).toHaveText('September')
  await expect(page.locator('.month-day')).toHaveCount(35)
  await expect(day(page, 'Friday, 10 September, today, 6 things')).toBeVisible()
  await expect(day(page, 'Friday, 17 September, nothing planned')).toBeVisible()
  // Habits are there every day, so they would only stand in the way.
  await expect(page.getByRole('region', { name: 'Month' })).not.toContainText('Vitamin D')

  const friday = page.locator('[data-day="2027-09-10"]')
  await expect(friday.locator('.month-line > span')).toHaveText(['Deep work', 'Read 20 pages', 'Gym'])
  await expect(friday).toContainText('3 more')

  await day(page, 'Saturday, 11 September').click()
  await expect(page).toHaveURL('/?day=2027-09-11')
  await expect(page.getByRole('region', { name: 'Day list' })).toContainText('Bike ride')
  await page.goBack()
  await expect(page.getByRole('region', { name: 'Month' })).toBeVisible()
})

test('from month to month, and back to the week', async ({ page }) => {
  await openWeek(page, { path: MONTH })
  await page.getByRole('button', { name: 'Month after' }).click()
  await expect(small(page)).toHaveText('October')
  await page.reload()
  await expect(small(page)).toHaveText('October')
  await page.getByRole('radio', { name: 'Week' }).click()
  await expect(small(page)).toHaveText('27 September to 3 October')
  await page.getByRole('radio', { name: 'Month' }).click()
  await page.getByRole('button', { name: 'This month' }).click()
  await expect(small(page)).toHaveText('September')
  for (let i = 0; i < 9; i += 1) await page.getByRole('button', { name: 'Month before' }).click()
  await expect(small(page)).toHaveText('December 2026')
})

test('the month with the keys', async ({ page }) => {
  await openWeek(page, { path: MONTH })
  await expect(page.locator('.month-day[tabindex="0"]')).toHaveCount(1)
  await day(page, 'Friday, 10 September').focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await expect(day(page, 'Saturday, 18 September')).toBeFocused()
  await page.keyboard.press('PageDown')
  await expect(small(page)).toHaveText('October')
  await expect(day(page, 'Friday, 1 October')).toBeFocused()
  await page.keyboard.press('PageUp')
  await expect(day(page, 'Wednesday, 1 September')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/?day=2027-09-01')
})

test('only some areas are shown, and the place of the others stays taken', async ({ page }) => {
  await openWeek(page)
  const all = await page.locator('.week-block').count()
  await expect(area(page, 'All')).toHaveAttribute('aria-pressed', 'true')
  await area(page, 'Body').click()
  await expect(page).toHaveURL(/areas=body$/)
  await expect(area(page, 'All')).toHaveAttribute('aria-pressed', 'false')
  await expect(block(page, 'Gym')).toBeVisible()
  await expect(block(page, 'Tidy up')).toHaveCount(0)
  await expect(block(page, 'Read 20 pages')).toHaveCount(0)
  const shown = await page.locator('.week-block').count()
  await expect(page.locator('.week-shape')).toHaveCount(all - shown)
  await expect(page.getByRole('region', { name: 'Without a day' })).toContainText('Nothing in these areas.')

  await area(page, 'Family & home').click()
  await expect(block(page, 'Tidy up')).toBeVisible()
  await page.reload()
  await expect(block(page, 'Tidy up')).toBeVisible()
  await expect(block(page, 'Film night')).toHaveCount(0)

  await page.getByRole('radio', { name: 'Month' }).click()
  await expect(page.locator('[data-day="2027-09-10"] .month-line > span')).toHaveText(['Gym', 'Tidy up'])
  await area(page, 'All').click()
  await expect(page).toHaveURL('/week?view=month')
  await expect(page.locator('[data-day="2027-09-10"]')).toContainText('3 more')
})

test('the tray has what is open and has no day', async ({ page }) => {
  await openWeek(page)
  const tray = page.getByRole('region', { name: 'Without a day' })
  await expect(tray.getByRole('group', { name: 'Quick tasks' }).getByRole('button')).toHaveText(['Buy milk', 'Book a haircut', 'Return the books'])
  await expect(tray.getByRole('group', { name: 'Learn the guitar' }).getByRole('button')).toHaveText(['Play one easy song', 'Learn a fourth chord'])
  await loose(page, 'Buy milk').click()
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Buy milk')
})

for (const [width, height] of [
  [1920, 950],
  [1280, 720],
  [1024, 768],
] as const) {
  test(`the month fits the window at ${width} x ${height}, and no day hides a line`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    // October 2027 has five weeks, August has six.
    for (const path of [MONTH, `${MONTH}&day=2027-08-01`]) {
      await openWeek(page, { path })
      await still(page)
      const over = await page.evaluate(() => {
        const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.querySelector('.page')!
        const cut = [...document.querySelectorAll('.month-day')].filter((one) => one.scrollHeight > one.clientHeight + 1)
        return { side: scrollWidth - clientWidth, down: scrollHeight - clientHeight, cut: cut.length }
      })
      expect(over).toEqual({ side: 0, down: 0, cut: 0 })
    }
  })
}

test.describe('the look', () => {
  for (const { key: color, name } of COLORS) {
    test(`all text of the month can be read in ${name}`, async ({ page }) => {
      await openWeek(page, { color, path: MONTH })
      await expect(page.locator('html')).toHaveAttribute('data-color', color)
      await still(page)
      expect(await weakText(page)).toEqual([])
    })
  }
})
