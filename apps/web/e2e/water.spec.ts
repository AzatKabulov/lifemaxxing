import type { Rows } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'
import { field, message, openDay, sheet, undo } from './day.ts'
import { clickFast, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin } from './twin.ts'

test.use({ timezoneId: 'UTC' })

const TODAY = '2027-09-10'
const card = (page: Page) => page.getByRole('region', { name: 'Food and water' })
const button = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true })
const glass = (page: Page) => button(page, 'Pour a glass')
const ring = (page: Page) => page.getByRole('region', { name: 'Rings' }).getByRole('listitem').filter({ hasText: 'Water' })
const score = (page: Page, points: number) => page.getByRole('img', { name: `Day score ${points} of 100` })
const day = (page: Page, name: RegExp) => page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio', { name })

/** Every place that says how much was drunk. */
async function says(page: Page, { glasses, of = '6', liters }: { glasses: string; of?: string; liters: string }) {
  await expect(card(page).getByRole('img', { name: `${glasses} ${glasses === '1' ? 'glass' : 'glasses'}`, exact: true })).toBeVisible()
  await expect(card(page)).toContainText(`of ${of} glasses`)
  await expect(card(page).locator('.chip')).toHaveText(liters)
  await expect(ring(page)).toContainText(`${glasses} of ${of} glasses`)
}

/** What the server has for a day, in ml. */
const drunk = async (page: Page, on = TODAY) => {
  const metric = ((await onTwin(page, 'metrics')) as Rows['metrics'][]).find(({ key }) => key === 'water_ml')
  const logs = (await onTwin(page, 'logs')) as Rows['logs'][]
  return logs.filter((log) => log.day === on && log.metric_id === metric?.id && !log.deleted_at).map(({ value }) => value)
}

/** The goals for water the server has, and since when each one counts. */
const goals = async (page: Page) => {
  const metric = ((await onTwin(page, 'metrics')) as Rows['metrics'][]).find(({ key }) => key === 'water_ml')
  const all = (await onTwin(page, 'metric_targets')) as Rows['metric_targets'][]
  return all.filter(({ metric_id }) => metric_id === metric?.id).map(({ value, from_day }) => ({ value, from: from_day }))
}

/** How high the water stands on the canvas: 0 at the bottom, 1 at the rim. */
const level = (page: Page) =>
  glass(page).locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas
    const column = canvas.getContext('2d')!.getImageData(Math.floor(width / 2), 0, 1, height).data
    const units = height / 178
    for (let y = 0; y < height; y += 1) if (column[y * 4 + 3]! > 225) return (170 - y / units) / 160
    return 0
  })

/** Counts how often the water is drawn. */
const countPictures = (page: Page) =>
  page.addInitScript(() => {
    const seen = { pictures: 0 }
    // oxlint-disable-next-line typescript/unbound-method -- it is called with its owner below
    const clear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (...where) {
      seen.pictures += 1
      clear.apply(this, where)
    }
    Object.assign(window, { seen })
  })
const pictures = (page: Page) => page.evaluate(() => (window as unknown as { seen: { pictures: number } }).seen.pictures)
/** How many more there are after a while. */
const newPictures = async (page: Page, wait = 300) => {
  const before = await pictures(page)
  await page.waitForTimeout(wait)
  return (await pictures(page)) - before
}
const atRest = (page: Page) => expect.poll(() => newPictures(page), { timeout: 8000 }).toBe(0)

test('one tap changes the card, the ring and the score, Undo takes it back, and it is still there later', async ({ page }) => {
  // Nothing is planned and there are no habits, so the score is how full the water ring is: 1 of 6 glasses is 17.
  await openDay(page, { empty: true })
  await button(page, '+ glass').click()
  await says(page, { glasses: '1', liters: '0.25 of 1.5 L' })
  await expect(score(page, 17)).toBeVisible()

  await button(page, '+ glass').click()
  await says(page, { glasses: '2', liters: '0.5 of 1.5 L' })
  await expect(score(page, 33)).toBeVisible()

  await button(page, 'Undo').click()
  await says(page, { glasses: '1', liters: '0.25 of 1.5 L' })
  await expect(score(page, 17)).toBeVisible()
  await expect.poll(() => drunk(page)).toEqual([250])

  await button(page, '+ glass').click()
  await expect.poll(() => drunk(page)).toHaveLength(2)
  await forgetCopy(page)
  await page.reload()
  await says(page, { glasses: '2', liters: '0.5 of 1.5 L' })
  await expect(score(page, 33)).toBeVisible()
})

