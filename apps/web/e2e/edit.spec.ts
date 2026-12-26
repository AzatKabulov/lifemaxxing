import { expect, type Page } from '@playwright/test'
import { message, undo } from './day.ts'
import { carry, clickFast, finger, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin } from './twin.ts'

// High enough to have the whole list in the window.
test.use({ timezoneId: 'UTC', viewport: { width: 1920, height: 1080 } })

const START = [
  'Quick tasks',
  'Food and water',
  'Sleep',
  'Quitting',
  'Move my body',
  'Supplements',
  'Habits',
  'Reading',
  'People I love',
  'Calm mind',
  'My projects',
  'Quote',
]

async function openEdit(page: Page) {
  await page.clock.setFixedTime(new Date('2027-09-10T13:10:00Z'))
  await page.goto('/edit')
  await list(page).waitFor()
  await still(page)
}

const list = (page: Page) => page.getByRole('list', { name: 'Cards of Today' })
const row = (page: Page, name: string) => list(page).getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) })
const toggle = (page: Page, name: string) => row(page, name).getByRole('switch')
const size = (page: Page, name: string, to: 'Small' | 'Wide') => row(page, name).getByRole('radio', { name: to })
const reset = (page: Page) => page.getByRole('button', { name: 'Back to the start order' })

/** The names in the list from top to bottom. A hidden one stands in brackets. */
const names = (page: Page) =>
  list(page).evaluate((ul) =>
    [...ul.querySelectorAll('li')].map((li) => {
      const name = li.querySelector('.edit-name')!.textContent
      return li.querySelector('[aria-checked="false"][role="switch"]') ? `(${name})` : name
    }),
  )

/** The rows of a grid as they are drawn: "food 2, sleep 2, quit 2". The number is how many of the 6 parts it takes. */
const drawn = (page: Page) =>
  page.locator('.card-grid').evaluate((grid) => {
    const { width } = grid.getBoundingClientRect()
    const rows = new Map<number, string[]>()
    for (const card of grid.querySelectorAll<HTMLElement>(':scope > [data-card]')) {
      const line = rows.get(card.offsetTop) ?? []
      rows.set(card.offsetTop, line)
      line.push(`${card.dataset.card} ${Math.round((card.offsetWidth / width) * 6)}`)
    }
    return [...rows.values()].map((line) => line.join(', '))
  })

const cardOnTwin = async (page: Page, key: string) => (await onTwin(page, 'cards')).find((card) => 'key' in card && card.key === key)

test('a card is hidden and shown again, and stays in its place in the list', async ({ page }) => {
  await openEdit(page)
  expect(await names(page)).toEqual(START)
  await toggle(page, 'Sleep').click()
  await expect(message(page)).toContainText('Sleep hidden')
  expect(await names(page)).toEqual(START.map((name) => (name === 'Sleep' ? '(Sleep)' : name)))
  await expect.poll(async () => (await drawn(page))[1]).toBe('food 2, quit 2, move 2')
  await toggle(page, 'Sleep').click()
  await expect(message(page)).toContainText('Sleep shown again')
  await expect.poll(async () => (await drawn(page))[1]).toBe('food 2, sleep 2, quit 2')
  await undo(page)
  await expect(toggle(page, 'Sleep')).not.toBeChecked()
})

test('a card gets wide and small, and the row fills up without a hole', async ({ page }) => {
  await openEdit(page)
  await size(page, 'Food and water', 'Wide').click()
  await expect(message(page)).toContainText('Food and water changed to wide')
  await expect(size(page, 'Food and water', 'Wide')).toBeChecked()
  await expect.poll(async () => (await drawn(page)).slice(0, 3)).toEqual(['quick_tasks 6', 'food 4, sleep 2', 'quit 2, move 2, supplements 2'])
  await undo(page)
  await expect(size(page, 'Food and water', 'Small')).toBeChecked()
  // Quick tasks are low and wide, they always have a row of their own.
  await expect(row(page, 'Quick tasks').getByRole('radio')).toHaveCount(0)
})

