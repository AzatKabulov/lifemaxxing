import { expect, type Page } from '@playwright/test'
import { check, dayList, field, message, openDay, sheet, undo, words } from './day.ts'
import { carry, finger, flick, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'

test.use({ timezoneId: 'UTC' })

const FRIDAY = {
  Anytime: ['any Read 20 pages'],
  Afternoon: ['14:00 Gym, flexible, 12:00 to 18:00', '16:30 Call Mum, fixed, 20 min'],
  Evening: ['22:30 Evening close, fixed, 5 min'],
}

/** They have a time, so they are there every day. */
const HABITS = { Morning: ['07:30 Vitamin D, Omega-3, fixed'] }

const line = (page: Page, title: string) => page.locator('.day-list [data-line]:not([inert])').filter({ hasText: title })
const next = (page: Page) => page.locator('.next')
const day = (page: Page, name: RegExp) => page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio', { name })
const scrolled = (page: Page) => page.locator('.page').evaluate((element) => element.scrollTop)

async function openStill(page: Page) {
  await openDay(page)
  await still(page)
}

test('a line can be dragged to another place, and the others make room for it before it is let go', { tag: '@safari' }, async ({ page }) => {
  await openStill(page)
  await carry(page, await spot(line(page, 'Call Mum'), 0.4), await spot(line(page, 'Gym'), 0.4, 0.4))
  await expect.poll(async () => (await dayList(page)).Afternoon).toEqual(['13:40 Call Mum, fixed, 20 min', '14:00 Gym, flexible, 12:00 to 18:00'])
  await expect(page.locator('.in-hand time')).toHaveText('13:40')
  // It is only shown there. Nothing has happened yet.
  await expect(next(page)).toContainText('14:00 Gym')
  await expect(message(page)).toBeEmpty()

  await page.mouse.up()
  await expect(message(page)).toContainText('Call Mum moved to 13:40')
  await expect(next(page)).toContainText('13:40 Call Mum')
  await expect(page.locator('.in-hand')).toHaveCount(0)
  await expect(sheet(page)).toHaveCount(0)

  await undo(page)
  await expect.poll(() => dayList(page)).toEqual(FRIDAY)
})

test('it goes to another part of the day, loses its time there and gets a new one', async ({ page }) => {
  await openStill(page)
  await carry(page, await spot(line(page, 'Call Mum'), 0.4), await spot(line(page, 'Read 20 pages'), 0.4, 0.2))
  await page.mouse.up()
  await expect(message(page)).toContainText('Call Mum moved to Anytime')
  expect(await dayList(page)).toEqual({
    Anytime: ['any Call Mum, 20 min', 'any Read 20 pages'],
    Afternoon: ['14:00 Gym, flexible, 12:00 to 18:00'],
    Evening: ['22:30 Evening close, fixed, 5 min'],
  })
  await still(page)
  await carry(page, await spot(line(page, 'Call Mum'), 0.4), await spot(line(page, 'Evening close'), 0.4, 1.3))
  await page.mouse.up()
  await expect(message(page)).toContainText('Call Mum moved to 22:45')
  expect((await dayList(page)).Evening).toEqual(['22:30 Evening close, fixed, 5 min', '22:45 Call Mum, fixed, 20 min'])
})

test('it goes onto another day, which lights up', { tag: '@safari' }, async ({ page }) => {
  await openStill(page)
  const saturday = day(page, /^Saturday, 11/)
  await carry(page, await spot(line(page, 'Call Mum'), 0.4), await spot(saturday))
  await expect(saturday).toHaveAttribute('data-drop')
  // The copy gets small and goes below the pointer, so the day can be seen.
  const shown = (await saturday.boundingBox())!
  await expect.poll(async () => (await page.locator('.in-hand > div').boundingBox())!.y).toBeGreaterThan(shown.y + shown.height * 0.8)
  // On this day it still has its old place.
  expect(await dayList(page)).toEqual(FRIDAY)

  await page.mouse.up()
  await expect(message(page)).toContainText('Call Mum moved to tomorrow')
  await expect(saturday).not.toHaveAttribute('data-drop')
  await expect(line(page, 'Call Mum')).toHaveCount(0)
  // It is not a click on that day.
  await expect(day(page, /^Friday, 10/)).toBeChecked()
  await saturday.click()
  await expect.poll(() => dayList(page)).toEqual({ ...HABITS, Afternoon: ['16:30 Call Mum, fixed, 20 min'] })
})

/** Where the copy is in every frame from now on, until it has landed. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const seen: { x: number; y: number }[] = []
    const look = () => {
      const copy = document.querySelector('.in-hand')
      if (!copy) return
      const { x, y } = copy.getBoundingClientRect()
      seen.push({ x, y })
      requestAnimationFrame(look)
    }
    look()
    Object.assign(window, { seen })
  })
const watched = (page: Page) => page.evaluate(() => (window as unknown as { seen: { x: number; y: number }[] }).seen)

test('let go, it flies on with the speed of the hand before it turns back to its place', async ({ page }) => {
  await openStill(page)
  const start = (await line(page, 'Gym').boundingBox())!
  const [x, y] = await spot(line(page, 'Gym'), 0.4)
  // Slowly to the side, and back to its place with 2600 pixels per second.
  await flick(page, [[x, y, 0], [x + 130, y, 200], [x + 260, y, 400], [x + 130, y, 450], [x + 65, y, 475], [x, y, 500]])
  const copy = page.locator('.in-hand')
  await page.clock.runFor(50)
  expect((await copy.boundingBox())!.x).toBeLessThan(start.x - 20)
  await watch(page)
  await page.clock.resume()
  await expect(copy).toHaveCount(0)
  expect((await watched(page)).at(-1)!.x - start.x).toBeCloseTo(0, 0)
  await expect(message(page)).toBeEmpty()
})

test('it lands exactly, also when its place is still on the way there', async ({ page }) => {
  await openStill(page)
  const [x, y] = await spot(line(page, 'Gym'), 0.4)
  const [, evening] = await spot(line(page, 'Evening close'), 0.4, 1.5)
  await carry(page, [x, y], [x + 10, y + 10])
  await watch(page)
  // Without Gym the evening moves up. It has only just begun to when Gym is let go.
  await page.mouse.move(x + 60, evening)
  await page.evaluate(() => new Promise((then) => requestAnimationFrame(() => requestAnimationFrame(then))))
  await page.mouse.up()
  await expect(page.locator('.in-hand')).toHaveCount(0)
  await still(page)
  const [place, last] = [(await line(page, 'Gym').boundingBox())!, (await watched(page)).at(-1)!]
  expect(Math.hypot(last.x - place.x, last.y - place.y)).toBeLessThan(2)
})

test('the next line can be picked up while the last one is still flying', async ({ page }) => {
  await openStill(page)
  await carry(page, await spot(line(page, 'Call Mum'), 0.4), await spot(line(page, 'Read 20 pages'), 0.4, 0.2))
  await page.mouse.up()
  await carry(page, await spot(line(page, 'Evening close'), 0.4), await spot(line(page, 'Gym'), 0.4, 0.4))
  // The first one has landed long ago, and the second one is still held.
  await page.waitForTimeout(600)
  await expect(page.locator('.in-hand')).toContainText('Evening close')
  await page.mouse.up()
  await expect(message(page)).toContainText('Evening close moved to')
  expect(await dayList(page)).toEqual({
    Anytime: ['any Call Mum, 20 min', 'any Read 20 pages'],
    Afternoon: ['13:55 Evening close, fixed, 5 min', '14:00 Gym, flexible, 12:00 to 18:00'],
  })
})

test('half a line further is enough, and a trembling hand does not make the lines jump', async ({ page }) => {
  await openStill(page)
  const [x, y] = await spot(line(page, 'Gym'), 0.4)
  const { height } = (await line(page, 'Call Mum').boundingBox())!
  await carry(page, [x, y], [x, y + height * 0.35])
  await expect(page.locator('.in-hand')).toHaveCount(1)
  await page.waitForTimeout(50)
  expect((await dayList(page)).Afternoon![0]).toContain('Gym')
  const isDown = async () => (await dayList(page)).Afternoon![1]!.includes('Gym')
  let down = height * 0.35
  while (!(await isDown())) {
    down += 1
    expect(down, 'far below').toBeLessThan(height * 0.7)
    await page.mouse.move(x, y + down)
    await page.waitForTimeout(34)
  }
  await page.mouse.move(x, y + down - 3)
  await page.waitForTimeout(100)
  expect(await isDown()).toBe(true)
  await page.mouse.up()
})

test('a slow press with a small move picks it up too', async ({ page }) => {
  await openStill(page)
  const [x, y] = await spot(line(page, 'Gym'), 0.4)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(200)
  await page.mouse.move(x + 8, y, { steps: 2 })
  await expect(page.locator('.in-hand')).toHaveCount(1)
  // The window loses the focus: nobody knows any more when it is let go.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(page.locator('.in-hand')).toHaveCount(0)
  await page.mouse.up()
  expect(await dayList(page)).toEqual(FRIDAY)
})

test('Esc takes it back and does nothing else, and letting go is then no click', async ({ page }) => {
  await openStill(page)
  await page.evaluate(() => document.addEventListener('keydown', ({ defaultPrevented }) => Object.assign(window, { isTaken: defaultPrevented })))
  await carry(page, await spot(line(page, 'Call Mum'), 0.4), await spot(line(page, 'Read 20 pages'), 0.4, 0.2))
  await expect.poll(async () => (await dayList(page)).Anytime).toHaveLength(2)
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => (window as unknown as { isTaken: boolean }).isTaken)).toBe(true)
  await expect(page.locator('.in-hand')).toHaveCount(0)
  expect(await dayList(page)).toEqual(FRIDAY)
  await page.mouse.up()
  await expect(message(page)).toBeEmpty()
  await expect(sheet(page)).toHaveCount(0)
  expect(await dayList(page)).toEqual(FRIDAY)
})

for (const [where, find] of Object.entries({
  'far from the list': (page: Page) => spot(page.getByRole('region', { name: 'Rings' })),
  'above the list': (page: Page) => spot(next(page)),
  'on its own place': (page: Page) => spot(line(page, 'Call Mum'), 0.6, 0.6),
  'on the open day': (page: Page) => spot(day(page, /^Friday, 10/)),
})) {
  test(`let go ${where}, it goes back and nothing is said`, async ({ page }) => {
    await openStill(page)
    const place = await find(page)
    await carry(page, await spot(line(page, 'Call Mum'), 0.4), await spot(line(page, 'Read 20 pages'), 0.4, 0.2))
    await expect.poll(async () => (await dayList(page)).Anytime).toHaveLength(2)
    await page.mouse.move(...place, { steps: 5 })
    await expect.poll(() => dayList(page)).toEqual(FRIDAY)
    await expect(page.locator('[data-drop]')).toHaveCount(0)
    await page.mouse.up()
    await expect(page.locator('.in-hand')).toHaveCount(0)
    expect(await dayList(page)).toEqual(FRIDAY)
    await expect(message(page)).toBeEmpty()
    await expect(sheet(page)).toHaveCount(0)
  })
}

test('a quick click that slips a little is still a click', async ({ page }) => {
  await openStill(page)
  // A quick one: pressed for 80 ms. A busy computer would take longer than the 150 ms that make it a drag.
  const slip = async ([x, y]: readonly [number, number], [across, down]: readonly [number, number]) => {
    await flick(page, [[x, y, 0], [x + across, y + down, 80]])
    await page.clock.resume()
  }
  await slip(await spot(check(page, 'Read 20 pages')), [9, 6])
  await expect(check(page, 'Read 20 pages')).toBeChecked()
  await slip(await spot(words(page, 'Gym'), 0.3), [14, 5])
  await expect(sheet(page)).toBeVisible()
  await expect(message(page)).not.toContainText('moved')
})

test('a slow press on the check does not pick the line up', async ({ page }) => {
  await openStill(page)
  const [x, y] = await spot(check(page, 'Gym'))
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(250)
  await page.mouse.move(x + 9, y + 6, { steps: 3 })
  await expect(page.locator('.in-hand')).toHaveCount(0)
  await page.mouse.up()
  await expect(check(page, 'Gym')).toBeChecked()
})

test('a line that is done stays where it is', async ({ page }) => {
  await openStill(page)
  await page.getByRole('button', { name: 'Done (3)' }).click()
  await still(page)
  const done = page.locator('.day-done [data-line]').first()
  await carry(page, await spot(done, 0.4), await spot(line(page, 'Gym'), 0.4, 0.4))
  await expect(page.locator('.in-hand')).toHaveCount(0)
  await page.mouse.up()
  expect(await dayList(page)).toMatchObject(FRIDAY)
  await expect(message(page)).toBeEmpty()
})

test('a line that was just ticked can not be picked up any more', async ({ page }) => {
  await openStill(page)
  const [from, to] = [await spot(line(page, 'Gym'), 0.4), await spot(line(page, 'Call Mum'), 0.4)]
  await check(page, 'Gym').click()
  await carry(page, from, to)
  await expect(page.locator('.in-hand')).toHaveCount(0)
  await page.mouse.up()
  await expect(message(page)).toBeEmpty()
})

test('a line that was just ticked is not in the way of the others', async ({ page }) => {
  await openStill(page)
  const [from, to] = [await spot(line(page, 'Read 20 pages'), 0.4), await spot(line(page, 'Call Mum'), 0.4)]
  await check(page, 'Gym').click()
  await carry(page, from, to)
  await page.mouse.up()
  // When Gym has folded away, this is the place after Call Mum.
  await expect(message(page)).toContainText('Read 20 pages moved to 17:00')
})

test('a line that stands alone can be put right between the lines below it', async ({ page }) => {
  await openDay(page, { at: '08:00', empty: true })
  await field(page).fill('stretch 9am\nmilk\neggs\nbread')
  await page.keyboard.press('Enter')
  await expect(line(page, 'Bread')).toBeVisible()
  await still(page)
  const from = await spot(line(page, 'Stretch'), 0.4)
  // Without it the morning says "Free", and that is lower than a line.
  const lost = (await line(page, 'Stretch').boundingBox())!.height - (await page.getByText('Free').first().boundingBox())!.height
  for (const [title, place] of [['Milk', 0], ['Eggs', 1], ['Bread', 2]] as const) {
    const [, y] = await spot(line(page, title), 0.4)
    await carry(page, from, [from[0], y - lost + 15])
    await expect.poll(async () => (await dayList(page)).Anytime!.findIndex((words) => words.includes('Stretch')), title).toBe(place)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(page.locator('.in-hand')).toHaveCount(0)
    await still(page)
  }
})

test('the card is as high as before when a line only tried another place', async ({ page }) => {
  await openDay(page)
  await field(page).fill('milk\neggs\nbread\nrice\napples')
  await page.keyboard.press('Enter')
  await expect(line(page, 'Apples')).toBeVisible()
  await still(page)
  const height = async () => (await page.getByRole('region', { name: 'Day list' }).boundingBox())!.height
  const before = await height()
  await carry(page, await spot(line(page, 'Gym'), 0.4), await spot(line(page, 'Milk'), 0.4))
  await expect.poll(height).toBeGreaterThan(before + 30)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect.poll(height).toBe(before)
})

test('a line that is removed while it is held is gone when it is let go', async ({ page }) => {
  await openStill(page)
  await carry(page, await spot(line(page, 'Call Mum'), 0.4), await spot(line(page, 'Gym'), 0.4, 0.4))
  await page.keyboard.press('Delete')
  await expect(message(page)).toContainText('Call Mum removed')
  await page.mouse.up()
  await expect(page.locator('.in-hand')).toHaveCount(0)
  await expect(line(page, 'Call Mum')).toHaveCount(0)
  await undo(page)
  await expect.poll(() => dayList(page)).toEqual(FRIDAY)
})

test('with less motion it still follows the mouse, but it does not fly', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('look', JSON.stringify({ color: 'phthalo', sound: false, lessMotion: true })))
  await openStill(page)
  const from = await spot(line(page, 'Call Mum'), 0.4)
  const to = await spot(line(page, 'Read 20 pages'), 0.4, 0.4)
  const before = (await line(page, 'Call Mum').boundingBox())!
  await carry(page, from, to)
  await expect.poll(async () => (await page.locator('.in-hand').boundingBox())!.x).toBeCloseTo(before.x + to[0] - from[0], 0)
  await page.mouse.up()
  expect(await page.locator('.in-hand').count()).toBe(0)
  expect((await dayList(page)).Anytime).toEqual(['any Call Mum, 20 min', 'any Read 20 pages'])
})

test('held at the edge of a narrow window, the page scrolls along as far as the card goes', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 640 })
  await openStill(page)
  const [x, y] = await spot(line(page, 'Read 20 pages'), 0.4)
  await expect(line(page, 'Evening close')).not.toBeInViewport()
  await carry(page, [x, y], [x + 270, 630])
  // It scrolls below the resting hand, so the line goes on into the evening.
  await expect.poll(async () => (await dayList(page)).Evening).toHaveLength(2)
  await page.waitForTimeout(500)
  await expect(line(page, 'Evening close')).toBeInViewport({ ratio: 1 })
  // Up again, until the whole week can be seen.
  await page.mouse.move(x, 90, { steps: 4 })
  await expect(day(page, /^Friday, 10/)).toBeInViewport({ ratio: 1 })
  // Away from the edge it stands still.
  await page.mouse.move(x, 400, { steps: 4 })
  const before = await scrolled(page)
  await page.waitForTimeout(200)
  expect(await scrolled(page)).toBe(before)
  await page.mouse.up()
})

test.describe('with a finger on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('a line is picked up when the finger rests on it first, and the page stays', async ({ page }) => {
    await openStill(page)
    await line(page, 'Evening close').scrollIntoViewIfNeeded()
    const before = await scrolled(page)
    const hand = await finger(page)
    await hand.down(await spot(line(page, 'Call Mum'), 0.4))
    await expect(page.locator('.in-hand')).toHaveCount(1)
    await hand.move(await spot(line(page, 'Gym'), 0.4, 0.4))
    await expect.poll(async () => (await dayList(page)).Afternoon).toEqual(['13:40 Call Mum, fixed, 20 min', '14:00 Gym, flexible, 12:00 to 18:00'])
    // Into another part: what the finger touched first is not on the page any more.
    await hand.move(await spot(line(page, 'Read 20 pages'), 0.4, 0.2))
    await expect.poll(async () => (await dayList(page)).Anytime).toHaveLength(2)
    await page.waitForTimeout(200)
    await hand.move(await spot(line(page, 'Read 20 pages'), 0.4, 0.4))
    await hand.up()
    await expect(message(page)).toContainText('Call Mum moved to Anytime')
    expect(await scrolled(page)).toBe(before)
    await expect(sheet(page)).toHaveCount(0)
  })

  test('a second finger changes nothing, and a hand that is taken away by the phone brings the line back', async ({ page }) => {
    await openStill(page)
    await line(page, 'Evening close').scrollIntoViewIfNeeded()
    const hand = await finger(page)
    await hand.down(await spot(line(page, 'Call Mum'), 0.4))
    await expect(page.locator('.in-hand')).toHaveCount(1)
    await hand.move(await spot(line(page, 'Gym'), 0.4, 0.4))
    await hand.second(await spot(line(page, 'Evening close'), 0.4))
    await expect(page.locator('.in-hand')).toContainText('Call Mum')
    expect((await dayList(page)).Afternoon![0]).toContain('Call Mum')
    await hand.away()
    await expect(page.locator('.in-hand')).toHaveCount(0)
    expect(await dayList(page)).toEqual(FRIDAY)
    await expect(message(page)).toBeEmpty()
  })

  test('a mouse that picks up another line while a finger holds one: only the new one is held', async ({ page }) => {
    await openStill(page)
    const saturday = day(page, /^Saturday, 11/)
    const hand = await finger(page)
    await hand.down(await spot(line(page, 'Read 20 pages'), 0.4))
    await expect(page.locator('.in-hand')).toHaveCount(1)
    await hand.move(await spot(saturday))
    await expect(saturday).toHaveAttribute('data-drop')
    await page.mouse.move(...(await spot(line(page, 'Read 20 pages'), 0.4)))
    await page.mouse.down()
    await expect(page.locator('.in-hand')).toHaveCount(0)
    await expect(saturday).not.toHaveAttribute('data-drop')
    await hand.up()
    await page.mouse.up()
    expect(await dayList(page)).toEqual(FRIDAY)
  })

  test('a finger that moves at once scrolls the page', async ({ page }) => {
    await openStill(page)
    const hand = await finger(page)
    const [x, y] = await spot(line(page, 'Read 20 pages'), 0.4)
    await hand.down([x, y])
    await hand.move([x, y - 200])
    await page.waitForTimeout(400)
    await expect(page.locator('.in-hand')).toHaveCount(0)
    await hand.up()
    expect(await scrolled(page)).toBeGreaterThan(100)
    await expect(message(page)).toBeEmpty()
    await expect(sheet(page)).toHaveCount(0)
  })
})
