import { expect, type Locator, type Page } from '@playwright/test'
import { dayList, message, sheet, undo } from './day.ts'
import { carry, clickFast, finger, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { onTwin } from './twin.ts'
import { block, column, hours, openWeek } from './week.ts'

test.use({ timezoneId: 'UTC' })

const box = async (it: Locator) => (await it.boundingBox())!
const inHand = (page: Page) => page.locator('.week-hand')
const slot = (page: Page) => page.locator('.week-slot')

/** The place where something would have to be held to begin at this time of this day. */
async function placeAt(page: Page, day: string, hour: number, grip = 10): Promise<[number, number]> {
  const [{ x, width }, { y, height }] = [await box(column(page, day)), await box(page.locator('.week-grid'))]
  return [x + width * 0.4, y + ((hour - 4) / 24) * height + grip]
}
/** Its upper left part, ten pixels below its upper edge. */
async function grab(page: Page, title: string, day?: string): Promise<[number, number]> {
  const { x, y, width } = await box(block(page, title, day))
  return [x + width * 0.4, y + 9]
}

async function openStill(page: Page, more?: Parameters<typeof openWeek>[1]) {
  await openWeek(page, more)
  await still(page)
}

test('a block goes to another day and time, with a ghost on the way, and back with Undo', { tag: '@safari' }, async ({ page }) => {
  await openStill(page)
  await carry(page, await grab(page, 'Gym'), await placeAt(page, 'Saturday, 11 September', 13.5))
  await expect(inHand(page)).toContainText('13:30 to 14:30')
  await expect(column(page, 'Saturday, 11 September').locator('.week-slot')).toHaveCount(1)
  // The original is still there as a ghost, and nothing has happened yet.
  await expect(block(page, 'Gym', '2027-09-10')).toHaveCSS('opacity', '0.35')
  await expect(message(page)).toBeEmpty()

  await page.mouse.up()
  await expect(message(page)).toContainText('Gym: Fri 14:00 to Sat 13:30')
  await expect(block(page, 'Gym', '2027-09-11')).toHaveAccessibleName(/^Gym, 13:30 to 14:30/)
  await expect(block(page, 'Gym', '2027-09-10')).toHaveCount(0)
  await expect(inHand(page)).toHaveCount(0)
  await expect(block(page, 'Gym')).toHaveCSS('opacity', '1')
  await expect(sheet(page)).toHaveCount(0)

  await undo(page)
  await expect(block(page, 'Gym', '2027-09-10')).toHaveAccessibleName(/^Gym, 14:00 to 15:00, flexible/)
})

test('what was moved here stands in its new place on Today', { tag: '@safari' }, async ({ page }) => {
  await openStill(page)
  await carry(page, await grab(page, 'Market'), await placeAt(page, 'Friday, 10 September', 15.25))
  await page.mouse.up()
  await expect(message(page)).toContainText('Market: Sat 10:00 to Fri 15:15')
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('main')).toHaveCount(1)
  await expect(page.getByRole('region', { name: 'Day list' })).toBeVisible()
  await expect.poll(async () => (await dayList(page)).Afternoon).toEqual([
    '14:00 Gym, flexible, 12:00 to 18:00',
    '15:15 Market, fixed, 90 min',
    '16:30 Call Mum, fixed, 20 min',
    '17:00 Tidy up, fixed, 45 min',
  ])
  await expect.poll(async () => (await onTwin(page, 'items')).find((row) => 'title' in row && row.title === 'Market')).toMatchObject({ day: '2027-09-10', start_min: 915 })
})

test('straight to the side it keeps its time, and the message says only the days', async ({ page }) => {
  await openStill(page)
  const [x, y] = await grab(page, 'Tidy up')
  await carry(page, [x, y], [(await placeAt(page, 'Sunday, 12 September', 17))[0], y + 3])
  await page.mouse.up()
  await expect(message(page)).toContainText('Tidy up: Fri to Sun')
  await expect(block(page, 'Tidy up', '2027-09-12')).toHaveAccessibleName(/^Tidy up, 17:00 to 17:45/)
})

test('the others make room before it is let go', async ({ page }) => {
  await openStill(page)
  const wide = (await box(block(page, 'Market'))).width
  await carry(page, await grab(page, 'Gym'), await placeAt(page, 'Saturday, 11 September', 10.5))
  await still(page)
  expect((await box(block(page, 'Market'))).width).toBeLessThan(wide * 0.55)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(inHand(page)).toHaveCount(0)
  await still(page)
  expect((await box(block(page, 'Market'))).width).toBeCloseTo(wide, 0)
})

test('Esc, and letting go outside of the week, change nothing', { tag: '@safari' }, async ({ page }) => {
  await openStill(page)
  await carry(page, await grab(page, 'Gym'), await placeAt(page, 'Sunday, 12 September', 9))
  await expect(slot(page)).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(slot(page)).toHaveCount(0)
  await page.mouse.up()
  await expect(inHand(page)).toHaveCount(0)
  await expect(sheet(page)).toHaveCount(0)

  await still(page)
  await carry(page, await grab(page, 'Gym'), await spot(page.getByRole('link', { name: 'Notes' })))
  await expect(inHand(page)).toHaveCount(1)
  await expect(slot(page)).toHaveCount(0)
  await page.mouse.up()
  await expect(inHand(page)).toHaveCount(0)
  await expect(message(page)).toBeEmpty()
  await expect(block(page, 'Gym')).toHaveAccessibleName(/^Gym, 14:00 to 15:00/)
  await expect(block(page, 'Gym')).toHaveCSS('opacity', '1')
})

