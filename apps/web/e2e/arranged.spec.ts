import { CARDS } from '@lifemaxxing/core'
import { expect, type Page } from '@playwright/test'
import { arrange, byChance, cutOff, drawn } from './cards.ts'
import { check, field, message, openDay, sheet } from './day.ts'
import { carry, finger, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, plugIn, unplug } from './twin.ts'

// Edit and Today belong together: whatever the owner arranges there has to stand here in the same way.

test.use({ timezoneId: 'UTC' })

/** A laptop of 1100 pixels and more has three cards in a row, one of 900 and more has two. */
const WIDTHS = [
  [1920, 3],
  [1280, 3],
  [1024, 2],
  [800, 1],
  [390, 1],
] as const

/** How the day list, the text box and the rings stand on top: column and row of each. */
const top = (page: Page) =>
  page.locator('.cards-today').evaluate((grid) => {
    const [day, stack] = grid.children
    const boxes = [day!, ...stack!.children].map((one) => one.getBoundingClientRect())
    const place = (side: 'left' | 'top') => {
      const all = [...new Set(boxes.map((box) => Math.round(box[side])))].toSorted((a, b) => a - b)
      return boxes.map((box) => all.indexOf(Math.round(box[side])))
    }
    const [across, down] = [place('left'), place('top')]
    return boxes.map((_, i) => `${across[i]} ${down[i]}`)
  })

test.describe('any order, any sizes and any hidden cards', () => {
  for (let start = 1; start <= 12; start += 1) {
    test(`have the same rows on Edit and on Today, start ${start}`, async ({ page }) => {
      const cards = byChance(start)
      const shown = cards.filter(({ visible }) => visible).map(({ key }) => key)
      await openDay(page)
      await arrange(page, cards)

      const seen = new Map<number, { top: string[]; rows: string[] }>()
      await page.goto('/edit')
      await page.getByRole('list', { name: 'Cards of Today' }).waitFor()
      await still(page)
      for (const [width] of WIDTHS) {
        await page.setViewportSize({ width, height: 900 })
        seen.set(width, { top: await top(page), rows: await drawn(page) })
      }
      await page.goto('/')
      await waitForToday(page)
      await still(page)
      for (const [width, most] of WIDTHS) {
        await page.setViewportSize({ width, height: 900 })
        const rows = await drawn(page)
        expect({ top: await top(page), rows }, `at ${width}`).toEqual(seen.get(width))
        const all = rows.map((row) => row.split(', ').map((card) => card.split(' ') as [string, string]))
        expect(all.flat().map(([key]) => key), `at ${width}`).toEqual(shown)
        for (const row of all) {
          expect(row.length, `at ${width}: ${row.join(' ')}`).toBeLessThanOrEqual(most)
          // The parts of a row are always 6 together, so there is no hole.
          expect(row.reduce((sum, [, parts]) => sum + Number(parts), 0), `at ${width}: ${row.join(' ')}`).toBe(6)
        }
      }
    })
  }
})

for (const size of ['small', 'wide'] as const) {
  test(`nothing is cut off when all cards are ${size}, on every width`, async ({ page }) => {
    await openDay(page)
    await arrange(page, CARDS.map(({ key }) => ({ key, size, visible: true })))
    await page.reload()
    await waitForToday(page)
    // Right above and below each width where the rows change is where it is tightest.
    for (const width of [1920, 1280, 1100, 1099, 1024, 900, 899, 700, 390]) {
      await page.setViewportSize({ width, height: 900 })
      await still(page)
      expect(await cutOff(page), `at ${width}`).toEqual([])
    }
  })
}

test('the words beside the rings stay in one line, on every width', async ({ page }) => {
  await openDay(page)
  for (const width of [1920, 1280, 1200, 1100, 1099, 1024, 950, 900, 899, 390, 360]) {
    await page.setViewportSize({ width, height: 900 })
    const lines = await rings(page)
      .locator('.legend small')
      .evaluateAll((all: HTMLElement[]) => all.map((words) => Math.round(words.offsetHeight / Number.parseFloat(getComputedStyle(words).lineHeight))))
    expect(lines, `at ${width}`).toEqual([1, 1, 1])
  }
})

