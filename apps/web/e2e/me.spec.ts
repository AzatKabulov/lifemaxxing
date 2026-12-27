import { readFile } from 'node:fs/promises'
import { BLANK, TABLES, type Row, type Table } from '@lifemaxxing/core'
import { expect, type Page } from '@playwright/test'
import { enter, goTo, step } from './checkin.ts'
import { dayList, field, message, openDay, sheet, undo } from './day.ts'
import { likeSafari, spot } from './hand.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, plugIn, unplug } from './twin.ts'

test.use({ timezoneId: 'UTC' })

async function openMe(page: Page, at = '13:10') {
  await page.clock.setFixedTime(new Date(`2027-09-10T${at}:00Z`))
  await page.goto('/me')
  await name(page).waitFor()
}

const name = (page: Page) => page.getByRole('textbox', { name: 'Name' })
const week = (page: Page, day: string) => page.getByRole('radiogroup', { name: 'Your week starts on' }).getByRole('radio', { name: day })
const clock = (page: Page) => page.getByRole('switch', { name: '24-hour clock' })
const start = (page: Page) => page.getByRole('textbox', { name: 'A new day starts at' })
const evening = (page: Page) => page.getByRole('textbox', { name: 'Evening check-in from' })
const color = (page: Page, name: string) => page.getByRole('radiogroup', { name: 'Color' }).getByRole('radio', { name })
const profile = async (page: Page) => (await onTwin(page, 'profiles'))[0]
const greeting = (page: Page) => page.getByRole('heading', { level: 1, name: /^Good/ })
const go = (page: Page, to: string) => page.getByRole('link', { name: to, exact: true }).click()

test('the name is kept when the field is left, and Today greets with it', async ({ page }) => {
  await openMe(page)
  await name(page).fill('  Robin   Example ')
  await expect(message(page)).toBeEmpty()
  await go(page, 'Today')
  await expect(greeting(page)).toHaveText('Good afternoon, Robin Example')
  await expect(message(page)).toContainText('Name changed')
  await undo(page)
  await expect(greeting(page)).toHaveText('Good afternoon')
})

test('Enter keeps the name too, and an empty field takes it away', async ({ page }) => {
  await openMe(page)
  await name(page).fill('Robin')
  await name(page).press('Enter')
  await expect(message(page)).toContainText('Name changed')
  await expect.poll(() => profile(page)).toMatchObject({ name: 'Robin' })
  await name(page).fill('')
  await name(page).blur()
  await expect.poll(() => profile(page)).toMatchObject({ name: '' })
  await go(page, 'Today')
  await expect(greeting(page)).toHaveText('Good afternoon')
})

test('with a name of usual length, the head of Today stays one row on a small laptop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openMe(page)
  await name(page).fill('Maximiliana')
  await go(page, 'Today')
  const title = (await greeting(page).boundingBox())!
  const colors = page.getByRole('main').last().getByRole('radiogroup', { name: 'Color' })
  expect((await colors.boundingBox())!.y).toBeLessThan(title.y + title.height)
})

test('a very long name breaks nothing', async ({ page }) => {
  await openMe(page)
  await name(page).fill('W'.repeat(120))
  await expect(name(page)).toHaveValue('W'.repeat(80))
  await go(page, 'Today')
  await expect(greeting(page)).toContainText('WWW')
  await expect(page.getByRole('main')).toHaveCount(1)
  for (const width of [1920, 1280, 1024, 390]) {
    await page.setViewportSize({ width, height: 850 })
    const wide = await page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth)
    expect(wide, `at ${width}`).toBe(0)
    const box = (await greeting(page).boundingBox())!
    expect(box.x + box.width, `at ${width}`).toBeLessThanOrEqual(width)
  }
})

test('the week starts on the picked day', async ({ page }) => {
  await openMe(page)
  await expect(week(page, 'Monday')).toBeChecked()
  await week(page, 'Sunday').click()
  await expect(message(page)).toContainText('Your week starts on Sunday now')
  await go(page, 'Today')
  const days = page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio')
  await expect(days.first()).toHaveAccessibleName(/^Sunday, 5/)
  await undo(page)
  await expect(days.first()).toHaveAccessibleName(/^Monday, 6/)
})

test('times are written with the picked clock everywhere', async ({ page }) => {
  await openMe(page)
  await expect(evening(page)).toHaveValue('21:00')
  await clock(page).click()
  await expect(message(page)).toContainText('Six in the evening is 6:00 pm now')
  await expect(evening(page)).toHaveValue('9:00 pm')
  await go(page, 'Today')
  await expect.poll(async () => (await dayList(page)).Afternoon?.[0]).toContain('2:00 pm Gym')
})

