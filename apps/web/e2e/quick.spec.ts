import { expect, type Page } from '@playwright/test'
import { check, dayList, message, openDay, sheet, field as typing, undo, words } from './day.ts'
import { carry, clickFast, finger, flick, freeze, likeSafari, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'

test.use({ timezoneId: 'UTC' })

const quick = (page: Page) => page.getByRole('region', { name: 'Quick tasks' })
const done = (page: Page) => quick(page).getByRole('button', { name: /^Done/ })
const later = (page: Page) => quick(page).getByRole('button', { name: /^Later/ })
const plus = (page: Page) => quick(page).getByRole('button', { name: 'New quick task' })
const field = (page: Page) => quick(page).getByRole('textbox', { name: 'New quick task' })
/** The cards, the top one first. What flies away doesn't belong to them any more. */
const cards = (page: Page) => quick(page).locator('.quick-card:not([data-gone])')
const top = (page: Page) => cards(page).first()
const rings = (page: Page) => page.getByRole('region', { name: 'Rings' })
/** What is picked in the sheet, and the days to pick there. */
const pill = (page: Page, name: string) => sheet(page).getByRole('radio', { name, exact: true })
const pickedDay = (page: Page) => sheet(page).getByRole('radiogroup', { name: 'Day' }).locator('[role="radio"][aria-checked="true"]')

const ALL = ['Buy milk', 'Water the plants', 'Call the dentist']
const REST = ['Water the plants', 'Call the dentist']

async function openStill(page: Page) {
  await openDay(page)
  await still(page)
}

/** Pulls the top card to the side and holds it there. */
async function pull(page: Page, by: number) {
  const [x, y] = await spot(top(page))
  await carry(page, [x, y], [x + by, y + 4])
}

/** Where the top card should be soon, or where it should come to rest. */
const isAt = (page: Page, x: number) => expect.poll(async () => Math.abs((await spot(top(page)))[0] - x)).toBeLessThan(4)

/** Pulls the top card to the right, but not far enough. The clock stands still while the card is on its way back. */
async function letGoTooSoon(page: Page) {
  await freeze(page)
  await pull(page, 100)
  await page.clock.runFor(200)
  await page.mouse.up()
  await page.clock.runFor(50)
}

/** Where the middle of a card is in every frame from now on, also while it flies. */
const watch = (page: Page, title: string) =>
  page.evaluate((words) => {
    const seen: number[] = []
    const look = () => {
      const card = [...document.querySelectorAll('.quick-card')].find(({ textContent }) => textContent === words)
      if (card) {
        const { left, width } = card.getBoundingClientRect()
        seen.push(left + width / 2)
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
    Object.assign(window, { seen })
  }, title)
const watched = (page: Page) => page.evaluate(() => (window as unknown as { seen: number[] }).seen)

test('done goes into the day, later comes back tomorrow, and Undo brings both back', { tag: '@safari' }, async ({ page }) => {
  await openStill(page)
  await expect(cards(page)).toHaveText(ALL)
  await expect(rings(page)).toContainText('3 of 7 done')

  await done(page).click()
  await expect(page.locator('.effect-pop')).toHaveText('+1')
  await expect(message(page)).toContainText('Buy milk done')
  await expect(cards(page)).toHaveText(REST)
  await expect(rings(page)).toContainText('4 of 8 done')
  await expect(page.getByRole('button', { name: 'Done (4)' })).toBeVisible()

  await later(page).click()
  await expect(message(page)).toContainText('Water the plants comes back tomorrow')
  await expect(cards(page)).toHaveText(['Call the dentist'])
  await undo(page)
  await expect(cards(page)).toHaveText(REST)
  await later(page).click()
  await expect(cards(page)).toHaveText(['Call the dentist'])

  await page.clock.setFixedTime(new Date('2027-09-11T09:00:00Z'))
  await page.reload()
  await expect(cards(page)).toHaveText(REST)
})

test('a finished one goes straight into Done, and nothing on the page moves', async ({ page }) => {
  await openStill(page)
  const [, y] = await spot(done(page))
  const places = page.evaluate(
    () =>
      new Promise<number[]>((then) => {
        const seen = new Set<number>()
        const until = performance.now() + 900
        const look = () => {
          const { top, height } = document.querySelector('.quick-row > :last-child')!.getBoundingClientRect()
          seen.add(Math.round(top + height / 2))
          if (performance.now() < until) requestAnimationFrame(look)
          else then([...seen])
        }
        look()
      }),
  )
  for (let i = 0; i < 3; i += 1) await page.mouse.click(...(await spot(done(page))))
  await expect(page.getByRole('button', { name: 'Done (6)' })).toBeVisible()
  expect((await dayList(page)).Anytime).toEqual(['any Read 20 pages'])
  expect(await places).toEqual([Math.round(y)])
})

test('a card follows the hand, and the button on that side lights up when letting go counts', async ({ page }) => {
  await openStill(page)
  const [x] = await spot(top(page))
  const height = async () => (await top(page).boundingBox())!.height
  const flat = await height()
  await pull(page, 80)
  await isAt(page, x + 80)
  await expect(quick(page).locator('[data-lit]')).toHaveCount(0)
  await page.mouse.move(x + 160, (await spot(top(page)))[1], { steps: 4 })
  await isAt(page, x + 160)
  // It tilts, so it needs more room.
  expect(await height()).toBeGreaterThan(flat + 20)
  await expect(done(page)).toHaveAttribute('data-lit')
  // The card itself lights up too, because it can lie over the button.
  await expect(quick(page).locator('.quick-deck')).toHaveAttribute('data-lit', 'done')
  await page.waitForTimeout(120)
  await page.mouse.up()
  await expect(message(page)).toContainText('Buy milk done')
  await expect(cards(page)).toHaveText(REST)
  await expect(quick(page).locator('[data-lit]')).toHaveCount(0)

  await pull(page, -160)
  await expect(later(page)).toHaveAttribute('data-lit')
  await page.waitForTimeout(120)
  await page.mouse.up()
  await expect(message(page)).toContainText('Water the plants comes back tomorrow')
  await expect(cards(page)).toHaveText(['Call the dentist'])
})

test('pulled only a little, it goes back and nothing is said', async ({ page }) => {
  await openStill(page)
  const [x] = await spot(top(page))
  await pull(page, 80)
  await page.waitForTimeout(120)
  await page.mouse.up()
  await isAt(page, x)
  await expect(cards(page)).toHaveText(ALL)
  await expect(message(page)).toBeEmpty()
})

test('thrown back at the last moment, it stays, and it comes back with that speed', async ({ page }) => {
  await openStill(page)
  const [x, y] = await spot(top(page))
  // Held far out, then 200 px back in 50 ms.
  await flick(page, [[x, y, 0], [x + 360, y, 60], [x + 360, y, 200], [x + 160, y, 230], [x + 160, y, 250]])
  await page.clock.runFor(116)
  // It swings past its place. Without the speed of the hand it would only just be back there.
  expect((await spot(top(page)))[0] - x).toBeLessThan(-45)
  await page.clock.resume()
  await isAt(page, x)
  await expect(cards(page)).toHaveText(ALL)
  await expect(message(page)).toBeEmpty()
})

test('on its way back it can be caught again, and goes on from right there', async ({ page }) => {
  await openStill(page)
  const [x, y] = await spot(top(page))
  await letGoTooSoon(page)
  await page.mouse.down()
  await page.clock.runFor(20)
  const [caught] = await spot(top(page))
  expect(caught - x).toBeGreaterThan(30)
  expect(caught - x).toBeLessThan(90)
  await page.clock.runFor(300)
  await isAt(page, caught)
  await page.mouse.move(x + 130, y)
  await page.clock.runFor(20)
  await isAt(page, caught + 30)
  await page.mouse.move(x + 240, y, { steps: 6 })
  await expect(done(page)).toHaveAttribute('data-lit')
  await page.clock.runFor(200)
  await page.mouse.up()
  await expect(message(page)).toContainText('Buy milk done')
})

test('a click on its way back opens it, and it still comes to rest in its place', async ({ page }) => {
  await openStill(page)
  const [x] = await spot(top(page))
  await letGoTooSoon(page)
  await page.mouse.down()
  await page.mouse.up()
  await expect(sheet(page)).toBeVisible()
  await page.clock.resume()
  await isAt(page, x)
  await expect(cards(page)).toHaveText(ALL)
})

test('sent away with a key while it is held, a card leaves the hand and flies off', async ({ page }) => {
  await openStill(page)
  const [x, y] = await spot(top(page))
  await pull(page, 60)
  await watch(page, 'Buy milk')
  await freeze(page)
  await page.keyboard.press('ArrowRight')
  // While it flies, the hand goes far to the other side without it, and letting go there does nothing.
  await page.mouse.move(x - 200, y, { steps: 4 })
  await page.mouse.up()
  await page.clock.resume()
  await expect(quick(page).locator('[data-gone]')).toHaveCount(0)
  await expect(message(page)).toContainText('Buy milk done')
  await expect(message(page)).not.toContainText('tomorrow')
  expect(Math.min(...(await watched(page)))).toBeGreaterThan(x + 40)
  await expect(cards(page)).toHaveText(REST)
})

test('when its page is left while a card is held, letting go does nothing any more', async ({ page }) => {
  await openStill(page)
  await pull(page, 160)
  // The hand moves on in the very moment in which the card is taken off the page.
  await quick(page).evaluate((card) => {
    const move = () => !card.isConnected && window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 900 }))
    new MutationObserver(move).observe(document.body, { childList: true, subtree: true })
  })
  await page.getByRole('link', { name: 'Me', exact: true }).press('Enter')
  await expect(quick(page)).toHaveCount(0)
  await page.mouse.up()
  await page.waitForTimeout(100)
  await expect(message(page)).toBeEmpty()
  await page.goBack()
  await expect(cards(page)).toHaveText(ALL)
})