/** Only this card shows, or none. */
const only = (key: string | null) => byChance(1).map((card) => ({ key: card.key, size: card.size, visible: card.key === key }))

test('in a row of its own, the dial of the sleep card keeps the size of a dial and stands in the middle', async ({ page }) => {
  await openDay(page)
  await arrange(page, only('sleep'))
  await page.reload()
  await waitForToday(page)
  await still(page)
  const dial = (await page.getByRole('slider', { name: 'Sleep' }).boundingBox())!
  const card = (await page.locator('[data-card="sleep"]').boundingBox())!
  expect(card.width).toBeGreaterThan(1400)
  expect(dial.width).toBeLessThan(500)
  expect(dial.width).toBeGreaterThan(380)
  expect(dial.x + dial.width / 2).toBeCloseTo(card.x + card.width / 2, 0)
})

const list = (page: Page) => page.getByRole('list', { name: 'Cards of Today' })
const row = (page: Page, name: string) => list(page).getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) })
const toggle = (page: Page, name: string) => row(page, name).getByRole('switch')
const wide = (page: Page, name: string) => row(page, name).getByRole('radio', { name: 'Wide' })
const rings = (page: Page) => page.getByRole('region', { name: 'Rings' })
const today = (page: Page) => page.getByRole('link', { name: 'Today', exact: true })
const waitForToday = (page: Page) => rings(page).waitFor()

async function openEdit(page: Page) {
  await openDay(page)
  await page.goto('/edit')
  await list(page).waitFor()
  await still(page)
}

/** Sleep is hidden, Food and water is wide, and Quitting stands before the quick tasks. */
async function isKept(page: Page) {
  const there = async () => (await onTwin(page, 'cards')) as unknown as { key: string; visible: boolean; size: string; sort: number }[]
  await expect.poll(async () => (await there()).find(({ key }) => key === 'sleep')?.visible).toBe(false)
  await expect.poll(async () => (await there()).find(({ key }) => key === 'food')?.size).toBe('wide')
  await expect.poll(async () => (await there()).find(({ key }) => key === 'quit')?.sort).toBe(10)
  await forgetCopy(page)
  await page.reload()
  await list(page).waitFor()
  await expect(toggle(page, 'Sleep')).not.toBeChecked()
  await expect(wide(page, 'Food and water')).toBeChecked()
  const rows = await drawn(page)
  await page.goto('/')
  await waitForToday(page)
  expect(await drawn(page)).toEqual(rows)
  return rows
}
const ON_A_LAPTOP = ['quit 6', 'quick_tasks 6', 'focus 2, food 4', 'move 2, supplements 2, habits 2', 'reading 2, people 2, calm 2', 'projects 4, quote 2']

test.describe('hidden, sized and moved, and still there after the local copy was deleted', () => {
  test('with the mouse', async ({ page }) => {
    await openEdit(page)
    await toggle(page, 'Sleep').click()
    await wide(page, 'Food and water').click()
    await still(page)
    await carry(page, await spot(row(page, 'Quitting'), 0.4), await spot(row(page, 'Quick tasks'), 0.4, 0.2))
    await page.mouse.up()
    await expect(message(page)).toContainText('Quitting moved to 1 of 13')
    expect(await isKept(page)).toEqual(ON_A_LAPTOP)
  })

  test('with the keys', async ({ page }) => {
    await openEdit(page)
    // Past the button of Ctrl+K, into the list.
    await page.getByRole('main').focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'Space', 'ArrowDown']) await page.keyboard.press(key)
    for (let i = 0; i < 4; i += 1) await page.keyboard.press('Control+ArrowUp')
    await expect(message(page)).toContainText('Quitting moved to 1 of 13')
    expect(await isKept(page)).toEqual(ON_A_LAPTOP)
  })

  test.describe('with a finger', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

    test('on a phone', async ({ page }) => {
      await openEdit(page)
      await toggle(page, 'Sleep').tap()
      await wide(page, 'Food and water').tap()
      await row(page, 'Food and water').evaluate((one) => one.scrollIntoView({ block: 'center' }))
      await still(page)
      const hand = await finger(page)
      await hand.down(await spot(row(page, 'Quitting'), 0.4, 0.3))
      await expect(page.locator('.in-hand')).toHaveCount(1)
      await hand.move(await spot(row(page, 'Quick tasks'), 0.4, 0.1))
      await hand.up()
      await expect(message(page)).toContainText('Quitting moved to 1 of 13')
      const names = ['quit', 'quick_tasks', 'focus', 'food', 'move', 'supplements', 'habits', 'reading', 'people', 'calm', 'projects', 'quote']
      expect(await isKept(page)).toEqual(names.map((name) => `${name} 6`))
    })
  })
})