test('Ctrl+Z takes back a glass and says so, and also brings back what the button "Undo" took', async ({ page }) => {
  await openDay(page)
  await glass(page).click()
  await says(page, { glasses: '5', liters: '1.25 of 1.5 L' })
  await expect(message(page)).toBeEmpty()
  await page.keyboard.press('Control+z')
  await expect(message(page)).toContainText('Undone: Water, 1 glass')
  await says(page, { glasses: '4', liters: '1 of 1.5 L' })

  await button(page, 'Undo').click()
  await says(page, { glasses: '3', liters: '0.75 of 1.5 L' })
  await page.keyboard.press('Control+z')
  await expect(message(page)).toContainText('Undone: Water, 1 glass taken back')
  await says(page, { glasses: '4', liters: '1 of 1.5 L' })
})

test('"Undo" takes back the newest one, also when it was typed, until nothing is left', async ({ page }) => {
  await openDay(page)
  const at = (time: string) => page.clock.setFixedTime(new Date(`${TODAY}T${time}:00Z`))
  await at('13:11')
  await button(page, '+ bottle').click()
  await says(page, { glasses: '6', liters: '1.5 of 1.5 L' })
  await at('13:12')
  await field(page).fill('water 100 ml')
  await page.keyboard.press('Enter')
  await says(page, { glasses: '6.4', liters: '1.6 of 1.5 L' })

  await button(page, 'Undo').click()
  await says(page, { glasses: '6', liters: '1.5 of 1.5 L' })
  await button(page, 'Undo').click()
  await says(page, { glasses: '4', liters: '1 of 1.5 L' })
  for (let i = 0; i < 4; i += 1) await button(page, 'Undo').click()
  await says(page, { glasses: '0', liters: '0 of 1.5 L' })
  await expect(button(page, 'Undo')).toHaveAttribute('aria-disabled', 'true')
  await button(page, 'Undo').click({ force: true })
  await says(page, { glasses: '0', liters: '0 of 1.5 L' })
  await expect.poll(() => drunk(page)).toEqual([])
})

test('ten fast clicks count ten times, on the button and on the glass', async ({ page }) => {
  await openDay(page)
  await still(page)
  await button(page, '+ glass').scrollIntoViewIfNeeded()
  await clickFast(page, Array.from<Awaited<ReturnType<typeof spot>>>({ length: 10 }).fill(await spot(button(page, '+ glass'))), 60)
  await says(page, { glasses: '14', liters: '3.5 of 1.5 L' })
  const spots = [0.2, 0.8, 0.5, 0.3, 0.7, 0.4, 0.6, 0.5, 0.25, 0.75].map((across) => spot(glass(page), across, 0.6))
  await clickFast(page, await Promise.all(spots), 60)
  await says(page, { glasses: '24', liters: '6 of 1.5 L' })
  await expect.poll(() => drunk(page)).toHaveLength(24)
})