test('the right button of the mouse pulls nothing', async ({ page }) => {
  await openStill(page)
  const [x, y] = await spot(top(page))
  await page.mouse.move(x, y)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(x + 160, y, { steps: 6 })
  await page.waitForTimeout(100)
  expect((await spot(top(page)))[0]).toBeCloseTo(x, 0)
  await page.mouse.up({ button: 'right' })
  await expect(cards(page)).toHaveText(ALL)
})

test('a quick flick is enough, and the card flies on with that speed', async ({ page }) => {
  await openStill(page)
  const [x, y] = await spot(top(page))
  // 150 px in 25 ms.
  await flick(page, [[x, y, 0], [x + 75, y, 10], [x + 150, y, 20], [x + 150, y, 25]])
  const flying = quick(page).locator('[data-gone]')
  const path: number[] = []
  for (let i = 0; i < 6; i += 1) {
    await page.clock.runFor(16)
    path.push((await spot(flying))[0] - x)
  }
  // It never turns back, and without the speed of the hand it would be at 380 by now.
  expect(path).toEqual(path.toSorted((a, b) => a - b))
  expect(path[0]).toBeGreaterThanOrEqual(150)
  expect(path.at(-1)).toBeGreaterThan(440)
  await page.clock.resume()
  await expect(message(page)).toContainText('Buy milk done')
  await expect(flying).toHaveCount(0)
})

