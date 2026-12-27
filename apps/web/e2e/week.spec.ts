import { COLORS } from '@lifemaxxing/core'
import { expect, type Locator, type Page } from '@playwright/test'
import { weakText } from './contrast.ts'
import { openDay, sheet } from './day.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { block, column, hours, openWeek } from './week.ts'

test.use({ timezoneId: 'UTC' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const heads = (page: Page) => page.locator('.week-head').allInnerTexts()
const box = async (it: Locator) => (await it.boundingBox())!

test('the week shows everything that is planned', { tag: '@safari' }, async ({ page }) => {
  await openWeek(page)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('My week')
  await expect(page.locator('.page-head')).toContainText('6 to 12 September')
  expect(await heads(page)).toEqual(['Mon 6', 'Tue 7', 'Wed 8', 'Thu 9', 'Fri 10', 'Sat 11', 'Sun 12'])
  // 30 things to do, and the two supplements that are taken together on each day.
  await expect(page.locator('.week-block')).toHaveCount(30 + 7)
  await expect(page.locator('.week-chip')).toHaveCount(3)
  await expect(column(page, 'Friday, 10 September').getByRole('button')).toHaveText([/Vitamin D/, /Deep work/, /Gym/, /Call Mum/, /Tidy up/, /Film night/])
  await expect(page.getByRole('group', { name: 'Friday, 10 September, anytime' }).getByRole('button')).toHaveText(['Read 20 pages'])
  await expect(block(page, 'Gym')).toHaveAccessibleName('Gym, 14:00 to 15:00, flexible, Body')
  await expect(block(page, 'Swim')).toHaveAccessibleName('Swim, 08:00 to 09:00, Body, done')
})

test('a block stands at its time and is as high as it is long', async ({ page }) => {
  await openWeek(page)
  await still(page)
  const [gym, film, head] = [await box(block(page, 'Gym')), await box(block(page, 'Film night')), await box(page.getByRole('link', { name: /, today$/ }))]
  const hour = (film.y - gym.y) / 6
  expect(gym.height).toBeGreaterThan(hour * 0.9)
  expect(gym.height).toBeLessThan(hour)
  expect(film.height).toBeGreaterThan(hour * 1.9)
  expect(gym.x).toBeLessThan(head.x)
  expect(gym.x + gym.width).toBeGreaterThan(head.x + head.width)
})

test('blocks that overlap stand side by side, the others keep the whole column', async ({ page }) => {
  await openWeek(page)
  await still(page)
  const [dentist, workshop, pilates] = [await box(block(page, 'Dentist')), await box(block(page, 'Workshop')), await box(block(page, 'Pilates', '2027-09-08'))]
  expect(dentist.x + dentist.width).toBeLessThanOrEqual(workshop.x)
  expect(workshop.y).toBeLessThan(dentist.y + dentist.height)
  expect(workshop.x + workshop.width).toBeCloseTo(pilates.x + pilates.width, 0)
  expect(pilates.width).toBeGreaterThan(dentist.width * 1.9)
})

test('the line for the current time is in its place, and only in this week', async ({ page }) => {
  await openWeek(page)
  await still(page)
  const [line, gym, film] = [await box(page.locator('.week-now')), await box(block(page, 'Gym')), await box(block(page, 'Film night'))]
  const hour = (film.y - gym.y) / 6
  // 50 minutes before the gym. A block begins a pixel below its line.
  expect(Math.abs(gym.y - line.y - (hour * 50) / 60 - 1)).toBeLessThan(1)
  await expect(page.locator('.week-now-time')).toHaveText('13:10')
  await expect(page.locator('.week-now')).toBeInViewport()

  await button(page, 'Week after').click()
  await expect(page.locator('.week-now')).toHaveCount(0)
})

test('late in the evening the hours are already scrolled to the time it is now', async ({ page }) => {
  await openWeek(page, { at: '23:30' })
  await expect(page.locator('.week-now')).toBeInViewport()
  await expect(page.locator('.week-now-time')).toHaveText('23:30')
})

test('from week to week, and the address remembers it', { tag: '@safari' }, async ({ page }) => {
  await openWeek(page)
  await button(page, 'Week after').click()
  await expect(page).toHaveURL('/week?day=2027-09-17')
  await expect(page.locator('.page-head')).toContainText('13 to 19 September')
  await page.reload()
  await expect(page.locator('.page-head')).toContainText('13 to 19 September')
  await expect(page.locator('.week-head[data-today]')).toHaveCount(0)

  await button(page, 'This week').click()
  await expect(page).toHaveURL('/week')
  await expect(page.locator('.week-head[data-today]')).toHaveText('Fri 10')
  await button(page, 'Week before').click()
  await expect(page.locator('.page-head')).toContainText('30 August to 5 September')
  await page.goBack()
  await expect(page.locator('.page-head')).toContainText('6 to 12 September')
  await page.goto('/week?day=nonsense')
  await expect(page.locator('.page-head')).toContainText('6 to 12 September')
})

test('the head of a day opens that day', { tag: '@safari' }, async ({ page }) => {
  await openWeek(page)
  await page.getByRole('link', { name: 'Open Saturday, 11 September' }).click()
  await expect(page).toHaveURL('/?day=2027-09-11')
  await expect(page.getByRole('region', { name: 'Day list' })).toContainText('Bike ride')
})

test('a click on a block opens it, and what is changed there shows at once', { tag: '@safari' }, async ({ page }) => {
  await openWeek(page)
  await block(page, 'Tidy up').click()
  await expect(sheet(page)).toHaveAccessibleName('Tidy up')
  await sheet(page).getByRole('button', { name: 'Later' }).click()
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await expect(block(page, 'Tidy up')).toHaveAccessibleName(/^Tidy up, 17:15 to 18:00/)
  await expect(block(page, 'Tidy up')).toBeFocused()

  await block(page, 'Read 20 pages').click()
  await expect(sheet(page)).toHaveAccessibleName('Read 20 pages')
})

test('supplements that are taken together open their list for that day', async ({ page }) => {
  await openWeek(page)
  await block(page, 'Vitamin D, Omega-3', '2027-09-10').click()
  await sheet(page).getByRole('checkbox', { name: 'Omega-3' }).click()
  await sheet(page).getByRole('checkbox', { name: 'Vitamin D' }).click()
  await page.keyboard.press('Escape')
  await expect(block(page, 'Vitamin D, Omega-3', '2027-09-10')).toHaveAccessibleName(/, done$/)
  await expect(block(page, 'Vitamin D, Omega-3', '2027-09-11')).not.toHaveAccessibleName(/, done$/)
})

test('the made-up day of Today stands in the week too', async ({ page }) => {
  await openDay(page)
  await page.getByRole('link', { name: 'My week' }).click()
  await expect(column(page, 'Friday, 10 September').getByRole('button', { name: /^Gym,/ })).toBeVisible()
  await expect(column(page, 'Friday, 10 September').getByRole('button', { name: /^Call Mum,/ })).toBeVisible()
})

test('the clock and the first day are the ones from the page Me', async ({ page }) => {
  await openWeek(page)
  await page.getByRole('link', { name: 'Me', exact: true }).click()
  await page.getByRole('switch', { name: '24-hour clock' }).click()
  await page.getByRole('radio', { name: 'Sunday' }).click()
  await page.getByRole('link', { name: 'My week' }).click()
  await expect(page.getByRole('heading', { name: 'My week' })).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)
  await expect(page.locator('.page-head')).toContainText('5 to 11 September')
  expect((await heads(page))[0]).toBe('Sun 5')
  await expect(block(page, 'Gym')).toHaveAccessibleName(/2:00.pm to 3:00.pm/i)
})

for (const [width, height] of [
  [1920, 950],
  [1280, 720],
  [1024, 768],
] as const) {
  test(`the whole week fits the window at ${width} x ${height}, and only the hours scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openWeek(page)
    await still(page)
    const sizes = await page.evaluate(() => {
      const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.querySelector('.page')!
      return { side: scrollWidth - clientWidth, down: scrollHeight - clientHeight }
    })
    expect(sizes).toEqual({ side: 0, down: 0 })
    const inner = await hours(page).evaluate((it) => [it.scrollHeight > it.clientHeight, it.scrollWidth <= it.clientWidth])
    expect(inner).toEqual([true, true])
  })
}

test('on a narrow window the week scrolls to the side, not the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openWeek(page)
  await still(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.getByRole('link', { name: 'Open Sunday, 12 September' }).scrollIntoViewIfNeeded()
  await expect(page.getByRole('link', { name: 'Open Sunday, 12 September' })).toBeInViewport({ ratio: 1 })
})

test.describe('the look', () => {
  test.describe.configure({ timeout: 40_000 })
  for (const { key: color, name } of COLORS) {
    test(`all text of the week can be read in ${name}`, async ({ page }) => {
      await openWeek(page, { color })
      await expect(page.locator('html')).toHaveAttribute('data-color', color)
      await still(page)
      expect(await weakText(page)).toEqual([])
      await hours(page).evaluate((it) => it.scrollTo({ top: it.scrollHeight, behavior: 'instant' }))
      await still(page)
      expect(await weakText(page)).toEqual([])
    })
  }
})
