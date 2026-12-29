import { COLORS, type Habit, type Log } from '@lifemaxxxing/core'
import { expect, type Locator, type Page } from '@playwright/test'
import { weakText } from './contrast.ts'
import { field, message, openDay, sheet, undo } from './day.ts'
import { clickFast, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin } from './twin.ts'

// All of them begin with a planner that was never used, on Friday, 10 September.
test.use({ timezoneId: 'UTC' })

type CardName = 'Supplements' | 'Habits' | 'Quitting' | 'People I love'

const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const circle = (page: Page, name: string, title: string) => card(page, name).getByRole('checkbox', { name: title, exact: true })
const line = (page: Page, name: string, title: string) => card(page, name).getByRole('listitem').filter({ hasText: title })
const wordsOf = (page: Page, name: string, title: string) => line(page, name, title).locator('.line-words')
const rings = (page: Page) => page.getByRole('region', { name: 'Rings' })
const score = (page: Page, of: number) => page.getByRole('img', { name: `Day score ${of} of 100` })
const day = (page: Page, name: RegExp) => page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio', { name })
const pick = (page: Page, group: string, name: string | RegExp) =>
  sheet(page).getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: typeof name === 'string' })

/** Adds what a card suggests, one click each. Then the mouse leaves, and the suggestions go. */
async function add(page: Page, name: CardName, ...titles: string[]) {
  for (const title of titles) await card(page, name).getByRole('button', { name: `Add ${title}` }).click()
  await page.mouse.move(2, 2)
  await expect(page.locator('.card-grid').getByRole('group', { name: 'Suggestions' }).getByRole('button', { pressed: true })).toHaveCount(0)
}
const habits = async (page: Page) => ((await onTwin(page, 'habits')) as Habit[]).filter((habit) => !habit.deleted_at)
const logs = async (page: Page) => ((await onTwin(page, 'logs')) as Log[]).filter((log) => !log.deleted_at)
const names = (page: Page) => card(page, 'Supplements').getByRole('listitem').locator('.line-title').allTextContents()
/** Everything the browser keeps is deleted, so what is still there comes from the server. */
const comeBack = async (page: Page) => {
  await forgetCopy(page)
  await page.reload()
  await rings(page).waitFor()
}

for (const { name, titles, part, value, says } of [
  { name: 'Supplements', titles: ['Vitamin D', 'Omega-3'], part: '1 of 2 done', value: 25, says: 'Undone: Vitamin D taken' },
  // On a Friday there are three days left for three times, so "Gym" counts too.
  { name: 'Habits', titles: ['Make the bed', 'Gym'], part: '1 of 2 done', value: 25, says: 'Undone: Make the bed done' },
  { name: 'People I love', titles: ['Call family', 'Message a friend'], part: '1 of 2 done', value: 25, says: 'Undone: Call family done' },
] as const) {
  test(`${name}: one tap changes the card, the ring and the score, and all of it can be taken back`, async ({ page }) => {
    await openDay(page, { empty: true })
    await add(page, name, ...titles)
    const tick = circle(page, name, titles[0])
    await tick.click()
    await expect(tick).toBeChecked()
    await expect(rings(page)).toContainText(part)
    await expect(score(page, value)).toBeVisible()

    await page.keyboard.press('Control+z')
    await expect(message(page)).toContainText(says)
    await expect(tick).not.toBeChecked()
    await expect.poll(() => logs(page)).toEqual([])

    await tick.click()
    await expect.poll(async () => (await logs(page)).length).toBe(1)
    await comeBack(page)
    await expect(tick).toBeChecked()
    await expect(circle(page, name, titles[1])).not.toBeChecked()
    await expect(rings(page)).toContainText(part)
    await expect(score(page, value)).toBeVisible()
  })
}