test('while a card flies away, the hand already takes the next one', async ({ page }) => {
  await openStill(page)
  const [x, y] = await spot(top(page))
  await freeze(page)
  await page.mouse.click(...(await spot(done(page))))
  // The first one has just begun to fly, so it still lies over the others.
  await expect(quick(page).locator('[data-gone]')).toHaveText('Buy milk')
  await flick(page, [[x, y, 0], [x - 75, y, 10], [x - 150, y, 20], [x - 150, y, 25]])
  await page.clock.resume()
  await expect(message(page)).toContainText('Water the plants comes back tomorrow')
  await expect(cards(page)).toHaveText(['Call the dentist'])
})

test('a swipe counts also when a busy browser draws nothing in the meantime', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window)
    const late: FrameRequestCallback[] = []
    let isBusy = false
    window.requestAnimationFrame = (run) => (isBusy ? late.push(run) : real(run))
    Object.assign(window, {
      setBusy(next: boolean) {
        isBusy = next
        for (const run of next ? [] : late.splice(0)) real(run)
      },
    })
  })
  const setBusy = (next: boolean) => page.evaluate((busy) => (window as unknown as { setBusy: (busy: boolean) => void }).setBusy(busy), next)
  await openStill(page)
  const [x, y] = await spot(top(page))
  await setBusy(true)
  await clickFast(page, [{ from: [x, y], to: [x + 180, y] }], 40)
  await setBusy(false)
  await expect(message(page)).toContainText('Buy milk done')
  await expect(cards(page)).toHaveText(REST)
})