test('a day starts later: a log stays on its day, and before that time it is still yesterday', async ({ page }) => {
  await openMe(page, '05:10')
  const PLACED = ['logs', 'items', 'days', 'item_days', 'habits', 'metric_targets'] as const
  const placed = async () => Object.fromEntries(await Promise.all(PLACED.map(async (table) => [table, await onTwin(page, table)] as const)))
  const before = await placed()
  expect(before.logs!.length).toBeGreaterThan(100)
  expect(before.days!.length).toBeGreaterThan(14)
  await go(page, 'Today')
  await expect(greeting(page)).toHaveText('Good morning')
  const today = page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio', { name: /^Friday, 10/ })
  await expect(today).toBeChecked()
  await go(page, 'Me')
  await start(page).fill('6')
  await start(page).press('Enter')
  await expect(message(page)).toContainText('A new day starts at 06:00 now')
  await expect.poll(() => profile(page)).toMatchObject({ day_start: 360 })
  await go(page, 'Today')
  await expect(page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio', { name: /^Thursday, 9/ })).toBeChecked()
  // Long enough for the days to be sealed again, if one of them had changed.
  await page.waitForTimeout(1500)
  expect(await placed()).toEqual(before)
})

test('an early flight stays on the same morning', async ({ page }) => {
  await openDay(page)
  await field(page).fill('flight tomorrow 4:30am')
  await page.keyboard.press('Enter')
  await go(page, 'Me')
  await start(page).fill('5:00')
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('A new day starts at 05:00 now')
  const flight = async () => (await onTwin(page, 'items')).find((item) => 'title' in item && item.title === 'Flight')
  await expect.poll(flight).toMatchObject({ day: '2027-09-10', start_min: 270 })
  await undo(page)
  await expect.poll(flight).toMatchObject({ day: '2027-09-11', start_min: 270 })
  await expect(start(page)).toHaveValue('04:00')
})

test('holding "+" is one change with one Undo', async ({ page }) => {
  await openMe(page)
  const later = page.getByRole('button', { name: 'Evening check-in from, later' })
  await page.mouse.move(...(await spot(later)))
  await page.mouse.down()
  await expect(evening(page)).toHaveValue(/^2[23]/)
  await expect(message(page)).toBeEmpty()
  await page.mouse.up()
  await expect(message(page)).toContainText(`Evening check-in from ${await evening(page).inputValue()} on`)
  await undo(page)
  await expect(evening(page)).toHaveValue('21:00')
  await expect.poll(() => profile(page)).toMatchObject({ evening_at: 1260 })
})

test('from the field to "+" and on to "-" is one step with one Undo', async ({ page }) => {
  await openMe(page)
  const [later, earlier] = ['later', 'earlier'].map((way) => page.getByRole('button', { name: `Evening check-in from, ${way}` }))
  await evening(page).click()
  await page.keyboard.type('19:00')
  const press = async (button: typeof later) => {
    await page.mouse.move(...(await spot(button!)))
    await page.mouse.down()
    await page.mouse.up()
  }
  await press(later)
  await press(later)
  await press(earlier)
  await expect(evening(page)).toHaveValue('19:15')
  // Nothing was said in between.
  await expect(message(page)).toBeEmpty()
  await expect(message(page)).toContainText('Evening check-in from 19:15 on')
  await undo(page)
  await expect(evening(page)).toHaveValue('21:00')
  await expect.poll(() => profile(page)).toMatchObject({ evening_at: 1260 })
})

test('a time that makes no sense is not kept, also not its first half', async ({ page }) => {
  await openMe(page)
  await start(page).click()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('13:00', { delay: 30 })
  await page.waitForTimeout(900)
  await start(page).blur()
  await expect(page.getByText('A day starts between midnight and noon.')).toBeVisible()
  await expect(message(page)).toBeEmpty()
  await evening(page).fill('9')
  await evening(page).blur()
  await expect(page.getByText('The evening comes after noon.')).toBeVisible()
  expect(await profile(page)).toMatchObject({ day_start: 240, evening_at: 1260 })
  // Midnight and noon are the ends.
  await start(page).fill('0:00')
  await page.getByRole('button', { name: 'A new day starts at, earlier' }).click()
  await expect(start(page)).toHaveValue('00:00')
})

test('a pause while typing keeps no half time, and moves no line', async ({ page }) => {
  await openDay(page)
  await field(page).fill('flight tomorrow 4:30am')
  await page.keyboard.press('Enter')
  await go(page, 'Me')
  const items = await onTwin(page, 'items')
  await start(page).click()
  await page.keyboard.type('1')
  await page.waitForTimeout(1000)
  expect(await profile(page)).toMatchObject({ day_start: 240 })
  await page.keyboard.type('0:00')
  await page.waitForTimeout(1000)
  await expect(start(page)).toHaveValue('10:00')
  expect(await profile(page)).toMatchObject({ day_start: 240 })
  expect(await onTwin(page, 'items')).toEqual(items)
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('A new day starts at 10:00 now')
  await expect.poll(() => profile(page)).toMatchObject({ day_start: 600 })
})

test('a time that was given up in the middle leaves the old one as it is', async ({ page }) => {
  await openMe(page)
  await start(page).click()
  await page.keyboard.type('1')
  await page.waitForTimeout(1000)
  await page.keyboard.type('0:')
  await name(page).click()
  await expect(page.getByText('A day starts between midnight and noon.')).toBeVisible()
  await expect(message(page)).toBeEmpty()
  expect(await profile(page)).toMatchObject({ day_start: 240 })
})

test('typed text counts when the field is left', async ({ page }) => {
  await openMe(page)
  await start(page).click()
  await page.keyboard.type('6')
  await name(page).click()
  await expect(message(page)).toContainText('A new day starts at 06:00 now')
})

test('a click into a time marks it, so typing takes its place, in Safari too', async ({ page }) => {
  await likeSafari(page)
  await openMe(page)
  await start(page).click()
  await page.keyboard.type('6')
  await expect(start(page)).toHaveValue('6')
  // A second click goes to a place in it.
  await start(page).click()
  await page.keyboard.type(':30')
  await expect(start(page)).toHaveValue('6:30')
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('A new day starts at 06:30 now')
})

test('when the page is hidden, a whole time is kept and the beginning of one is not', async ({ page }) => {
  await openMe(page)
  const hide = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  await start(page).click()
  for (const half of ['1', '10', '100']) {
    await start(page).fill(half)
    await hide(true)
    await page.waitForTimeout(150)
    expect(await profile(page), half).toMatchObject({ day_start: 240 })
    await hide(false)
  }
  await start(page).fill('10:00')
  await hide(true)
  await expect.poll(() => profile(page)).toMatchObject({ day_start: 600 })
})

test('another window in between does not end the typing', async ({ page }) => {
  await openMe(page)
  await start(page).click()
  await page.keyboard.type('1')
  // This is all a page hears when only the window loses the keys: the field is still the active one.
  await start(page).evaluate((element) => element.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
  await page.waitForTimeout(1000)
  expect(await profile(page)).toMatchObject({ day_start: 240 })
  await expect(message(page)).toBeEmpty()
})

test('everything is still there after the local copy was deleted', async ({ page }) => {
  await openMe(page)
  await name(page).fill('Robin')
  await week(page, 'Saturday').click()
  await start(page).fill('5:30')
  await evening(page).fill('20:15')
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('Evening check-in from 20:15 on')
  await clock(page).click()
  await page.getByRole('switch', { name: 'Sounds' }).click()
  await page.getByRole('switch', { name: 'Less motion' }).click()
  await color(page, 'Dark red').click()
  const all = {
    name: 'Robin', week_start: 6, day_start: 330, evening_at: 1215, clock_24h: false, sound: false, less_motion: true, color: 'red',
  }
  await expect.poll(() => profile(page)).toMatchObject(all)
  await forgetCopy(page)
  await page.reload()
  await expect(name(page)).toHaveValue('Robin')
  await expect(week(page, 'Saturday')).toBeChecked()
  await expect(start(page)).toHaveValue('5:30 am')
  await expect(evening(page)).toHaveValue('8:15 pm')
  await expect(clock(page)).not.toBeChecked()
  await expect(page.getByRole('switch', { name: 'Sounds' })).not.toBeChecked()
  await expect(page.getByRole('switch', { name: 'Less motion' })).toBeChecked()
  await expect(color(page, 'Dark red')).toBeChecked()
  await expect(page.locator('html')).toHaveAttribute('data-color', 'red')
})

for (const width of [1920, 1100, 1099, 390]) {
  test(`nothing moves when the rows come, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await openMe(page)
    const switches = ['Sounds', 'Less motion'].map((label) => page.getByRole('switch', { name: label }))
    /** Where they stand in the page, without the moves of the first half second, and how high the page is. */
    const places = async () => {
      const [height, ...tops] = await Promise.all([
        page.locator('.page').evaluate((one) => one.scrollHeight),
        ...switches.map((one) =>
          one.evaluate((element) => {
            let top = 0
            for (let up = element as HTMLElement | null; up; up = up.offsetParent as HTMLElement | null) top += up.offsetTop
            return top
          }),
        ),
      ])
      return { height, tops }
    }
    // Without its own copy and without the server, the page has to wait for the rows.
    await unplug(page)
    await forgetCopy(page)
    await page.reload()
    await switches[0]!.waitFor()
    await page.evaluate(() => document.fonts.ready)
    await expect(name(page)).toHaveCount(0)
    const before = await places()
    // They work already, and nothing else can be clicked where the quiet glass is.
    await expect(page.getByRole('main').getByRole('button')).toHaveCount(0)
    await plugIn(page)
    await name(page).waitFor()
    const after = await places()
    for (const [i, top] of after.tops.entries()) expect(Math.abs(top - before.tops[i]!), `switch ${i}`).toBeLessThanOrEqual(1)
    expect(Math.abs(after.height - before.height), 'the whole page').toBeLessThanOrEqual(1)
  })
}

test('what was typed is kept when the page is loaded again right away', async ({ page }) => {
  await openMe(page)
  await name(page).fill('Robin')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.reload()
  await expect(name(page)).toHaveValue('Robin')
})

/** Without what only the server needs, and without everything that is empty. The file has nothing else in it. */
const tidy = (table: Table, row: object) => {
  const blank = BLANK[table] as unknown as Record<string, unknown>
  const says = Object.entries({ ...blank, ...row }).filter(([name, value]) => {
    if (name === 'user_id' || name === 'updated_at' || name === 'deleted_at' || value === null || value === '') return false
    return typeof value !== 'object' || Object.keys(value).length > 0
  })
  return Object.fromEntries(says)
}

const isRemoved = (row: Row) => 'deleted_at' in row && row.deleted_at !== null
const byId = (rows: object[]) => (rows as Row[]).toSorted((a, b) => (a.id < b.id ? -1 : 1))

test('the download has every row that is not removed, and the id of the owner is nowhere in it', async ({ page }) => {
  await openDay(page, { at: '21:30' })
  // Something of everything: a line and a habit that are taken back, a goal, a check-in and a line that moves on.
  await page.getByRole('checkbox', { name: 'Evening close', exact: true }).click()
  await field(page).fill('secret plan')
  await page.keyboard.press('Enter')
  await undo(page)
  await page.getByRole('region', { name: 'Habits' }).getByRole('button', { name: 'New habit' }).click()
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill('Secret habit')
  await page.keyboard.press('Escape')
  await expect(message(page).getByText('Secret habit added')).toBeVisible()
  await undo(page)
  await enter(page)
  await goTo(page, 'What about the rest?')
  await step(page).getByRole('button', { name: 'Tomorrow' }).first().click()
  await page.keyboard.press('Escape')
  await go(page, 'Me')
  await name(page).fill('Robin')
  const coming = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download my data' }).click()
  const file = await coming
  expect(file.suggestedFilename()).toBe('lifemaxxing-2027-09-10.json')
  const text = await readFile(await file.path(), 'utf8')
  const { tables } = JSON.parse(text) as { tables: Record<string, Row[]> }

  // The name was only just typed, and it is in it too.
  expect(tables.profiles).toMatchObject([{ name: 'Robin' }])
  await expect.poll(() => profile(page)).toMatchObject({ name: 'Robin' })
  expect(Object.keys(tables).toSorted()).toEqual(TABLES.filter((table) => table !== 'client_errors').toSorted())
  const removed = [...(await onTwin(page, 'items')), ...(await onTwin(page, 'habits'))].filter(isRemoved).map(({ id }) => id)
  expect(removed).toHaveLength(2)
  for (const table of Object.keys(tables) as Table[]) {
    // The tick of a habit is a metric that has the id of the habit in its key. It goes with the habit.
    const isOfRemoved = (row: Row) => 'key' in row && removed.some((id) => row.key === `habit:${id}`)
    const there = (await onTwin(page, table)).filter((row) => !isRemoved(row) && !isOfRemoved(row))
    expect(there.length, table).toBeGreaterThan(0)
    // Every field of every row, not only the ids.
    expect(byId(tables[table]!), table).toEqual(byId(there.map((row) => tidy(table, row))))
  }
  for (const id of removed) expect(text).not.toContain(id)
  expect(text).not.toContain((await profile(page))!.user_id)
  expect(text.toLowerCase()).not.toContain('secret')
})