test('a supplement: rays, "Done" instead of the time, and how many are taken', async ({ page }) => {
  await openDay(page, { empty: true })
  await add(page, 'Supplements', 'Vitamin D', 'Omega-3')
  await wordsOf(page, 'Supplements', 'Vitamin D').click()
  await sheet(page).getByRole('textbox', { name: 'Dose' }).fill('with breakfast')
  await pick(page, 'Time', 'At a time').click()
  await sheet(page).getByRole('textbox', { name: 'At' }).fill('7:30')
  await pick(page, 'Color', 'Pink').click()
  await page.keyboard.press('Escape')
  await expect(message(page)).toContainText('Vitamin D changed')
  await expect(line(page, 'Supplements', 'Vitamin D')).toContainText(/Vitamin D\s*with breakfast\s*07:30/)
  await expect
    .poll(async () => (await habits(page)).find(({ name }) => name === 'Vitamin D'))
    .toMatchObject({ look: { shape: 'softgel', color: 'pink' }, at_min: 450 })

  await page.evaluate(() => {
    const seen = { rays: 0 }
    new MutationObserver((all) => {
      for (const { addedNodes } of all) for (const node of addedNodes) if ((node as Element).className === 'effect-ray') seen.rays += 1
    }).observe(document.body, { childList: true, subtree: true })
    Object.assign(window, { seen })
  })
  const rays = () => page.evaluate(() => (window as unknown as { seen: { rays: number } }).seen.rays)
  await circle(page, 'Supplements', 'Vitamin D').click()
  await expect(line(page, 'Supplements', 'Vitamin D')).toContainText(/with breakfast\s*Done/)
  await expect(line(page, 'Supplements', 'Vitamin D')).not.toContainText('07:30')
  await expect(card(page, 'Supplements')).toContainText('1 of 2 taken')
  expect(await rays()).toBe(10)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await circle(page, 'Supplements', 'Omega-3').click()
  await expect(card(page, 'Supplements')).toContainText('2 of 2 taken')
  expect(await rays()).toBe(10)
})

test('with the mouse only: add, change and remove, and Undo brings it back', async ({ page }) => {
  await openDay(page, { empty: true })
  for (const { name, button, title } of [
    { name: 'Supplements', button: 'New supplement', title: 'Magnesium' },
    { name: 'Habits', button: 'New habit', title: 'Make the bed' },
    { name: 'People I love', button: 'Your own', title: 'Time together' },
  ] as const) {
    await card(page, name).getByRole('button', { name: button }).click()
    await sheet(page).getByRole('button', { name: `Add ${title}` }).click()
    await expect(message(page)).toContainText(`${title} added`)
    await sheet(page).getByRole('button', { name: 'Close' }).click()
    await expect(sheet(page)).toHaveCount(0)

    await wordsOf(page, name, title).click()
    await pick(page, 'How often', 'Some days').click()
    // From Monday to Friday, and today is a Friday.
    await sheet(page).getByRole('button', { name: 'Friday' }).click()
    await sheet(page).getByRole('button', { name: 'OK' }).click()
    await expect(message(page)).toContainText(`${title} changed`)
    await card(page, name).getByRole('button', { name: 'Not today (1)' }).click()
    await expect(line(page, name, title)).toContainText('Mon, Tue, Wed, Thu')

    await wordsOf(page, name, title).click()
    await sheet(page).getByRole('button', { name: 'Remove' }).click()
    await expect(message(page)).toContainText(`${title} removed`)
    await expect(line(page, name, title)).toHaveCount(0)
    await undo(page)
    await expect(card(page, name).getByRole('button', { name: 'Not today (1)' })).toBeVisible()
  }
  await expect.poll(async () => (await habits(page)).map(({ name }) => name)).toEqual(['Magnesium', 'Make the bed', 'Time together'])
})