for (const [way, button, side] of [
  ['done', done, 1],
  ['later', later, -1],
] as const) {
  test(`what was ${way} comes back from the side where it went`, async ({ page }) => {
    await openStill(page)
    const [x] = await spot(top(page))
    await button(page).click()
    await expect(quick(page).locator('.quick-card')).toHaveCount(2)
    await watch(page, 'Buy milk')
    await undo(page)
    await expect(cards(page)).toHaveText(ALL)
    await isAt(page, x)
    expect(((await watched(page))[0]! - x) * side).toBeGreaterThan(150)
  })
}

test('what came back and is then removed fades away where it lies', async ({ page }) => {
  await openStill(page)
  const [x] = await spot(top(page))
  const ways = [
    () => top(page).press('Delete'),
    async () => {
      await top(page).click()
      await sheet(page).getByRole('button', { name: 'Remove' }).click()
    },
  ]
  for (const remove of ways) {
    await later(page).click()
    await undo(page)
    await expect(cards(page)).toHaveText(ALL)
    await isAt(page, x)
    await watch(page, 'Buy milk')
    await remove()
    await expect(quick(page).locator('.quick-card')).toHaveCount(2)
    for (const middle of await watched(page)) expect(Math.abs(middle - x)).toBeLessThan(5)
    await undo(page)
    await expect(cards(page)).toHaveText(ALL)
  }
})

test('the arrow keys do it too, and the keys go on with the next card', async ({ page }) => {
  await openStill(page)
  await expect(quick(page)).toContainText('right is done, left is later')
  await top(page).focus()
  await page.keyboard.press('ArrowRight')
  await expect(message(page)).toContainText('Buy milk done')
  await expect(top(page)).toHaveText('Water the plants')
  await expect(top(page)).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(message(page)).toContainText('Water the plants comes back tomorrow')
  await expect(top(page)).toBeFocused()

  await page.keyboard.press('ArrowRight')
  await expect(message(page)).toContainText('Call the dentist done')
  await expect(quick(page)).toContainText('All clear')
  await expect(quick(page)).not.toContainText('right is done')
  await expect(plus(page)).toBeFocused()
  await expect(done(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(later(page)).toHaveAttribute('aria-disabled', 'true')
  await done(page).click({ force: true })
  await expect(message(page)).toContainText('Call the dentist done')
})

test('only the card on top can be reached with Tab', async ({ page }) => {
  await openStill(page)
  await expect(page.locator(':focus')).toHaveCount(0)
  await later(page).focus()
  await page.keyboard.press('Tab')
  await expect(top(page)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(done(page)).toBeFocused()
})

test('the next card gets the keys without any scrolling, also when the pile is half below the window', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 850 })
  await openStill(page)
  await pull(page, 160)
  await page.waitForTimeout(120)
  await page.mouse.up()
  await expect(top(page)).toHaveText('Water the plants')
  await expect(top(page)).toBeFocused()
  expect(await page.locator('.page').evaluate((element) => element.scrollTop)).toBe(0)
})