test('the picked size can be read: its white copy lies exactly on the button', async ({ page }) => {
  await openEdit(page)
  for (const to of ['Small', 'Wide'] as const) {
    await size(page, 'Sleep', to).click()
    await still(page)
    const button = (await size(page, 'Sleep', to).boundingBox())!
    const copy = (await row(page, 'Sleep').locator('.picked .pill', { hasText: to }).boundingBox())!
    expect(Math.hypot(copy.x - button.x, copy.y - button.y), to).toBeLessThan(1)
  }
})

test('the card in the hand shows its name', async ({ page }) => {
  await openEdit(page)
  await carry(page, await spot(row(page, 'Sleep'), 0.4), await spot(row(page, 'Quitting'), 0.42, 0.7))
  await still(page)
  const word = page.locator('.in-hand .edit-name')
  const picture = async () => page.screenshot({ clip: (await word.boundingBox())! })
  const shown = await picture()
  await word.evaluate((element) => (element.style.visibility = 'hidden'))
  expect(shown.equals(await picture())).toBe(false)
  await page.keyboard.press('Escape')
  await page.mouse.up()
})

test('a card can be dragged, and the small Today shows it before it is let go', async ({ page }) => {
  await openEdit(page)
  const from = await spot(row(page, 'Quote'), 0.4)
  await carry(page, from, await spot(row(page, 'Food and water'), 0.4, 0.3))
  await expect.poll(async () => (await names(page)).slice(0, 3)).toEqual(['Quick tasks', 'Quote', 'Food and water'])
  await expect.poll(async () => (await drawn(page))[1]).toBe('quote 2, food 2, sleep 2')
  await expect(page.locator('.in-hand')).toContainText('Quote')
  // It is only shown there. Nothing has happened yet.
  await expect(message(page)).toBeEmpty()

  await page.mouse.up()
  await expect(message(page)).toContainText('Quote moved')
  await expect(page.locator('.in-hand')).toHaveCount(0)
  expect((await names(page))[1]).toBe('Quote')
  await undo(page)
  await expect.poll(() => names(page)).toEqual(START)
})

test('to the end and to the top, also from far below', async ({ page }) => {
  await openEdit(page)
  await carry(page, await spot(row(page, 'Quick tasks'), 0.4), await spot(row(page, 'Quote'), 0.4, 0.8))
  await page.mouse.up()
  await expect(message(page)).toContainText('Quick tasks moved')
  expect(await names(page)).toEqual([...START.slice(1), 'Quick tasks'])
  await still(page)
  await carry(page, await spot(row(page, 'Quick tasks'), 0.4), await spot(row(page, 'Food and water'), 0.4, 0.2))
  await page.mouse.up()
  await expect.poll(() => names(page)).toEqual(START)
})

test('when another tab changes the order while a card is held, it still goes to where the hand is', async ({ page, context }) => {
  const other = await context.newPage()
  await other.setViewportSize({ width: 1920, height: 1080 })
  await openEdit(other)
  await openEdit(page)
  const second = await spot(row(page, 'Food and water'), 0.4)
  await carry(page, await spot(row(page, 'Quote'), 0.4), second)
  await expect.poll(async () => (await names(page))[1]).toBe('Quote')

  // Food and water, before which it would go, is suddenly far below.
  await toggle(other, 'Food and water').focus()
  for (let i = 0; i < 8; i += 1) await other.keyboard.press('Control+ArrowDown')
  await expect.poll(async () => (await names(page)).indexOf('Food and water')).toBeGreaterThan(8)
  await expect.poll(async () => (await names(page)).slice(0, 3)).toEqual(['Quick tasks', 'Quote', 'Sleep'])
  await page.mouse.up()
  await expect(message(page)).toContainText('Quote moved')
  await expect.poll(async () => (await names(other)).slice(0, 3)).toEqual(['Quick tasks', 'Quote', 'Sleep'])
})