test('the number shines once when the goal is reached, and only today', async ({ page }) => {
  await openDay(page)
  const rays = async (act: () => Promise<void>) => {
    await page.evaluate(() => {
      const seen = { rays: 0 }
      Object.assign(window, { rays: seen })
      new MutationObserver((all) => {
        for (const { addedNodes } of all) for (const node of addedNodes) if (node instanceof HTMLElement && node.className === 'effect-ray') seen.rays += 1
      }).observe(document.body, { childList: true, subtree: true })
    })
    await act()
    await page.waitForTimeout(100)
    return page.evaluate(() => (window as unknown as { rays: { rays: number } }).rays.rays)
  }
  expect(await rays(() => button(page, '+ glass').click())).toBe(0)
  expect(await rays(() => button(page, '+ glass').click())).toBeGreaterThan(5)
  await says(page, { glasses: '6', liters: '1.5 of 1.5 L' })
  expect(await rays(() => button(page, '+ glass').click())).toBe(0)

  await day(page, /^Thursday, 9/).click()
  await says(page, { glasses: '5', liters: '1.25 of 1.5 L' })
  expect(await rays(() => button(page, '+ glass').click())).toBe(0)
  await says(page, { glasses: '6', liters: '1.5 of 1.5 L' })
  await expect.poll(() => drunk(page, '2027-09-09')).toHaveLength(2)
})

test('on a day that has not come yet nothing can be logged', async ({ page }) => {
  await openDay(page)
  await day(page, /^Saturday, 11/).click()
  await expect(card(page).getByRole('img', { name: '0 glasses' })).toBeVisible()
  for (const name of ['+ glass', '+ bottle', 'Undo']) await expect(button(page, name)).toHaveAttribute('aria-disabled', 'true')
  await button(page, '+ glass').click({ force: true })
  await expect(message(page)).toContainText('That day has not come yet.')
  await glass(page).click()
  await expect(card(page).getByRole('img', { name: '0 glasses' })).toBeVisible()
  expect(await drunk(page, '2027-09-11')).toEqual([])
})