test('with the keys only: add, tick, change and remove', async ({ page }) => {
  await openDay(page, { empty: true })
  for (const { name, button, title } of [
    { name: 'Supplements', button: 'New supplement', title: 'Zinc' },
    { name: 'Habits', button: 'New habit', title: 'Learn Spanish' },
    { name: 'People I love', button: 'Your own', title: 'Write a letter' },
  ] as const) {
    await card(page, name).getByRole('button', { name: button }).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.type(title)
    await page.keyboard.press('Enter')
    await expect(sheet(page)).toHaveCount(0)
    await expect(message(page)).toContainText(`${title} added`)
    await page.keyboard.press('Tab')
    // The suggestions of an empty card come first.
    while (!(await wordsOf(page, name, title).evaluate((element) => element === document.activeElement))) await page.keyboard.press(name === 'People I love' ? 'Shift+Tab' : 'Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Space')
    await expect(circle(page, name, title)).toBeChecked()

    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await sheet(page).getByRole('textbox', { name: 'Name' }).focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.type(`${title} now`)
    await page.keyboard.press('Escape')
    await expect(wordsOf(page, name, `${title} now`)).toBeFocused()

    await page.keyboard.press('Enter')
    await sheet(page).getByRole('button', { name: 'Remove' }).press('Enter')
    await expect(line(page, name, title)).toHaveCount(0)
  }
})

test('without a name nothing is added, and Esc with a name adds it', async ({ page }) => {
  await openDay(page, { empty: true })
  const plus = card(page, 'Supplements').getByRole('button', { name: 'New supplement' })
  await plus.click()
  await pick(page, 'Color', 'Green').click()
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(message(page)).toBeEmpty()

  await plus.click()
  await expect(pick(page, 'Color', 'White')).toBeChecked()
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill('Zinc')
  await page.keyboard.press('Escape')
  await expect(line(page, 'Supplements', 'Zinc')).toBeVisible()
  await expect.poll(async () => (await habits(page)).map(({ name }) => name)).toEqual(['Zinc'])
})

test('ideas only show while the name is empty, so nobody adds two at once', async ({ page }) => {
  await openDay(page, { empty: true })
  await card(page, 'Habits').getByRole('button', { name: 'New habit' }).click()
  const name = sheet(page).getByRole('textbox', { name: 'Name' })
  const idea = sheet(page).getByRole('button', { name: 'Add Gym' })
  await name.fill('Gy')
  await expect(idea).toBeHidden()
  await name.fill('')
  await idea.click()
  await expect(idea).toHaveAttribute('aria-pressed', 'true')
  await idea.click()
  await expect(idea).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => habits(page)).toEqual([])
  await idea.click()
  await sheet(page).getByRole('button', { name: 'Add', exact: true }).click()
  await expect(sheet(page)).toHaveCount(0)
  await expect.poll(async () => (await habits(page)).map((habit) => habit.name)).toEqual(['Gym'])
})

for (const { name, titles, plus } of [
  { name: 'Supplements', titles: ['Vitamin D', 'Omega-3'], plus: 'New supplement' },
  { name: 'Habits', titles: ['Read', 'Make the bed'], plus: 'New habit' },
  { name: 'People I love', titles: ['Call family', 'Message a friend'], plus: /^(Add|Your own)$/ },
] as const) {
  test(`${name}: after "Remove" with the keys, they go on from the button that adds one`, async ({ page }) => {
    await openDay(page, { empty: true })
    await add(page, name, ...titles)
    // The second time it was the last one.
    for (const title of titles) {
      await wordsOf(page, name, title).press('Enter')
      await sheet(page).getByRole('button', { name: 'Remove' }).press('Enter')
      await expect(line(page, name, title)).toHaveCount(0)
      await expect(sheet(page)).toHaveCount(0)
      await expect(card(page, name).getByRole('button', { name: plus })).toBeFocused()
    }
  })
}

test('quitting: after "Remove" with the keys, they go on from the button that adds one', async ({ page }) => {
  await openDay(page, { empty: true })
  await card(page, 'Quitting').getByRole('button', { name: 'Add Sugar-free' }).click()
  await card(page, 'Sugar-free').getByRole('button', { name: 'Add Smoke-free' }).click()
  for (const [title, next] of [
    ['Sugar-free', 'Smoke-free'],
    ['Smoke-free', 'Quitting'],
  ] as const) {
    await card(page, title).getByRole('button', { name: title, exact: true }).press('Enter')
    await sheet(page).getByRole('button', { name: 'Remove' }).press('Enter')
    await expect(sheet(page)).toHaveCount(0)
    await expect(card(page, next).getByRole('button', { name: 'Something new to quit' })).toBeFocused()
  }
})