test('the message after a move says the new place, also after dragging', async ({ page }) => {
  await openEdit(page)
  await toggle(page, 'Sleep').focus()
  await page.keyboard.press('Control+ArrowDown')
  await expect(message(page)).toContainText('Sleep moved to 4 of 12')
  await carry(page, await spot(row(page, 'Habits'), 0.4), await spot(row(page, 'Food and water'), 0.4, 0.3))
  await page.mouse.up()
  await expect(message(page)).toContainText('Habits moved to 2 of 12')
})

for (const [how, end] of Object.entries({
  'Esc brings it back': async (page: Page) => page.keyboard.press('Escape'),
  'let go far away, it goes back': async (page: Page) => {
    await page.mouse.move(60, 600, { steps: 4 })
    await expect.poll(() => names(page)).toEqual(START)
    await page.mouse.up()
  },
})) {
  test(`${how}, and nothing is said`, async ({ page }) => {
    await openEdit(page)
    await carry(page, await spot(row(page, 'Sleep'), 0.4), await spot(row(page, 'Quitting'), 0.4, 0.7))
    await expect.poll(async () => (await names(page))[3]).toBe('Sleep')
    await end(page)
    await expect(page.locator('.in-hand')).toHaveCount(0)
    expect(await names(page)).toEqual(START)
    await page.mouse.up()
    await expect(message(page)).toBeEmpty()
  })
}

test('a slow press on the switch or a size is a click and picks nothing up', async ({ page }) => {
  await openEdit(page)
  for (const target of [toggle(page, 'Sleep'), size(page, 'Sleep', 'Wide')]) {
    const [x, y] = await spot(target)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.waitForTimeout(250)
    await page.mouse.move(x + 7, y + 4, { steps: 3 })
    await expect(page.locator('.in-hand')).toHaveCount(0)
    await page.mouse.up()
    await expect(message(page)).toContainText('Sleep')
  }
  await expect(toggle(page, 'Sleep')).not.toBeChecked()
  await expect(size(page, 'Sleep', 'Wide')).toBeChecked()
})

test('every fast click counts, also while the boxes still slide', async ({ page }) => {
  await openEdit(page)
  const spots = await Promise.all(START.slice(1).map((name) => spot(toggle(page, name))))
  await clickFast(page, spots, 70)
  await expect.poll(async () => (await names(page)).filter((name) => name.startsWith('('))).toHaveLength(START.length - 1)
  await expect.poll(() => drawn(page)).toEqual(['quick_tasks 6'])
})

test('everything works with the keys', async ({ page }) => {
  await openEdit(page)
  // The list is one stop for Tab.
  await page.getByRole('main').focus()
  await page.keyboard.press('Tab')
  await expect(toggle(page, 'Quick tasks')).toBeFocused()
  await expect(toggle(page, 'Quick tasks')).toHaveAccessibleName('Quick tasks, 1 of 12')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(toggle(page, 'Sleep')).toBeFocused()

  await page.keyboard.press('Space')
  await expect(toggle(page, 'Sleep')).not.toBeChecked()
  await page.keyboard.press('ArrowRight')
  await expect(size(page, 'Sleep', 'Wide')).toBeChecked()
  await page.keyboard.press('ArrowLeft')
  await expect(size(page, 'Sleep', 'Small')).toBeChecked()
  await page.keyboard.press('Space')
  await expect(toggle(page, 'Sleep')).toBeChecked()

  await page.keyboard.press('Control+ArrowUp')
  await page.keyboard.press('Control+ArrowUp')
  await expect(message(page)).toContainText('Sleep moved')
  await expect(toggle(page, 'Sleep')).toBeFocused()
  await expect(toggle(page, 'Sleep')).toHaveAccessibleName('Sleep, 1 of 12')
  // There is nothing above it.
  await page.keyboard.press('Control+ArrowUp')
  expect((await names(page)).slice(0, 4)).toEqual(['Sleep', 'Quick tasks', 'Food and water', 'Quitting'])
  await page.keyboard.press('Control+ArrowDown')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect.poll(() => names(page)).toEqual(START)

  await page.keyboard.press('End')
  await expect(toggle(page, 'Quote')).toBeFocused()
  await page.keyboard.press('Control+ArrowUp')
  await page.keyboard.press('Control+ArrowDown')
  await page.keyboard.press('Control+ArrowDown')
  expect(await names(page)).toEqual(START)
  await page.keyboard.press('Tab')
  await expect(reset(page)).toBeFocused()
})

