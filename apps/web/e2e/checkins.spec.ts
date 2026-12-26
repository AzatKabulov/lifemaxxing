import { expect, type Page } from '@playwright/test'
import { goTo, layer, main, question, steps } from './checkin.ts'
import { check, field, openDay } from './day.ts'
import { clickFast, spot } from './hand.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, unplug } from './twin.ts'

// When the check-ins come, and that they never come twice. What they ask is in morning.spec.ts and evening.spec.ts.

test.use({ timezoneId: 'UTC' })

const again = (page: Page) => page.getByRole('button', { name: 'Morning check-in' })
const evening = (page: Page) => page.getByRole('region', { name: 'Evening check-in' })

/** The next morning, in a planner that knows this browser. */
async function nextMorning(page: Page) {
  await page.clock.setFixedTime(new Date('2027-09-11T09:00:00Z'))
  await page.reload()
  await page.getByRole('region', { name: 'Rings' }).waitFor()
}

test('the morning one opens by itself, once', async ({ page }) => {
  await openDay(page, { at: '08:00', morning: true })
  await expect(layer(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(layer(page)).toHaveCount(0)
  await page.reload()
  await expect(again(page)).toBeVisible()
  await page.waitForTimeout(500)
  await expect(layer(page)).toHaveCount(0)
  // Another laptop asks the server first, which knows about it.
  await forgetCopy(page)
  await page.reload()
  await expect(again(page)).toBeVisible()
  await page.waitForTimeout(500)
  await expect(layer(page)).toHaveCount(0)
  await again(page).click()
  await expect(layer(page)).toBeVisible()
})

test('it does not open when it is done, on another day, on another page or in the evening', async ({ page }) => {
  await openDay(page, { at: '08:00' })
  await page.waitForTimeout(500)
  await expect(layer(page)).toHaveCount(0)
  await expect(again(page)).toHaveCount(0)
  await page.clock.setFixedTime(new Date('2027-09-11T09:00:00Z'))
  await page.goto('/me')
  await page.getByRole('heading', { level: 1 }).waitFor()
  await page.waitForTimeout(500)
  await expect(layer(page)).toHaveCount(0)
  await page.goto('/?day=2027-09-10')
  await page.getByRole('region', { name: 'Rings' }).waitFor()
  await page.waitForTimeout(500)
  await expect(layer(page)).toHaveCount(0)
  await page.clock.setFixedTime(new Date('2027-09-11T21:30:00Z'))
  await page.goto('/')
  await expect(evening(page)).toBeVisible()
  await expect(layer(page)).toHaveCount(0)
})

test('on the very first day it only waits', async ({ page }) => {
  await openDay(page, { at: '08:00', empty: true })
  await expect(again(page)).toBeVisible()
  await page.waitForTimeout(500)
  await expect(layer(page)).toHaveCount(0)
  await nextMorning(page)
  await expect(layer(page)).toBeVisible()
})

test('without a connection it comes a little later, but never in the middle of a click', async ({ page }) => {
  await openDay(page)
  await unplug(page)
  await nextMorning(page)
  await page.waitForTimeout(400)
  await expect(layer(page)).toHaveCount(0)
  await expect(layer(page)).toBeVisible({ timeout: 6000 })

  await page.clock.setFixedTime(new Date('2027-09-12T09:00:00Z'))
  await page.reload()
  await field(page).click()
  await page.waitForTimeout(3500)
  await expect(layer(page)).toHaveCount(0)
  await expect(again(page)).toBeVisible()
})

test('a tab that stayed open all night asks at the first move of the hand', async ({ page }) => {
  await openDay(page, { at: '21:30' })
  await page.mouse.move(300, 300)
  await page.clock.setFixedTime(new Date('2027-09-11T07:00:00Z'))
  await page.waitForTimeout(300)
  await expect(layer(page)).toHaveCount(0)
  await page.mouse.move(320, 320)
  await expect(layer(page)).toBeVisible()
  await expect(question(page)).toHaveText('How long did you sleep?')
})

test('a click beside it does nothing, and the page below gets nothing either', async ({ page }) => {
  await openDay(page, { at: '08:00', morning: true })
  await expect(layer(page)).toBeVisible()
  await page.mouse.click(60, 500)
  await expect(layer(page)).toBeVisible()
  await expect(page).toHaveURL('/')
})

test('a reload goes on where it was, with all answers', async ({ page }) => {
  await openDay(page, { at: '08:00', morning: true })
  await goTo(page, 'How do you feel?')
  await layer(page).getByRole('radiogroup', { name: 'Mood' }).getByRole('radio', { name: 'Good' }).click()
  await main(page).click()
  await expect(question(page)).toHaveText('Still open from before')
  await page.reload()
  await expect(question(page)).toHaveText('Still open from before')
  await layer(page).getByRole('button', { name: 'Back' }).click()
  await expect(layer(page).getByRole('radiogroup', { name: 'Mood' }).getByRole('radio', { name: 'Good' })).toBeChecked()
})

test('a second tab leaves it alone, and it closes there when it is finished here', async ({ page, context }) => {
  await openDay(page, { at: '08:00', morning: true })
  await expect(layer(page)).toBeVisible()
  const other = await context.newPage()
  await openDay(other, { at: '08:01' })
  await expect(again(other)).toBeVisible()
  await expect(layer(other)).toHaveCount(0)
  await again(other).click()
  await expect(layer(other)).toBeVisible()

  // As many quick clicks on the same place as it has steps skip all of it.
  const button = await spot(main(page))
  const all = await steps(page)
  await clickFast(page, Array.from({ length: all }, () => button), 90)
  await expect(layer(page)).toHaveCount(0)
  await expect(layer(other)).toHaveCount(0)
  await expect(again(other)).toHaveCount(0)
  expect(await onTwin(page, 'days')).toEqual(
    expect.arrayContaining([expect.objectContaining({ day: '2027-09-10', morning_skipped: false })]),
  )
})

test('in the evening a card invites, and "Not today" can be taken back', async ({ page }) => {
  await openDay(page, { at: '20:59' })
  await expect(evening(page)).toHaveCount(0)
  await openDay(page, { at: '21:00' })
  await evening(page).getByRole('button', { name: 'Not today' }).click()
  await expect(evening(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Close my day' })).toBeVisible()
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).last().click()
  await expect(evening(page)).toBeVisible()
  await evening(page).getByRole('button', { name: 'Close my day' }).click()
  await expect(layer(page)).toBeVisible()
})

test('the card of the evening never comes under a hand that is about to click', async ({ page }) => {
  await openDay(page, { at: '20:59' })
  const spotOf = async () => (await check(page, 'Read 20 pages').boundingBox())!.y
  await page.waitForTimeout(700)
  const before = await spotOf()
  await page.mouse.move(400, 400)
  await page.clock.setFixedTime(new Date('2027-09-10T21:00:00Z'))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(700)
  // The card leans a hair towards the mouse.
  expect(await spotOf()).toBeCloseTo(before, 0)
  await expect(evening(page)).toBeVisible({ timeout: 7000 })
})