test('the habits of hidden cards count as before, and so does what was logged there', async ({ page }) => {
  await openDay(page)
  const said = async () => (await rings(page).getByRole('listitem').allTextContents()).join(' | ')
  const before = await said()
  expect(before).toContain('5 of 9 done')
  await arrange(page, only('habits'))
  await page.reload()
  await waitForToday(page)
  expect(await drawn(page)).toEqual(['habits 6'])
  expect(await said()).toBe(before)
  // A supplement that is a line of the day belongs to a hidden card. Its line and its ring go on together.
  await page.getByRole('button', { name: 'Done (3)' }).click()
  await check(page, 'Vitamin D, Omega-3').click()
  await expect(rings(page)).toContainText('3 of 9 done')

  await arrange(page, only(null))
  await page.reload()
  await waitForToday(page)
  await expect(page.getByText('Your other cards are hidden')).toBeVisible()
  expect(await said()).toContain('3 of 9 done')
})

test('a click that leads to a hidden card says where it is, and nothing breaks', async ({ page }) => {
  await openDay(page, { empty: true })
  const habits = page.getByRole('region', { name: 'Habits' })
  await habits.getByRole('button', { name: 'New habit' }).click()
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill('Sleep enough')
  await sheet(page).getByRole('radiogroup', { name: 'Done when' }).getByRole('radio', { name: 'Sleep' }).click()
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await expect(habits).toContainText('Sleep enough')
  await page.getByRole('link', { name: 'Edit', exact: true }).click()
  await toggle(page, 'Sleep').click()
  await today(page).click()
  const circle = habits.getByRole('checkbox', { name: 'Sleep enough' })
  await circle.click()
  await expect(message(page)).toContainText('That comes from the Sleep card. It is hidden, you can show it again on Edit.')
  await expect(circle).not.toBeChecked()

  // As soon as it is there again, the click leads to it.
  await page.getByRole('link', { name: 'Edit', exact: true }).click()
  await toggle(page, 'Sleep').click()
  await today(page).click()
  await circle.click()
  await expect(page.locator('[data-card="sleep"][data-lit]')).toBeAttached()
})

test('a tick that comes from a hidden card says where it can be changed', async ({ page }) => {
  await openDay(page)
  await arrange(page, only('habits'))
  await page.reload()
  await waitForToday(page)
  await field(page).fill('read 30 pages done')
  await page.keyboard.press('Enter')
  const circle = page.getByRole('region', { name: 'Habits' }).getByRole('checkbox', { name: 'Read', exact: true })
  await expect(circle).toBeChecked()
  await circle.click()
  await expect(message(page)).toContainText('You can change that on the Reading card. It is hidden, you can show it again on Edit.')
  await expect(circle).toBeChecked()
})

test('before the rows are there, only the button of Ctrl+K can be clicked on Edit, and it stays, so nothing can move away from under the mouse', async ({ page }) => {
  await openDay(page)
  await unplug(page)
  await forgetCopy(page)
  await page.goto('/edit')
  const main = page.getByRole('main')
  await main.getByRole('progressbar', { name: 'Loading' }).waitFor()
  const find = main.getByRole('button', { name: 'Find or add' })
  await expect(find).toBeVisible()
  await expect(main.locator('button, input, a, [tabindex]')).toHaveCount(1)
  await still(page)
  const place = await find.boundingBox()
  await plugIn(page)
  await main.getByRole('switch').first().waitFor()
  await still(page)
  expect(await find.boundingBox()).toEqual(place)
})