for (const [width, height] of [
  [1280, 600],
  [390, 700],
] as const) {
  test(`a card that is moved with the keys stays in sight at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openEdit(page)
    await toggle(page, 'Quick tasks').focus()
    const inSight = async (where: string) => {
      const place = (await row(page, 'Quick tasks').boundingBox())!
      const seen = (await page.locator('.page').boundingBox())!
      const words = (await message(page).locator('.message').last().boundingBox())!
      expect(place.y, where).toBeGreaterThanOrEqual(seen.y)
      // Below is the message. It must not lie over the card.
      expect(place.y + place.height, where).toBeLessThanOrEqual(words.y)
    }
    for (const key of ['ArrowDown', 'ArrowUp'])
      for (let i = 1; i < START.length; i += 1) {
        await page.keyboard.press(`Control+${key}`)
        await still(page)
        await page.waitForTimeout(350)
        await inSight(`${key} ${i}`)
      }
    expect(await names(page)).toEqual(START)
  })
}

test('back to the start order is one step', async ({ page }) => {
  await openEdit(page)
  await expect(reset(page)).toHaveAttribute('aria-disabled', 'true')
  await toggle(page, 'Sleep').click()
  await size(page, 'Quote', 'Wide').click()
  await toggle(page, 'Quote').focus()
  await page.keyboard.press('Control+ArrowUp')
  const changed = [...START.slice(0, 2), '(Sleep)', ...START.slice(3, 10), 'Quote', 'My projects']
  await expect.poll(() => names(page)).toEqual(changed)
  await reset(page).click()
  await expect(message(page)).toContainText('Back to the start order')
  expect(await names(page)).toEqual(START)
  await expect(size(page, 'Quote', 'Small')).toBeChecked()
  await undo(page)
  await expect.poll(() => names(page)).toEqual(changed)
  await expect(size(page, 'Quote', 'Wide')).toBeChecked()
})

test('Today and the small Today have the same rows, on every width', async ({ page }) => {
  await openEdit(page)
  await size(page, 'Food and water', 'Wide').click()
  await size(page, 'Reading', 'Wide').click()
  await toggle(page, 'Supplements').click()
  await toggle(page, 'Quick tasks').focus()
  await page.keyboard.press('Control+ArrowDown')
  await page.keyboard.press('Control+ArrowDown')
  const seen = new Set<string>()
  for (const [width, height] of [
    [1920, 950],
    [1280, 720],
    [1024, 800],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/edit')
    await list(page).waitFor()
    const small = await drawn(page)
    await page.goto('/')
    await page.getByRole('region', { name: 'Quick tasks' }).waitFor()
    expect(await drawn(page), `at ${width}`).toEqual(small)
    seen.add(small.join(' / '))
  }
  // A laptop, two cards side by side, and a phone.
  expect(seen.size).toBe(3)
})

test('with all cards hidden, Today has one line that leads to Edit', async ({ page }) => {
  await openEdit(page)
  for (const name of START) await toggle(page, name).click()
  await page.getByRole('link', { name: 'Today' }).click()
  await expect(page.getByRole('region', { name: 'Rings' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Quick tasks' })).toHaveCount(0)
  await expect(page.getByText('Your other cards are hidden')).toBeVisible()
  await page.getByRole('main').getByRole('link', { name: 'Edit' }).click()
  await toggle(page, 'Quick tasks').click()
  await page.getByRole('link', { name: 'Today' }).click()
  await expect(page.getByRole('region', { name: 'Quick tasks' })).toBeVisible()
  await expect(page.getByText('Your other cards are hidden')).toHaveCount(0)
})

test('it is saved on the server', async ({ page }) => {
  await openEdit(page)
  await toggle(page, 'Sleep').click()
  await size(page, 'Quote', 'Wide').click()
  await toggle(page, 'Quote').focus()
  await page.keyboard.press('Control+ArrowUp')
  await expect.poll(() => cardOnTwin(page, 'sleep')).toMatchObject({ visible: false })
  await expect.poll(() => cardOnTwin(page, 'quote')).toMatchObject({ size: 'wide', sort: 110 })
  await forgetCopy(page)
  await page.reload()
  await list(page).waitFor()
  expect(await names(page)).toEqual([...START.slice(0, 2), '(Sleep)', ...START.slice(3, 10), 'Quote', 'My projects'])
})

test('the page is only loaded when it is opened', async ({ page }) => {
  const loaded: string[] = []
  page.on('response', (response) => loaded.push(response.url()))
  await page.goto('/')
  await page.getByRole('region', { name: 'Rings' }).waitFor()
  expect(loaded.filter((url) => url.includes('EditPage'))).toEqual([])
  await page.getByRole('link', { name: 'Edit' }).click()
  await list(page).waitFor()
  expect(loaded.filter((url) => url.includes('EditPage')).length).toBeGreaterThan(0)
})

test('with less motion the rows and boxes are in their new places at once', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('look', JSON.stringify({ color: 'phthalo', sound: false, lessMotion: true })))
  await openEdit(page)
  const quit = page.locator('.small-box[data-card="quit"]')
  const old = (await quit.boundingBox())!
  const sleep = (await page.locator('.small-box[data-card="sleep"]').boundingBox())!
  await toggle(page, 'Sleep').click()
  const now = (await quit.boundingBox())!
  expect(now.x).toBeCloseTo(sleep.x, 0)
  expect(now.x).toBeLessThan(old.x - 50)
})

test.describe('with a finger on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('a card is picked up when the finger rests on it, and one that moves at once scrolls', async ({ page }) => {
    await openEdit(page)
    await row(page, 'Move my body').scrollIntoViewIfNeeded()
    await still(page)
    const scrolled = () => page.locator('.page').evaluate((element) => element.scrollTop)
    const before = await scrolled()
    const hand = await finger(page)
    await hand.down(await spot(row(page, 'Quitting'), 0.4, 0.3))
    await expect(page.locator('.in-hand')).toHaveCount(1)
    await hand.move(await spot(row(page, 'Sleep'), 0.4, 0.1))
    await expect.poll(async () => (await names(page)).slice(2, 4)).toEqual(['Quitting', 'Sleep'])
    await hand.up()
    await expect(message(page)).toContainText('Quitting moved')
    expect(await scrolled()).toBe(before)

    await still(page)
    const [x, y] = await spot(row(page, 'Sleep'), 0.4, 0.3)
    await hand.down([x, y])
    await hand.move([x, y - 200])
    await hand.up()
    expect(await scrolled()).toBeGreaterThan(before + 100)
    await expect(page.locator('.in-hand')).toHaveCount(0)
  })

  test('a tap hides a card and picks a size', async ({ page }) => {
    await openEdit(page)
    await toggle(page, 'Sleep').tap()
    await expect(message(page)).toContainText('Sleep hidden')
    await size(page, 'Food and water', 'Wide').tap()
    await expect(size(page, 'Food and water', 'Wide')).toBeChecked()
  })
})