test('together with Ctrl, Shift or the Windows key, the arrow keys are not meant for the cards', async ({ page }) => {
  await openStill(page)
  await top(page).focus()
  for (const key of ['Control', 'Shift', 'Meta']) await page.keyboard.press(`${key}+ArrowRight`)
  await page.waitForTimeout(100)
  await expect(cards(page)).toHaveText(ALL)
})

test('holding a key does one thing, not all of them', async ({ page }) => {
  await openStill(page)
  await done(page).focus()
  await page.keyboard.down('ArrowRight')
  for (let i = 0; i < 5; i += 1) await page.keyboard.down('ArrowRight')
  await page.keyboard.up('ArrowRight')
  await expect(message(page)).toContainText('Buy milk done')
  await expect(cards(page)).toHaveText(REST)
  await expect(done(page)).toBeFocused()
})

test('"+" adds one after the other, and Esc closes it', async ({ page }) => {
  await openStill(page)
  await plus(page).click()
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(message(page)).toBeEmpty()
  await page.keyboard.type('Buy stamps')
  // The arrow keys belong to the words now.
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('Buy stamps added')
  await expect(field(page)).toHaveValue('')
  await expect(field(page)).toBeFocused()
  await page.keyboard.type('Sort the photos')
  await plus(page).click()
  await expect(message(page)).toContainText('Sort the photos added')
  await expect(quick(page)).toContainText('5')
  // The pile never gets higher.
  await expect(cards(page)).toHaveText(ALL)
  await undo(page)
  await expect(quick(page)).toContainText('4')
  // It was empty when the mouse went away.
  await expect(field(page)).toHaveCount(0)

  await plus(page).click()
  await page.keyboard.type('Never mind')
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveCount(0)
  await expect(plus(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('')
  await plus(page).click()
  await expect(field(page)).toHaveCount(0)

  for (let i = 0; i < 3; i += 1) await done(page).click()
  await expect(cards(page)).toHaveText(['Buy stamps'])
})

test('"+" closes its empty field in Safari too', { tag: '@safari' }, async ({ page }) => {
  await likeSafari(page)
  await openStill(page)
  await plus(page).click()
  await expect(field(page)).toBeFocused()
  await plus(page).click()
  await expect(field(page)).toHaveCount(0)
})

test('what stands in the field for a new one stays there while you click on something else', async ({ page }) => {
  await openStill(page)
  await plus(page).click()
  await page.keyboard.type('Buy stam')
  const saturday = page.getByRole('radio', { name: /^Saturday, 11/ })
  await saturday.click()
  await expect(saturday).toBeFocused()
  await expect(field(page)).toHaveValue('Buy stam')
  await field(page).click()
  await page.keyboard.type('ps')
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('Buy stamps added')
})

test.describe('the sheet of a quick task', () => {
  test('opens with a click and changes everything about it', async ({ page }) => {
    await openStill(page)
    await top(page).click()
    await expect(sheet(page).getByRole('heading')).toHaveText('Buy milk')
    await sheet(page).getByLabel('What').fill('Buy oat milk')
    await sheet(page).getByRole('button', { name: 'Longer' }).click()
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toHaveCount(0)
    await expect(message(page)).toContainText('Buy oat milk changed')
    await expect(cards(page)).toHaveText(['Buy oat milk', ...REST])
    await expect(top(page)).toBeFocused()
    await undo(page)
    await expect(cards(page)).toHaveText(ALL)
  })

  test('gives it a day, and then it is a line of that day', async ({ page }) => {
    await openStill(page)
    await top(page).click()
    await expect(pill(page, 'No day')).toBeChecked()
    await expect(pickedDay(page)).toHaveCount(0)
    await expect(sheet(page).locator('.day-glow')).toHaveCount(0)
    await sheet(page).getByRole('radio', { name: /^Saturday, 11/ }).click()
    await expect(pill(page, 'Anytime')).toBeChecked()
    await sheet(page).getByRole('button', { name: 'OK' }).click()
    await expect(message(page)).toContainText('Buy milk moved to tomorrow')
    await expect(cards(page)).toHaveText(REST)
    await page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio', { name: /^Saturday, 11/ }).click()
    await expect.poll(() => dayList(page)).toEqual({ Morning: ['07:30 Vitamin D, Omega-3, fixed'], Anytime: ['any Buy milk'] })
    await undo(page)
    await expect(cards(page)).toHaveText(ALL)
  })

  test('gives it a time, and that means today', async ({ page }) => {
    await openStill(page)
    await top(page).click()
    await pill(page, 'Fixed').click()
    await expect(sheet(page).getByRole('radio', { name: /, today$/ })).toBeChecked()
    // The gym is from 14:00 to 15:00, and before that there is half an hour.
    await expect(sheet(page).getByLabel('Time', { exact: true })).toHaveValue('13:15')
    // Without a day again it is as before, and closing it changes nothing.
    await pill(page, 'No day').click()
    await expect(sheet(page).getByLabel('Time', { exact: true })).toHaveCount(0)
    await expect(pickedDay(page)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toHaveCount(0)
    await expect(message(page)).toBeEmpty()

    await top(page).click()
    await pill(page, 'Fixed').click()
    await sheet(page).getByRole('button', { name: 'OK' }).click()
    await expect(message(page)).toContainText('Buy milk moved to today 13:15')
    await expect(page.locator('.next')).toContainText('13:15 Buy milk')
    await expect(cards(page)).toHaveText(REST)
  })

  test('"No day" and back again: a line of another day is still on its own day', async ({ page }) => {
    await openStill(page)
    await typing(page).fill('tomorrow swim')
    await page.keyboard.press('Enter')
    await expect(message(page)).toContainText('Swim')
    await page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio', { name: /^Saturday, 11/ }).click()
    await words(page, 'Swim').click()
    await pill(page, 'Fixed').click()
    const time = await sheet(page).getByLabel('Time', { exact: true }).inputValue()
    await pill(page, 'No day').click()
    await expect(pickedDay(page)).toHaveCount(0)
    await pill(page, 'Fixed').click()
    await expect(sheet(page).getByRole('radio', { name: /^Saturday, 11/ })).toBeChecked()
    // It is the first free time of Saturday, and not of today.
    await expect(sheet(page).getByLabel('Time', { exact: true })).toHaveValue(time)
  })

  test('a line of the day can lose its day and wait with the quick tasks', async ({ page }) => {
    await openStill(page)
    const before = await dayList(page)
    await words(page, 'Gym').click()
    await sheet(page).getByLabel('What').fill('Go climbing')
    await pill(page, 'No day').click()
    await expect(pickedDay(page)).toHaveCount(0)
    // Its old times are not forgotten while the sheet is open.
    await pill(page, 'Flexible').click()
    await expect(sheet(page).getByRole('radio', { name: /, today$/ })).toBeChecked()
    await expect(sheet(page).getByLabel('From', { exact: true })).toHaveValue('12:00')
    await expect(sheet(page).getByText('Planned at 14:00')).toBeVisible()
    await pill(page, 'No day').click()
    await page.keyboard.press('Escape')
    await expect(message(page)).toContainText('Go climbing is a quick task now')
    await expect(rings(page)).toContainText('3 of 6 done')
    await expect(quick(page).locator('.card-head small')).toHaveText('4')
    await undo(page)
    await expect.poll(() => dayList(page)).toEqual(before)

    // What is done belongs to its day.
    await page.getByRole('button', { name: 'Done (3)' }).click()
    await words(page, 'Deep work').click()
    await expect(pill(page, 'Anytime')).toBeVisible()
    await expect(pill(page, 'No day')).toHaveCount(0)
  })

  test('works with the keys, and they go on with the next card when it is gone', async ({ page }) => {
    await openStill(page)
    await top(page).focus()
    await page.keyboard.press('Enter')
    // Nothing is picked, so the way in is today, and the arrow keys go on from there.
    await sheet(page).getByRole('button', { name: 'Week before' }).focus()
    await page.keyboard.press('Tab')
    await expect(sheet(page).getByRole('radio', { name: /, today$/ })).toBeFocused()
    await page.keyboard.press('ArrowRight')
    await expect(sheet(page).getByRole('radio', { name: /^Saturday, 11/ })).toBeFocused()
    await expect(sheet(page).getByRole('radio', { name: /^Saturday, 11/ })).toBeChecked()
    // A key in the sheet is not meant for the cards.
    await expect(message(page)).toBeEmpty()
    await page.keyboard.press('Escape')
    await expect(message(page)).toContainText('Buy milk moved to tomorrow')
    await expect(top(page)).toHaveText('Water the plants')
    await expect(top(page)).toBeFocused()

    await page.keyboard.press('Enter')
    await sheet(page).getByRole('button', { name: 'Remove' }).press('Enter')
    await expect(message(page)).toContainText('Water the plants removed')
    await expect(top(page)).toHaveText('Call the dentist')
    await expect(top(page)).toBeFocused()

    await page.keyboard.press('Delete')
    await expect(message(page)).toContainText('Call the dentist removed')
    await expect(plus(page)).toBeFocused()
    await undo(page)
    await expect(cards(page)).toHaveText(['Call the dentist'])
    // On a button next to it, Delete means nothing.
    await done(page).focus()
    await page.keyboard.press('Delete')
    await page.waitForTimeout(100)
    await expect(cards(page)).toHaveText(['Call the dentist'])
  })

  test('stays closed when the card is only pulled', async ({ page }) => {
    await openStill(page)
    const [x] = await spot(top(page))
    for (const by of [30, 90]) {
      await pull(page, by)
      await page.waitForTimeout(200)
      await page.mouse.up()
      await isAt(page, x)
      await expect(message(page)).toBeEmpty()
    }
    await pull(page, 160)
    await page.waitForTimeout(120)
    await page.mouse.up()
    await expect(message(page)).toContainText('Buy milk done')
    await expect(sheet(page)).toHaveCount(0)
  })

  test('opens with a quick click that slips a little, and nothing is thrown', async ({ page }) => {
    await openStill(page)
    const [x, y] = await spot(top(page))
    await flick(page, [
      [x, y, 0],
      [x + 18, y, 20],
    ])
    await page.clock.resume()
    await expect(sheet(page).getByRole('heading')).toHaveText('Buy milk')
    await page.keyboard.press('Escape')
    await isAt(page, x)
    await expect(cards(page)).toHaveText(ALL)
    await expect(message(page)).toBeEmpty()
  })

  test('stays open after a double click, on a card and on a line', async ({ page }) => {
    await openStill(page)
    await top(page).dblclick()
    await page.waitForTimeout(300)
    await expect(sheet(page).getByRole('heading')).toHaveText('Buy milk')
    await page.mouse.click(300, 600)
    await expect(sheet(page)).toHaveCount(0)
    await words(page, 'Gym').dblclick()
    await page.waitForTimeout(300)
    await expect(sheet(page).getByRole('heading')).toHaveText('Gym')
    await page.keyboard.press('Escape')
    await expect(check(page, 'Gym')).not.toBeChecked()
  })
})

test('7 fast clicks and swipes all count', async ({ page }) => {
  await openStill(page)
  await plus(page).click()
  for (const title of ['Four', 'Five', 'Six', 'Seven', 'Eight']) {
    await page.keyboard.type(title)
    await page.keyboard.press('Enter')
  }
  await page.keyboard.press('Escape')
  const [left, right] = [await spot(later(page)), await spot(done(page))]
  const [x, y] = await spot(top(page))
  const swipe = { from: [x, y] as const, to: [x + 180, y] as const }
  await clickFast(page, [right, left, right, swipe, right, { from: [x, y] as const, to: [x - 180, y] as const }, right], 100)
  await expect(cards(page)).toHaveText(['Eight'])
  // Five were done, and two wait until tomorrow.
  await expect(rings(page)).toContainText('8 of 12 done')
})

test('at the end of the page a message lies over no button', async ({ page }) => {
  for (const [width, height] of [[1920, 950], [1280, 720], [1024, 768], [390, 844]] as const) {
    await page.setViewportSize({ width, height })
    await openStill(page)
    await page.locator('.page').evaluate((element) => element.scrollTo(0, element.scrollHeight))
    await done(page).click()
    // Until the message and the next card are where they stay.
    await freeze(page)
    await page.clock.runFor(1000)
    const bubble = (await message(page).locator('.message').last().boundingBox())!
    for (const button of [done(page), later(page), top(page)]) {
      const { y, height: high } = (await button.boundingBox())!
      expect(y + high, `${width} wide`).toBeLessThanOrEqual(bubble.y)
    }
    await page.clock.resume()
    await undo(page)
    await expect(cards(page)).toHaveText(ALL)
  }
})

test('a card that another tab takes away while it is held never takes the next one with it', async ({ page, context }) => {
  await openStill(page)
  const other = await context.newPage()
  await openStill(other)
  await page.bringToFront()
  await pull(page, 160)
  await done(other).click()
  await expect(cards(page)).toHaveText(REST)
  await page.mouse.up()
  await page.waitForTimeout(200)
  await expect(cards(page)).toHaveText(REST)
  await expect(message(page)).toBeEmpty()
})

test('with less motion the card still follows the hand, but it never tilts and only fades', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openStill(page)
  const [x] = await spot(top(page))
  const { height } = (await top(page).boundingBox())!
  await pull(page, 160)
  await isAt(page, x + 160)
  expect((await top(page).boundingBox())!.height).toBeCloseTo(height, 0)
  await page.waitForTimeout(120)
  await watch(page, 'Buy milk')
  await page.mouse.up()
  await expect(message(page)).toContainText('Buy milk done')
  await expect(quick(page).locator('[data-gone]')).toHaveCount(0)
  for (const middle of await watched(page)) expect(middle).toBeCloseTo(x + 160, -1)
})

test.describe('with a finger on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('a swipe is done, and a move up or down scrolls the page', async ({ page }) => {
    await openStill(page)
    await top(page).scrollIntoViewIfNeeded()
    const hand = await finger(page)
    const [x, y] = await spot(top(page))
    await hand.down([x, y])
    await hand.move([x + 130, y + 6])
    await hand.up()
    await expect(message(page)).toContainText('Buy milk done')
    await expect(cards(page)).toHaveText(REST)

    await still(page)
    const [, before] = await spot(top(page))
    await hand.down([x, before])
    await hand.move([x + 4, before + 160])
    await hand.up()
    await expect.poll(async () => (await spot(top(page)))[1]).toBeGreaterThan(before + 60)
    await expect(cards(page)).toHaveText(REST)
  })

  test('a second finger on the card changes nothing', async ({ page }) => {
    await openStill(page)
    await top(page).scrollIntoViewIfNeeded()
    const hand = await finger(page)
    const [x, y] = await spot(top(page))
    await hand.down([x, y])
    await hand.move([x + 80, y])
    await hand.second([x + 40, y])
    await isAt(page, x + 80)
    await hand.move([x + 130, y])
    await hand.up()
    await expect(message(page)).toContainText('Buy milk done')
  })

  test('when the phone takes the finger away, the card goes back', async ({ page }) => {
    await openStill(page)
    await top(page).scrollIntoViewIfNeeded()
    const hand = await finger(page)
    const [x, y] = await spot(top(page))
    await hand.down([x, y])
    await hand.move([x + 130, y])
    await hand.away()
    await isAt(page, x)
    await expect(cards(page)).toHaveText(ALL)
    await expect(message(page)).toBeEmpty()
  })
})