test('above the hours it loses its time, and from there it gets one', async ({ page }) => {
  await openStill(page)
  const chip = await spot(block(page, 'Read 20 pages'))
  await carry(page, await grab(page, 'Gym'), [chip[0], chip[1] + 2])
  await expect(inHand(page)).toContainText('anytime')
  await page.mouse.up()
  await expect(message(page)).toContainText('Gym: 14:00 to anytime')
  await expect(page.getByRole('group', { name: 'Friday, 10 September, anytime' }).getByRole('button')).toHaveCount(2)

  await still(page)
  await carry(page, await spot(block(page, 'Read 20 pages')), await placeAt(page, 'Thursday, 9 September', 13.5, 14))
  await page.mouse.up()
  await expect(message(page)).toContainText('Read 20 pages: Fri, anytime to Thu 13:30')
  await expect(block(page, 'Read 20 pages', '2027-09-09')).toHaveAccessibleName(/^Read 20 pages, 13:30 to 14:00/)
})

test('habits and what is done stay where they are', async ({ page }) => {
  await openStill(page)
  for (const [title, day] of [
    ['Vitamin D, Omega-3', '2027-09-10'],
    ['Swim', '2027-09-08'],
  ] as const) {
    await carry(page, await spot(block(page, title, day)), await placeAt(page, 'Sunday, 12 September', 15))
    await expect(inHand(page)).toHaveCount(0)
    await page.mouse.up()
  }
  await expect(message(page)).toBeEmpty()
  await expect(sheet(page)).toHaveCount(0)
})

test('at the lower edge the hours scroll along, so a block gets to the night', async ({ page }) => {
  await openStill(page)
  const { x, y, width, height } = await box(hours(page))
  await carry(page, await grab(page, 'Gym'), [x + width * 0.95, y + height - 8])
  await expect.poll(() => hours(page).evaluate((it) => it.scrollTop + it.clientHeight >= it.scrollHeight - 1), { timeout: 10_000 }).toBe(true)
  await page.mouse.up()
  await expect(message(page)).toContainText('Gym: Fri 14:00 to Sun 03:00')
})

test('the lower edge can be pulled, in steps of a quarter of an hour', { tag: '@safari' }, async ({ page }) => {
  await openStill(page)
  const edge = await spot(block(page, 'Gym'), 0.5, 0.97)
  const hour = (await box(page.locator('.week-grid'))).height / 24
  await carry(page, edge, [edge[0] + 90, edge[1] + hour + 5])
  await expect(block(page, 'Gym')).toHaveAccessibleName(/^Gym, 14:00 to 16:00/)
  await expect(message(page)).toBeEmpty()
  await page.mouse.up()
  await expect(message(page)).toContainText('Gym: 60 min to 2 h')
  await expect(sheet(page)).toHaveCount(0)
  await undo(page)
  await expect(block(page, 'Gym')).toHaveAccessibleName(/^Gym, 14:00 to 15:00/)

  await still(page)
  await carry(page, edge, [edge[0], edge[1] - hour / 2])
  await expect(block(page, 'Gym')).toHaveAccessibleName(/^Gym, 14:00 to 14:30/)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(block(page, 'Gym')).toHaveAccessibleName(/^Gym, 14:00 to 15:00/)
  await expect(sheet(page)).toHaveCount(0)
})

test('a click on the lower edge opens the block like everywhere else', async ({ page }) => {
  await openStill(page)
  await page.mouse.click(...(await spot(block(page, 'Gym'), 0.5, 0.97)))
  await expect(sheet(page)).toHaveAccessibleName('Gym')
})

test('three blocks thrown quickly one after the other all land', async ({ page }) => {
  await openStill(page)
  await clickFast(
    page,
    [
      { from: await grab(page, 'Gym'), to: await placeAt(page, 'Sunday, 12 September', 16) },
      { from: await grab(page, 'Market'), to: await placeAt(page, 'Friday, 10 September', 11) },
      { from: await grab(page, 'Brunch'), to: await placeAt(page, 'Saturday, 11 September', 8.5) },
    ],
    400,
  )
  await expect(block(page, 'Gym', '2027-09-12')).toHaveAccessibleName(/^Gym, 16:00/)
  await expect(block(page, 'Market', '2027-09-10')).toHaveAccessibleName(/^Market, 11:00/)
  await expect(block(page, 'Brunch', '2027-09-11')).toHaveAccessibleName(/^Brunch, 08:30/)
})

test.describe('with a finger', () => {
  test.use({ hasTouch: true })

  test('it scrolls the hours, and after resting it picks a block up', async ({ page }) => {
    await openStill(page)
    const hand = await finger(page)
    const [x, y] = await grab(page, 'Bike ride')
    const before = await hours(page).evaluate((it) => it.scrollTop)
    const rests = hours(page).evaluate((it) => new Promise<void>((done) => it.addEventListener('scrollend', () => done(), { once: true })))
    await hand.down([x, y])
    await hand.move([x, y - 150])
    await hand.up()
    await expect.poll(() => hours(page).evaluate((it) => it.scrollTop)).toBeGreaterThan(before + 60)
    await expect(inHand(page)).toHaveCount(0)

    // A finger that comes down while the hours still glide only stops them, and Chrome takes it away at its first move.
    await rests
    await still(page)
    const from = await grab(page, 'Bike ride')
    await hand.down(from)
    await expect(inHand(page)).toHaveCount(1)
    await hand.move([(await placeAt(page, 'Friday, 10 September', 15))[0], from[1] + 2])
    await hand.up()
    await expect(message(page)).toContainText('Bike ride: Sat to Fri')
  })
})