test('leaving the page keeps a new one, and never twice', async ({ page }) => {
  await openDay(page, { empty: true })
  await card(page, 'Habits').getByRole('button', { name: 'New habit' }).click()
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill('Stretch')
  const hide = (value: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, value)
  await hide(true)
  await expect.poll(async () => (await habits(page)).map(({ name }) => name)).toEqual(['Stretch'])
  await hide(false)
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill('Stretch well')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await habits(page)).map(({ name }) => name)).toEqual(['Stretch well'])
})

test('the days before keep what was removed, and a past day can be filled in', async ({ page }) => {
  await openDay(page, { empty: true })
  await day(page, /^Wednesday, 8/).click()
  await add(page, 'Supplements', 'Vitamin D')
  await circle(page, 'Supplements', 'Vitamin D').click()
  await expect(card(page, 'Supplements')).toContainText('1 of 1 taken')

  await day(page, /^Friday, 10/).click()
  await expect(circle(page, 'Supplements', 'Vitamin D')).not.toBeChecked()
  await wordsOf(page, 'Supplements', 'Vitamin D').click()
  await sheet(page).getByRole('button', { name: 'Remove' }).click()
  await expect(line(page, 'Supplements', 'Vitamin D')).toHaveCount(0)
  await expect(rings(page)).not.toContainText('Habits')

  await day(page, /^Thursday, 9/).click()
  await circle(page, 'Supplements', 'Vitamin D').click()
  await expect(card(page, 'Supplements')).toContainText('1 of 1 taken')
  await day(page, /^Wednesday, 8/).click()
  await expect(circle(page, 'Supplements', 'Vitamin D')).toBeChecked()
  await expect.poll(async () => (await logs(page)).map((log) => log.day).toSorted()).toEqual(['2027-09-08', '2027-09-09'])
})

test('a day that has not come yet can not be ticked, and says so', async ({ page }) => {
  await openDay(page, { empty: true })
  await add(page, 'People I love', 'Call family')
  await day(page, /^Saturday, 11/).click()
  await circle(page, 'People I love', 'Call family').click()
  await expect(message(page)).toContainText('That day has not come yet.')
  await expect(circle(page, 'People I love', 'Call family')).not.toBeChecked()
  await page.waitForTimeout(200)
  expect(await logs(page)).toEqual([])
})

test('nobody can slip on a day that has not come yet', async ({ page }) => {
  await openDay(page, { empty: true })
  await add(page, 'Quitting', 'Sugar-free')
  await day(page, /^Saturday, 11/).click()
  const slipped = card(page, 'Sugar-free').getByRole('button', { name: 'I slipped that day' })
  await expect(slipped).toHaveAttribute('aria-disabled', 'true')
  await slipped.click({ force: true })
  await expect(message(page)).toContainText('That day has not come yet.')
  await expect(slipped).toBeVisible()
  await page.waitForTimeout(200)
  expect(await logs(page)).toEqual([])
})

test('five different lines ticked within a second all count', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1500 })
  await openDay(page, { empty: true })
  await add(page, 'Supplements', 'Vitamin D', 'Omega-3', 'Magnesium')
  await add(page, 'Habits', 'Make the bed')
  await add(page, 'People I love', 'Call family')
  await still(page)
  const all = [
    ['Supplements', 'Vitamin D'],
    ['Habits', 'Make the bed'],
    ['Supplements', 'Omega-3'],
    ['People I love', 'Call family'],
    ['Supplements', 'Magnesium'],
  ] as const
  const spots = await Promise.all(all.map(([name, title]) => spot(circle(page, name, title))))
  await clickFast(page, spots, 120)
  await expect(rings(page)).toContainText('5 of 5 done')
  await expect.poll(async () => (await logs(page)).length).toBe(5)
  // Two clicks on one line take it back.
  await clickFast(page, [spots[1]!, spots[1]!, spots[1]!], 80)
  await expect(rings(page)).toContainText('4 of 5 done')
})