test('everything works with the keys only, and the glass itself is no extra stop', async ({ page }) => {
  await openDay(page)
  await button(page, 'Goal and sizes').focus()
  await page.keyboard.press('Tab')
  await expect(button(page, '+ glass')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Space')
  await says(page, { glasses: '6', liters: '1.5 of 1.5 L' })
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await says(page, { glasses: '8', liters: '2 of 1.5 L' })
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(button(page, 'Undo')).toBeFocused()

  await button(page, 'Goal and sizes').focus()
  await page.keyboard.press('Enter')
  await expect(sheet(page)).toBeVisible()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  await expect(sheet(page).getByLabel('Goal for a day', { exact: true })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(sheet(page)).toHaveCount(0)
  await expect(message(page)).toContainText('Your goal is 1.75 L now')
  await expect(button(page, 'Goal and sizes')).toBeFocused()
  await expect(card(page)).toContainText('of 7 glasses')
})

test('the sheet changes the goal and the sizes as one step, and the days before keep their goal', async ({ page }) => {
  await openDay(page)
  const amount = (label: string) => sheet(page).getByLabel(label, { exact: true })
  await button(page, 'Goal and sizes').click()
  await expect(amount('Goal for a day')).toHaveValue('1.5 L')
  await amount('Goal for a day').fill('2')
  await amount('One glass').fill('20 cl')
  await sheet(page).getByRole('button', { name: 'One bottle, more' }).click()
  await expect(amount('One bottle')).toHaveValue('550 ml')
  // Nothing counts before the sheet is closed.
  await expect(ring(page)).toContainText('4 of 6 glasses')
  await sheet(page).getByRole('button', { name: 'OK' }).click()
  await expect(message(page)).toContainText('Food and water changed')
  await says(page, { glasses: '5', of: '10', liters: '1 of 2 L' })

  await button(page, '+ glass').click()
  await says(page, { glasses: '6', of: '10', liters: '1.2 of 2 L' })
  await field(page).fill('2 glasses')
  await page.keyboard.press('Enter')
  await says(page, { glasses: '8', of: '10', liters: '1.6 of 2 L' })

  await day(page, /^Thursday, 9/).click()
  await expect(card(page).locator('.chip')).toHaveText('1.25 of 1.5 L')
  await day(page, /^Friday, 10/).click()
  await expect.poll(() => drunk(page)).toHaveLength(6)
  await forgetCopy(page)
  await page.reload()
  await says(page, { glasses: '8', of: '10', liters: '1.6 of 2 L' })
})

test('Undo brings the old goal and the old sizes back', async ({ page }) => {
  await openDay(page)
  await button(page, 'Goal and sizes').click()
  await sheet(page).getByLabel('Goal for a day', { exact: true }).fill('3 l')
  await sheet(page).getByLabel('One glass', { exact: true }).fill('500')
  await page.keyboard.press('Escape')
  await says(page, { glasses: '2', liters: '1 of 3 L' })
  await undo(page)
  await says(page, { glasses: '4', liters: '1 of 1.5 L' })
})

test('what is typed stays when another day opens under the sheet, and counts for the day it was typed for', async ({ page }) => {
  await openDay(page, { path: '/?day=2027-09-09' })
  await day(page, /^Friday, 10/).click()
  await button(page, 'Goal and sizes').click()
  const goal = sheet(page).getByLabel('Goal for a day', { exact: true })
  await goal.fill('2 l')
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Yesterday')
  await expect(goal).toHaveValue('2 l')
  // The whole sheet is still about that day.
  await expect(sheet(page).getByRole('region', { name: 'Water today' }).getByRole('listitem')).toHaveCount(4)
  await sheet(page).getByRole('button', { name: 'OK' }).click()
  await expect(message(page)).toContainText('Your goal is 2 L now')
  await expect(card(page).locator('.chip')).toHaveText('1.25 of 1.5 L')
  await day(page, /^Friday, 10/).click()
  await expect(card(page).locator('.chip')).toHaveText('1 of 2 L')
})

test('what is typed stays when a new day begins under the sheet, and a sheet without it goes along', async ({ page }) => {
  await openDay(page, { at: '23:59' })
  const goal = sheet(page).getByLabel('Goal for a day', { exact: true })
  const goOn = async (to: string) => {
    await page.clock.setFixedTime(new Date(to))
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  }
  await button(page, 'Goal and sizes').click()
  await goal.fill('2')
  await goOn('2027-09-11T09:00:00Z')
  await expect(card(page).locator('.chip')).toHaveText('0 of 1.5 L')
  await expect(goal).toHaveValue('2')
  await expect(sheet(page).getByRole('region', { name: 'Water yesterday' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.poll(() => goals(page)).toContainEqual({ value: 2000, from: TODAY })

  await button(page, 'Goal and sizes').click()
  await goOn('2027-09-12T09:00:00Z')
  await expect(sheet(page).getByRole('region', { name: 'Water today' })).toContainText('Nothing yet.')
  await goal.fill('3')
  await page.keyboard.press('Escape')
  await expect.poll(() => goals(page)).toContainEqual({ value: 3000, from: '2027-09-12' })
})

test('an amount that is not clear is said in the sheet, and never saved', async ({ page }) => {
  await openDay(page)
  await button(page, 'Goal and sizes').click()
  const goal = sheet(page).getByLabel('Goal for a day', { exact: true })
  await goal.fill('a lot')
  await page.keyboard.press('Enter')
  await expect(sheet(page)).toContainText('That is not an amount. Try 1.5 L')
  await expect(goal).toBeFocused()
  await sheet(page).getByRole('button', { name: 'Close' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await says(page, { glasses: '4', liters: '1 of 1.5 L' })
})

test('the sheet shows what was drunk that day, and anything can be taken out', async ({ page }) => {
  await openDay(page)
  await page.clock.setFixedTime(new Date(`${TODAY}T14:20:00Z`))
  await button(page, '+ bottle').click()
  await button(page, 'Goal and sizes').click()
  const drinks = sheet(page).getByRole('region', { name: 'Water today' }).getByRole('listitem')
  await expect(drinks).toHaveCount(5)
  await expect(drinks.last()).toContainText('14:20')
  await expect(drinks.last()).toContainText('1 bottle')
  await expect(drinks.last()).toContainText('500 ml')

  // With the keys: after each one the next is ready, and at the end the list itself.
  await drinks.first().getByRole('button', { name: 'Remove 1 glass' }).focus()
  await page.keyboard.press('Enter')
  await expect(drinks).toHaveCount(4)
  await expect(message(page)).toContainText('Water, 1 glass removed')
  await expect(ring(page)).toContainText('5 of 6 glasses')
  await undo(page)
  await expect(drinks).toHaveCount(5)
  await drinks.last().getByRole('button').focus()
  for (let left = 4; left >= 0; left -= 1) {
    await page.keyboard.press('Enter')
    await expect(drinks.filter({ has: page.getByRole('button') })).toHaveCount(left)
  }
  await expect(sheet(page)).toContainText('Nothing yet.')
  await expect(sheet(page).getByRole('list')).toBeFocused()
  await page.keyboard.press('Escape')
  await says(page, { glasses: '0', liters: '0 of 1.5 L' })
})

test('a double click takes out one drink, not also the one that moves up', async ({ page }) => {
  await openDay(page)
  await button(page, 'Goal and sizes').click()
  const bins = sheet(page).getByRole('button', { name: 'Remove 1 glass' })
  await expect(bins).toHaveCount(4)
  await bins.first().dblclick()
  await expect(message(page)).toContainText('Water, 1 glass removed')
  await expect(bins).toHaveCount(3)
  await bins.first().click()
  await expect(bins).toHaveCount(2)
  await expect.poll(() => drunk(page)).toHaveLength(2)
})

test('water that was written down later has no time in the sheet', async ({ page }) => {
  await openDay(page)
  await day(page, /^Thursday, 9/).click()
  await button(page, '+ glass').click()
  await button(page, 'Goal and sizes').click()
  await expect(sheet(page).getByRole('region', { name: 'Water yesterday' }).locator('time')).toHaveText(['', ''])
})

test('the water rises with a wave, comes to rest, and then nothing works any more', async ({ page }) => {
  await countPictures(page)
  await openDay(page)
  await glass(page).scrollIntoViewIfNeeded()
  await atRest(page)
  const before = await level(page)
  expect(before).toBeGreaterThan(0.65)
  expect(before).toBeLessThan(0.68)

  await glass(page).click()
  expect(await newPictures(page, 200)).toBeGreaterThan(4)
  await atRest(page)
  const after = await level(page)
  expect(after).toBeGreaterThan(before + 0.12)
  expect(after).toBeLessThan(before + 0.17)

  await button(page, 'Undo').click()
  await atRest(page)
  expect(await level(page)).toBeCloseTo(before, 2)
})

test('the mouse makes small waves, and the water stays as high as it was', async ({ page }) => {
  await countPictures(page)
  await openDay(page)
  await glass(page).scrollIntoViewIfNeeded()
  await atRest(page)
  const before = await level(page)
  const [x, y] = await spot(glass(page))
  await page.mouse.move(x - 40, y)
  await page.mouse.move(x + 40, y, { steps: 10 })
  expect(await newPictures(page, 200)).toBeGreaterThan(4)
  await atRest(page)
  expect(await level(page)).toBeCloseTo(before, 3)
  expect(await drunk(page)).toHaveLength(4)
})

test('the water waits while nobody can see it, and goes on after that', async ({ page }) => {
  // So low that the card can be scrolled away.
  await page.setViewportSize({ width: 1920, height: 760 })
  await countPictures(page)
  await openDay(page)
  // It has never been seen, so it doesn't work yet.
  await expect(glass(page)).not.toBeInViewport()
  expect(await newPictures(page)).toBe(0)
  await glass(page).scrollIntoViewIfNeeded()
  await atRest(page)
  const before = await level(page)

  const hide = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { configurable: true, value })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  await glass(page).click()
  await hide(true)
  expect(await newPictures(page)).toBeLessThan(2)
  await hide(false)
  expect(await newPictures(page)).toBeGreaterThan(4)

  await page.locator('.page').evaluate((element) => element.scrollTo(0, 0))
  await expect(glass(page)).not.toBeInViewport()
  await page.waitForTimeout(50)
  expect(await newPictures(page)).toBe(0)
  await glass(page).scrollIntoViewIfNeeded()
  await atRest(page)
  expect(await level(page)).toBeGreaterThan(before + 0.12)
})

test('the water is there again after the browser lost its picture', async ({ page }) => {
  await countPictures(page)
  await openDay(page)
  await glass(page).scrollIntoViewIfNeeded()
  await atRest(page)
  const before = await level(page)
  // A real crash of the graphics process would also hit the other tests in this browser. This leaves the same behind:
  // an empty canvas, and the word that it can be drawn on again.
  await glass(page).locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    canvas.getContext('2d')!.reset()
  })
  expect(await level(page)).toBe(0)
  await glass(page).locator('canvas').dispatchEvent('contextrestored')
  expect(await level(page)).toBeCloseTo(before, 3)
  expect(await newPictures(page)).toBe(0)
})

test('with less motion the new level is simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await countPictures(page)
  await openDay(page)
  await glass(page).scrollIntoViewIfNeeded()
  await expect.poll(() => level(page)).toBeGreaterThan(0.65)
  const before = await pictures(page)
  const low = await level(page)
  const [x, y] = await spot(glass(page))
  await page.mouse.move(x - 40, y)
  await page.mouse.move(x + 40, y, { steps: 10 })
  await glass(page).click()
  // Seen in the very moment of the click.
  expect(await level(page)).toBeGreaterThan(low + 0.12)
  await page.waitForTimeout(300)
  expect(await newPictures(page)).toBe(0)
  expect((await pictures(page)) - before).toBeLessThan(20)
})

test('the water has the color of the page, and stays cool in a warm one', async ({ page }) => {
  // Four times to the page Me and back, and each time the water comes to rest.
  test.setTimeout(45_000)
  await countPictures(page)
  await openDay(page)
  await glass(page).scrollIntoViewIfNeeded()
  await atRest(page)
  const deep = () =>
    glass(page).locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
      const [red, green, blue] = canvas.getContext('2d')!.getImageData(canvas.width / 2, canvas.height * 0.94, 1, 1).data
      return { red: red!, green: green!, blue: blue! }
    })
  /** The colors are on the page Me. */
  const pick = async (name: string) => {
    await page.getByRole('link', { name: 'Me', exact: true }).click()
    await page.getByRole('radio', { name }).click()
    await page.getByRole('link', { name: 'Today', exact: true }).click()
    await expect(page.getByRole('main')).toHaveCount(1)
    await glass(page).scrollIntoViewIfNeeded()
    await atRest(page)
  }
  const phthalo = await deep()
  expect(phthalo.green).toBeGreaterThan(phthalo.blue)
  await pick('Midnight blue')
  const midnight = await deep()
  expect(midnight.blue).toBeGreaterThan(midnight.green + 40)
  for (const name of ['Dark red', 'Burnt orange', 'Gold']) {
    await pick(name)
    const { red, green, blue } = await deep()
    expect(Math.min(green, blue), name).toBeGreaterThan(red)
  }
})

test('the water is sharp on a screen with more dots, and still is when the window changes', async ({ browser }) => {
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1920, height: 950 }, timezoneId: 'UTC' })
  await openDay(page)
  const dots = () =>
    glass(page).locator('canvas').evaluate((canvas: HTMLCanvasElement) => ({
      drawn: [canvas.width, canvas.height],
      real: [canvas.clientWidth * 2, canvas.clientHeight * 2],
    }))
  for (const width of [1920, 1280]) {
    await page.setViewportSize({ width, height: 950 })
    await expect
      .poll(async () => {
        const { drawn, real } = await dots()
        return Math.max(...drawn.map((one, i) => Math.abs(one - real[i]!)))
      })
      .toBeLessThanOrEqual(2)
  }
  await page.close()
})

test('on a phone everything in the card has room', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDay(page)
  for (let i = 0; i < 7; i += 1) await button(page, '+ glass').click()
  await expect(card(page)).toContainText('2.75 of 1.5 L')
  const box = (await card(page).boundingBox())!
  for (const part of await card(page).locator('.button, .digits, p:visible, canvas').all()) {
    const inside = (await part.boundingBox())!
    expect(inside.x).toBeGreaterThanOrEqual(box.x)
    expect(inside.x + inside.width).toBeLessThanOrEqual(box.x + box.width)
  }
})