test('a second tab follows, and the order never changes under the mouse', async ({ page, context }) => {
  await openDay(page, { empty: true })
  await add(page, 'Supplements', 'Vitamin D', 'Omega-3', 'Magnesium')
  const other = await context.newPage()
  await openDay(other)
  await expect.poll(() => names(other)).toEqual(['Vitamin D', 'Omega-3', 'Magnesium'])
  await circle(page, 'Supplements', 'Omega-3').click()
  await expect(circle(other, 'Supplements', 'Omega-3')).toBeChecked()

  // A sheet closes when another tab takes its supplement away.
  await wordsOf(page, 'Supplements', 'Vitamin D').click()
  await wordsOf(other, 'Supplements', 'Vitamin D').click()
  await sheet(other).getByRole('button', { name: 'Remove' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await circle(page, 'Supplements', 'Magnesium').hover()
  await undo(other)
  await expect.poll(() => names(page)).toEqual(['Omega-3', 'Magnesium', 'Vitamin D'])
  await page.mouse.move(2, 2)
  // The words had the keys, because the sheet gave them back.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur())
  await expect.poll(() => names(page)).toEqual(['Vitamin D', 'Omega-3', 'Magnesium'])
})

test('a suggestion stays under the mouse, and a second click takes it back', async ({ page }) => {
  await openDay(page, { empty: true })
  const read = card(page, 'Habits').getByRole('button', { name: 'Add Read' })
  const before = await read.boundingBox()
  await read.click()
  await expect(read).toHaveAttribute('aria-pressed', 'true')
  await expect(line(page, 'Habits', 'Read')).toBeVisible()
  expect((await read.boundingBox())!.x).toBe(before!.x)
  await read.click()
  await expect(read).toHaveAttribute('aria-pressed', 'false')
  await expect(line(page, 'Habits', 'Read')).toHaveCount(0)
  await expect.poll(() => habits(page)).toEqual([])
})

test('a habit that counts pages: a tick adds what is missing, and other logs can not be taken back here', async ({ page }) => {
  await openDay(page, { empty: true })
  await add(page, 'Habits', 'Read')
  const say = async (text: string) => {
    await field(page).fill(text)
    await page.keyboard.press('Enter')
  }
  await say('read 12 pages done')
  await expect(line(page, 'Habits', 'Read')).toContainText('12 of 20 pages')
  await circle(page, 'Habits', 'Read').click()
  await expect(line(page, 'Habits', 'Read')).toContainText('20 of 20 pages')
  await circle(page, 'Habits', 'Read').click()
  await expect(line(page, 'Habits', 'Read')).toContainText('12 of 20 pages')

  await say('read 30 pages done')
  await expect(circle(page, 'Habits', 'Read')).toBeChecked()
  await circle(page, 'Habits', 'Read').click()
  await expect(message(page)).toContainText('42 pages are logged. You can change that on the Reading card.')
  await expect(circle(page, 'Habits', 'Read')).toBeChecked()
})

test('sleep is not ticked but logged, so the click goes to its card', async ({ page }) => {
  await openDay(page, { empty: true })
  await card(page, 'Habits').getByRole('button', { name: 'New habit' }).click()
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill('Sleep enough')
  await pick(page, 'Done when', 'Sleep').click()
  await expect(sheet(page).getByRole('textbox', { name: 'How long' })).toHaveValue('7 h')
  await sheet(page).getByRole('button', { name: 'Longer' }).click()
  await page.keyboard.press('Escape')
  await expect(line(page, 'Habits', 'Sleep enough')).toContainText('7 h 15 min')
  await circle(page, 'Habits', 'Sleep enough').click()
  await expect(page.locator('[data-card="sleep"][data-lit]').or(message(page).getByText('That comes from the Sleep card.'))).toBeAttached()
  await expect(circle(page, 'Habits', 'Sleep enough')).not.toBeChecked()
})

test('times a week, some days and a time never go together', async ({ page }) => {
  await openDay(page, { empty: true })
  await add(page, 'Habits', 'Gym')
  await expect(line(page, 'Habits', 'Gym')).toContainText('0 of 3 this week')
  // There are three days left, so from today on every one of them is needed.
  await expect(rings(page)).toContainText('0 of 1 done')
  await wordsOf(page, 'Habits', 'Gym').click()
  await expect(sheet(page).getByRole('radiogroup', { name: 'Time' })).toHaveCount(0)
  await pick(page, 'How often', 'Every day').click()
  await pick(page, 'Time', 'At a time').click()
  await sheet(page).getByRole('textbox', { name: 'At' }).fill('18')
  await pick(page, 'How often', 'Some days').click()
  await expect(sheet(page).getByRole('textbox', { name: 'At' })).toHaveValue('18:00')
  await pick(page, 'How often', 'Times a week').click()
  await expect(sheet(page).getByRole('group', { name: 'Which days' })).toHaveCount(0)
  await expect(sheet(page).getByRole('textbox', { name: 'Times a week' })).toHaveValue('3')
  await sheet(page).getByRole('button', { name: 'Less often' }).click()
  await page.keyboard.press('Escape')
  await expect(line(page, 'Habits', 'Gym')).toContainText('0 of 2 this week')
  await expect.poll(async () => (await habits(page))[0]).toMatchObject({ times_per_week: 2, weekdays: null, at_min: null })
})

test('a streak shows from two days in a row on', async ({ page }) => {
  await openDay(page, { empty: true })
  await day(page, /^Wednesday, 8/).click()
  await add(page, 'Habits', 'Make the bed')
  const tick = circle(page, 'Habits', 'Make the bed')
  await tick.click()
  await expect(line(page, 'Habits', 'Make the bed')).not.toContainText('in a row')
  await day(page, /^Thursday, 9/).click()
  await tick.click()
  await expect(line(page, 'Habits', 'Make the bed')).toContainText('2days in a row')
  await day(page, /^Friday, 10/).click()
  // Today doesn't break it before it is over.
  await expect(line(page, 'Habits', 'Make the bed')).toContainText('2days in a row')
  await tick.click()
  await expect(line(page, 'Habits', 'Make the bed')).toContainText('3days in a row')
})

test('quitting: clean since, medals, a slip and back again', async ({ page }) => {
  await openDay(page, { empty: true })
  await add(page, 'Quitting', 'Sugar-free')
  const sugar = card(page, 'Sugar-free')
  await sugar.getByRole('button', { name: 'Sugar-free' }).click()
  await sheet(page).getByLabel('Clean since').fill('2027-08-29')
  await expect(sheet(page)).toContainText('12 days now')
  await page.keyboard.press('Escape')
  await expect(sugar.getByRole('img', { name: '12 days' })).toBeVisible()
  await expect(sugar).toContainText('days, next medal at 14')
  await expect(sugar).toContainText('Best run 12')
  await expect(sugar.locator('.quit-marks')).toHaveText('1d3d7d14d30d')
  // Staying away from something is not in the ring. It would be part full before the day has begun.
  await expect(rings(page)).not.toContainText('Habits')

  await sugar.getByRole('button', { name: 'I slipped today' }).click()
  await expect(message(page)).toContainText('Your best run of 11 days stays')
  await expect(sugar.getByRole('img', { name: '0 days' })).toBeVisible()
  await undo(page)
  await expect(sugar.getByRole('img', { name: '12 days' })).toBeVisible()
  await sugar.getByRole('button', { name: 'I slipped today' }).click()
  await sugar.getByRole('button', { name: 'Take it back' }).click()
  await expect(sugar.getByRole('img', { name: '12 days' })).toBeVisible()

  await day(page, /^Tuesday, 7/).click()
  await sugar.getByRole('button', { name: 'I slipped that day' }).click()
  await day(page, /^Friday, 10/).click()
  await expect(sugar.getByRole('img', { name: '3 days' })).toBeVisible()
  await expect(sugar).toContainText('Best run 8')
  await expect.poll(async () => (await logs(page)).length).toBe(1)
  await comeBack(page)
  await expect(sugar.getByRole('img', { name: '3 days' })).toBeVisible()
})

test('quitting with the keys only: add, clean since, slip, take it back, go to another one and remove', async ({ page }) => {
  await openDay(page, { empty: true })
  const press = async (...keys: string[]) => {
    for (const key of keys) await page.keyboard.press(key)
  }
  /** Goes on with Tab until this has the focus. */
  const tabTo = async (target: Locator, key = 'Tab') => {
    await expect(async () => {
      await page.keyboard.press(key)
      await expect(target).toBeFocused({ timeout: 20 })
    }).toPass({ intervals: [0] })
  }
  const quit = async () => (await habits(page)).map(({ name }) => name)

  const snacks = card(page, 'No late snacks')
  await tabTo(card(page, 'Quitting').getByRole('button', { name: 'Something new to quit' }))
  await press('Enter')
  await page.keyboard.type('No late snacks')
  await press('Enter')
  await expect(message(page)).toContainText('No late snacks added')
  await expect(snacks.getByRole('button', { name: 'Something new to quit' })).toBeFocused()
  await expect(snacks.getByRole('img', { name: '0 days' })).toBeVisible()

  await tabTo(snacks.getByRole('button', { name: 'No late snacks', exact: true }), 'Shift+Tab')
  await press('Enter')
  await tabTo(sheet(page).getByLabel('Clean since'))
  await page.keyboard.type('08292027')
  await expect(sheet(page)).toContainText('12 days now')
  await press('Escape')
  await expect(snacks.getByRole('button', { name: 'No late snacks', exact: true })).toBeFocused()
  await expect(snacks.getByRole('img', { name: '12 days' })).toBeVisible()

  const slipped = snacks.getByRole('button', { name: 'I slipped today' })
  const back = snacks.getByRole('button', { name: 'Take it back' })
  await tabTo(slipped)
  // Held for a moment, the key repeats by itself. That is still one slip.
  for (let i = 0; i < 4; i += 1) await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await expect(message(page)).toContainText('Your best run of 11 days stays')
  await expect(snacks.getByRole('img', { name: '0 days' })).toBeVisible()
  await expect(back).toBeFocused()
  await press('Space')
  await expect(slipped).toBeFocused()
  await expect(snacks.getByRole('img', { name: '12 days' })).toBeVisible()
  await press('Space')
  await expect(back).toBeFocused()
  await press('Control+z')
  await expect(slipped).toBeFocused()
  await press('Enter')
  await expect(back).toBeFocused()
  await expect.poll(async () => (await logs(page)).length).toBe(1)

  // The arrow keys go from one to the other.
  await tabTo(snacks.getByRole('button', { name: 'Something new to quit' }), 'Shift+Tab')
  await press('Enter')
  await page.keyboard.type('Smoke-free')
  await press('Enter')
  await expect(sheet(page)).toHaveCount(0)
  await tabTo(snacks.getByRole('radio', { name: 'No late snacks' }))
  await press('ArrowRight')
  const smoke = card(page, 'Smoke-free')
  await expect(smoke.getByRole('radio', { name: 'Smoke-free' })).toBeFocused()
  await expect(smoke.getByRole('button', { name: 'I slipped today' })).toBeVisible()

  await tabTo(smoke.getByRole('button', { name: 'Smoke-free', exact: true }), 'Shift+Tab')
  await press('Enter')
  await tabTo(sheet(page).getByRole('button', { name: 'Remove' }))
  await press('Enter')
  await expect(message(page)).toContainText('Smoke-free removed')
  await expect(snacks.getByRole('button', { name: 'Something new to quit' })).toBeFocused()
  await expect.poll(quit).toEqual(['No late snacks'])

  await comeBack(page)
  await expect(snacks.getByRole('img', { name: '0 days' })).toBeVisible()
  await expect(snacks).toContainText('Best run 11')
  await expect(back).toBeVisible()
})

test('a double click on "I slipped today" tells one slip, and one on "Take it back" takes it back', async ({ page }) => {
  await openDay(page, { empty: true })
  await add(page, 'Quitting', 'Sugar-free')
  const [slipped, back] = ['I slipped today', 'Take it back'].map((name) => card(page, 'Sugar-free').getByRole('button', { name }))
  await slipped!.dblclick()
  await expect(back!).toBeVisible()
  await expect.poll(async () => (await logs(page)).length).toBe(1)
  await back!.dblclick()
  await expect(slipped!).toBeVisible()
  await expect.poll(() => logs(page)).toEqual([])
})

test('with several things to quit, pills pick the one that shows', async ({ page }) => {
  await openDay(page, { empty: true })
  await add(page, 'Quitting', 'Sugar-free')
  await card(page, 'Sugar-free').getByRole('button', { name: 'Something new to quit' }).click()
  await page.keyboard.type('No late snacks')
  await page.keyboard.press('Enter')
  await card(page, 'Sugar-free').getByRole('radio', { name: 'No late snacks' }).click()
  await card(page, 'No late snacks').getByRole('button', { name: 'I slipped today' }).click()
  await card(page, 'No late snacks').getByRole('radio', { name: 'Sugar-free' }).click()
  await expect(card(page, 'Sugar-free').getByRole('button', { name: 'I slipped today' })).toBeVisible()
  await card(page, 'Sugar-free').getByRole('button', { name: 'Sugar-free', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Remove' }).click()
  await expect(card(page, 'No late snacks').getByRole('button', { name: 'Take it back' })).toBeVisible()
  await expect(page.getByRole('radiogroup', { name: 'Which one' })).toHaveCount(0)
})

test.describe('contrast', () => {
  test.describe.configure({ timeout: 40_000 })

  for (const { key: color, name } of COLORS) {
    test(`all words of the four cards and of the sheet can be read in ${name}`, async ({ page }) => {
      // High enough to have the whole page in one picture.
      await page.setViewportSize({ width: 1920, height: 2200 })
      await page.addInitScript((look) => localStorage.setItem('look', JSON.stringify(look)), { color, sound: false })
      const read = async (only?: Locator) => {
        await still(page)
        expect(await weakText(page, only)).toEqual([])
      }
      await openDay(page, { empty: true })
      await expect(page.locator('html')).toHaveAttribute('data-color', color)
      await read()

      await day(page, /^Thursday, 9/).click()
      await add(page, 'Supplements', 'Vitamin D', 'Omega-3')
      await add(page, 'Habits', 'Read', 'Make the bed')
      await add(page, 'People I love', 'Call family', 'Message a friend')
      await add(page, 'Quitting', 'Sugar-free')
      const tick = async () => {
        await circle(page, 'Supplements', 'Vitamin D').click()
        await circle(page, 'Habits', 'Make the bed').click()
        await circle(page, 'People I love', 'Call family').click()
      }
      await tick()
      await day(page, /^Friday, 10/).click()
      await tick()
      await page.mouse.move(2, 2)
      await expect(card(page, 'Habits')).toContainText('in a row')
      await expect(card(page, 'Sugar-free')).toContainText('Best run 1')
      await read()

      for (const button of ['New supplement', 'New habit']) {
        await page.getByRole('button', { name: button }).click()
        await read(sheet(page))
        await page.keyboard.press('Escape')
        await expect(sheet(page)).toHaveCount(0)
      }
    })
  }
})
