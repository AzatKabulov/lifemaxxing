import type { Item, Rows } from '@lifemaxxing/core'
import { expect, type Page } from '@playwright/test'
import { check, dayList, field, message, openDay, sheet, suggestion, undo, words } from './day.ts'
import { freeze } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { onTwin } from './twin.ts'

test.use({ timezoneId: 'UTC' })

const nextUp = (page: Page) => page.locator('.next')
const rings = (page: Page) => page.getByRole('region', { name: 'Rings' })
const day = (page: Page, name: RegExp) => page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio', { name })
const item = async (page: Page, title: string) => ((await onTwin(page, 'items')) as Item[]).findLast((one) => one.title === title)

const FRIDAY = {
  Anytime: ['any Read 20 pages'],
  Afternoon: ['14:00 Gym, flexible, 12:00 to 18:00', '16:30 Call Mum, fixed, 20 min'],
  Evening: ['22:30 Evening close, fixed, 5 min'],
}

test('the day stands in four parts, with what comes next, the rings and the score', async ({ page }) => {
  await openDay(page)
  await expect(page.getByText('Friday, 10 September')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Good afternoon')
  await expect(page.getByRole('img', { name: 'Day score 55 of 100' })).toBeVisible()
  expect(await dayList(page)).toEqual(FRIDAY)
  await expect(page.getByRole('region', { name: 'Morning' })).toContainText('All done')
  await expect(nextUp(page)).toContainText('Next up14:00 Gym, 60 min')
  await expect(rings(page).getByRole('listitem')).toHaveText(['Plan3 of 7 done43%', 'Water4 of 6 glasses67%', 'Habits5 of 9 done56%'])

  await page.getByRole('button', { name: 'Done (3)' }).click()
  expect((await dayList(page)).Done).toEqual(['07:00 Morning start *', '07:30 Vitamin D, Omega-3 *', '09:00 Deep work *'])
})

test('on a phone every ring has its words in one line', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDay(page)
  const lines = rings(page).locator('small')
  await expect(lines).toHaveText(['3 of 7 done', '4 of 6 glasses', '5 of 9 done'])
  for (const line of await lines.all()) expect((await line.boundingBox())!.height).toBeLessThan(30)
})

test('one tick, and everything that depends on it follows', async ({ page }) => {
  await openDay(page)
  await check(page, 'Gym').click()
  await expect(rings(page)).toContainText('4 of 7 done')
  await expect(page.getByRole('img', { name: 'Day score 60 of 100' })).toBeVisible()
  await expect(nextUp(page)).toContainText('16:30 Call Mum, 20 min')
  await expect.poll(async () => (await dayList(page)).Afternoon).toEqual(['16:30 Call Mum, fixed, 20 min'])
  await expect(page.getByRole('button', { name: 'Done (4)' })).toBeVisible()
  const logs = async () => ((await onTwin(page, 'logs')) as Rows['logs'][]).filter((log) => log.day === '2027-09-10' && log.source === 'item' && !log.deleted_at)
  await expect.poll(async () => (await logs()).map(({ value }) => value).toSorted((a, b) => a - b)).toEqual([60, 90])

  await page.keyboard.press('Control+z')
  await expect(message(page)).toContainText('Undone: Gym done')
  await expect(rings(page)).toContainText('3 of 7 done')
  expect(await dayList(page)).toEqual(FRIDAY)
  await expect.poll(async () => (await logs()).map(({ value }) => value)).toEqual([90])
})

test('"Done" of what comes next: a second click takes it back, and never ticks the thing after it', async ({ page }) => {
  await openDay(page)
  await still(page)
  const done = page.getByRole('button', { name: 'Gym done' })
  await done.dblclick()
  await expect(done).toHaveAttribute('aria-pressed', 'false')
  await page.waitForTimeout(500)
  expect(await dayList(page)).toEqual(FRIDAY)

  await done.click()
  await page.getByRole('button', { name: 'Call Mum done' }).click()
  await page.getByRole('button', { name: 'Evening close done' }).click()
  // It has no time, so it comes last.
  await expect(nextUp(page)).toContainText('Next upRead 20 pages, any time')
  await page.getByRole('button', { name: 'Read 20 pages done' }).click()
  await expect(nextUp(page)).toHaveText('All done for today.')
  await expect(rings(page)).toContainText('7 of 7 done')
})

test('everything that is done makes a soft sound, and nothing does with sounds off', async ({ page }) => {
  await page.addInitScript(() => {
    const seen = { sounds: 0 }
    // oxlint-disable-next-line typescript/unbound-method -- it is called with its owner below
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...when) {
      seen.sounds += 1
      start.apply(this, when)
    }
    Object.assign(window, { seen })
  })
  const sounds = () => page.evaluate(() => (window as unknown as { seen: { sounds: number } }).seen.sounds)
  const task = page.getByRole('region', { name: 'Quick tasks' }).getByRole('button', { name: /^Done/ })
  await openDay(page)
  await check(page, 'Read 20 pages').click()
  await nextUp(page).getByRole('button', { name: 'Done' }).click()
  await task.click()
  expect(await sounds()).toBe(3)

  await page.getByRole('link', { name: 'Me', exact: true }).click()
  await page.getByRole('switch', { name: 'Sounds' }).click()
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await task.click()
  await check(page, 'Call Mum').click()
  await expect(rings(page)).toContainText('8 of 9 done')
  expect(await sounds()).toBe(3)
})

test('a ticked line waits before it folds away, also when another one is ticked right after it', async ({ page }) => {
  await openDay(page)
  await freeze(page)
  await check(page, 'Read 20 pages').click()
  await page.clock.runFor(200)
  await check(page, 'Gym').click()
  const [gym, call] = FRIDAY.Afternoon
  await expect.poll(() => dayList(page)).toEqual({ ...FRIDAY, Anytime: ['any Read 20 pages *'], Afternoon: [`${gym} *`, call] })
  await page.clock.runFor(400)
  await expect.poll(() => dayList(page)).toEqual({ Afternoon: [call], Evening: FRIDAY.Evening })
})

test('nothing around the list moves while lines are ticked, one by one', async ({ page }) => {
  await openDay(page)
  // Now the list is higher than the cards beside it.
  await field(page).fill('milk\neggs\nbread\nrice\napples')
  await page.keyboard.press('Enter')
  await expect(message(page).getByRole('button', { name: 'Undo' })).toBeVisible()
  await still(page)
  const places = () =>
    page.locator('.card, .fold svg').evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())))
  const before = await places()
  for (const title of ['Gym', 'Milk', 'Read 20 pages', 'Eggs', 'Call Mum']) {
    await check(page, title).click()
    await page.waitForTimeout(700)
    expect(await places(), `after ${title}`).toEqual(before)
  }
})

for (const [width, height] of [[1920, 950], [1440, 900], [1280, 720], [1024, 1366], [900, 700], [390, 844]] as const)
  for (const place of ['top', 'end'] as const)
    test(`a tap on a card that adds the first line moves no card, ${width} wide, at the ${place}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await openDay(page, { empty: true })
      const quick = page.getByRole('region', { name: 'Quick tasks' })
      // "Walk" is one of the suggestions too, and it goes away there when it is done.
      for (const title of ['Walk', 'Buy milk', 'Call the bank']) {
        await quick.getByRole('button', { name: 'New quick task' }).click()
        await quick.getByRole('textbox').fill(title)
        await page.keyboard.press('Enter')
        await page.keyboard.press('Escape')
      }
      await page.locator('.page').evaluate((all, isEnd) => all.scrollTo(0, isEnd ? all.scrollHeight : 0), place === 'end')
      const done = quick.getByRole('button', { name: /^Done/ })
      await done.scrollIntoViewIfNeeded()
      await still(page)
      const cards = () => page.locator('.card-grid > *').evaluateAll((all) => all.map((one) => one.getBoundingClientRect().top))
      const before = await cards()
      expect(before.length).toBeGreaterThan(2)
      await done.click()
      await expect(page.getByRole('region', { name: 'Rings' })).toContainText('1 of 1 done')
      await expect(suggestion(page, 'Walk')).toHaveCount(0)
      await page.waitForTimeout(700)
      // The browser scrolls by whole pixels.
      const moved = (await cards()).map((top, i) => Math.round(top - before[i]!)).filter((by) => Math.abs(by) > 1)
      expect(moved).toEqual([])
    })

test('the list is as high as before when many lines came and went', async ({ page }) => {
  await openDay(page)
  await still(page)
  const height = async () => (await page.getByRole('region', { name: 'Day list' }).boundingBox())!.height
  const before = await height()
  await field(page).fill('milk\neggs\nbread\nrice\napples')
  await expect(page.locator('.meant p')).toHaveCount(5)
  await page.keyboard.press('Enter')
  await expect.poll(height).toBeGreaterThan(before + 100)
  await undo(page)
  await expect.poll(height).toBe(before)

  // On a narrow window the lines stand below each other. Back on a wide one there is no gap left.
  await page.setViewportSize({ width: 390, height: 850 })
  await expect.poll(height).toBeGreaterThan(before)
  await page.setViewportSize({ width: 1920, height: 950 })
  await expect.poll(height).toBe(before)
})

test('the keys go through the list, which is one stop for Tab', async ({ page }) => {
  await openDay(page)
  await check(page, 'Read 20 pages').focus()
  await page.keyboard.press('End')
  await expect(check(page, 'Evening close')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(check(page, 'Evening close')).toBeFocused()
  await page.keyboard.press('Home')
  await expect(check(page, 'Read 20 pages')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(check(page, 'Gym')).toBeFocused()

  const fold = page.getByRole('button', { name: 'Done (3)' })
  await page.keyboard.press('Tab')
  await expect(fold).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(check(page, 'Gym')).toBeFocused()

  // Holding a key down is not many times the same.
  await page.keyboard.down('Delete')
  await page.keyboard.down('Delete')
  await page.keyboard.down('Delete')
  await page.keyboard.up('Delete')
  await expect(check(page, 'Call Mum')).toBeFocused()
  expect(await dayList(page)).toEqual({ ...FRIDAY, Afternoon: ['16:30 Call Mum, fixed, 20 min'] })
  await page.keyboard.press('Control+z')
  expect(await dayList(page)).toEqual(FRIDAY)

  // What is done can be reached too, and taken back.
  await fold.click()
  await check(page, 'Vitamin D, Omega-3').focus()
  await page.keyboard.press('Control+ArrowDown')
  await page.keyboard.press('Control+ArrowRight')
  await expect(message(page)).not.toContainText('Vitamin')
  await page.keyboard.press('Space')
  await expect(page.getByRole('region', { name: 'Morning' }).getByRole('checkbox', { name: 'Vitamin D, Omega-3' })).toBeFocused()
})

test('when a line is removed, the focus goes to the one that takes its place', async ({ page }) => {
  await openDay(page)
  // In the sheet too
  await check(page, 'Gym').focus()
  await page.keyboard.press('Enter')
  await sheet(page).getByRole('button', { name: 'Remove' }).press('Enter')
  await expect(sheet(page)).toHaveCount(0)
  await expect(check(page, 'Call Mum')).toBeFocused()

  await page.getByRole('button', { name: 'Done (3)' }).click()
  await check(page, 'Morning start').focus()
  await page.keyboard.press('Delete')
  await expect(check(page, 'Vitamin D, Omega-3')).toBeFocused()
  // That one is a habit and stays. The last line goes to the one before it.
  await check(page, 'Deep work').focus()
  await page.keyboard.press('Delete')
  await expect(check(page, 'Vitamin D, Omega-3')).toBeFocused()
})

test('the list never takes the focus by itself', async ({ page }) => {
  await openDay(page)
  await check(page, 'Gym').click()
  const nobody = () => page.evaluate(() => document.activeElement === document.body)
  // The empty part of the menu
  await page.mouse.click(150, 700)
  expect(await nobody()).toBe(true)
  await page.keyboard.press('Control+z')
  await expect(message(page)).toContainText('Undone: Gym done')
  expect(await nobody()).toBe(true)
})

test('the arrow keys go from day to day, also into the next week', async ({ page }) => {
  await openDay(page)
  await day(page, /^Friday, 10 September, today/).focus()
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowRight']) await page.keyboard.press(key)
  await expect(page).toHaveURL('/?day=2027-09-13')
  await expect(day(page, /^Monday, 13/)).toBeFocused()
  await expect(day(page, /^Monday, 13/)).toBeChecked()
})

test('typing shows what it means, and Enter does all of it as one step', async ({ page }) => {
  await openDay(page)
  await field(page).pressSequentially('gym to 6pm, call the bank 20 min, 2 glasses')
  const meant = page.locator('.meant p')
  await expect(meant).toHaveText(['Gym moves to today 18:00', 'Call the bank, today, 20 min', 'Water, 2 glasses'])
  // The suggestions make room for it.
  await expect(suggestion(page, 'Walk')).toBeHidden()
  expect(await dayList(page)).toEqual(FRIDAY)

  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('3 things written down')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).toHaveValue('')
  await expect(rings(page).getByRole('listitem')).toHaveText(['Plan3 of 8 done38%', 'Water6 of 6 glasses100%', 'Habits5 of 9 done56%'])
  expect(await dayList(page)).toEqual({
    Anytime: ['any Read 20 pages', 'any Call the bank, 20 min'],
    Afternoon: ['16:30 Call Mum, fixed, 20 min'],
    // It would end after its window, so it is fixed now.
    Evening: ['18:00 Gym, fixed, 60 min', '22:30 Evening close, fixed, 5 min'],
  })

  await undo(page)
  await expect(rings(page).getByRole('listitem')).toHaveText(['Plan3 of 7 done43%', 'Water4 of 6 glasses67%', 'Habits5 of 9 done56%'])
  expect(await dayList(page)).toEqual(FRIDAY)
})

test('what is not clear stays in the field, with one sentence', async ({ page }) => {
  await openDay(page)
  await field(page).fill('move swimming to 6pm')
  await page.keyboard.press('Enter')
  await expect(page.getByText('There is no "swimming" on this day.')).toBeVisible()
  await expect(field(page)).toHaveValue('move swimming to 6pm')
  await expect(message(page)).toBeEmpty()

  await field(page).fill('gym to 14:00')
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('It is like that already.')
  await expect(field(page)).toHaveValue('')
  expect(await dayList(page)).toEqual(FRIDAY)
})

test('the button sends too, and you can go on typing', async ({ page }) => {
  await openDay(page)
  await field(page).fill('buy bread')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(field(page)).toHaveValue('')
  await page.keyboard.type('walk')
  await expect(field(page)).toHaveValue('walk')
  expect(await dayList(page)).toMatchObject({ Anytime: ['any Read 20 pages', 'any Buy bread'] })
})

test('a suggestion is added with one click and taken back with the next, and the others wait in their places', async ({ page }) => {
  await openDay(page)
  await still(page)
  const names = ['Walk', 'Meditate', 'Cook dinner', 'Plan tomorrow']
  const places = async () => {
    const boxes = []
    for (const name of names) boxes.push(await suggestion(page, name).boundingBox())
    return boxes
  }
  const before = await places()
  await suggestion(page, 'Walk').click()
  await suggestion(page, 'Cook dinner').click()
  await expect(suggestion(page, 'Walk')).toHaveAttribute('aria-pressed', 'true')
  // As long as the mouse is on them they wait.
  await page.waitForTimeout(600)
  expect(await places()).toEqual(before)
  expect(await dayList(page)).toMatchObject({
    Anytime: ['any Read 20 pages', 'any Walk, 30 min'],
    Evening: ['18:30 Cook dinner, fixed, 45 min', '22:30 Evening close, fixed, 5 min'],
  })

  await suggestion(page, 'Walk').click()
  await expect(suggestion(page, 'Walk')).toHaveAttribute('aria-pressed', 'false')
  expect(await dayList(page)).toMatchObject({ Anytime: ['any Read 20 pages'] })
  expect(await places()).toEqual(before)

  await suggestion(page, 'Meditate').click()
  await page.keyboard.press('Control+z')
  await expect(message(page)).toContainText('Undone: Meditate added')
  await expect(suggestion(page, 'Meditate')).toHaveAttribute('aria-pressed', 'false')

  await nextUp(page).hover()
  await expect(suggestion(page, 'Cook dinner')).toHaveCount(0)
  await expect(suggestion(page, 'Walk')).toBeVisible()
})

test('the sheet changes everything about a line, as one step', async ({ page }) => {
  await openDay(page)
  await words(page, 'Gym').click()
  await sheet(page).getByLabel('What').fill('Swim')
  await sheet(page).getByRole('radio', { name: 'Fixed' }).click()
  await sheet(page).getByLabel('Time', { exact: true }).fill('7:30 pm')
  await sheet(page).getByRole('button', { name: 'Shorter' }).click()
  await sheet(page).getByRole('radio', { name: /^Saturday, 11/ }).click()
  await sheet(page).getByRole('radio', { name: 'Joy' }).click()
  await expect(sheet(page).getByText('Ticking it counts 45 min workout.')).toBeVisible()
  await sheet(page).getByRole('radio', { name: 'Calm' }).click()
  await expect(sheet(page).getByText('Ticking it counts 45 min calm.')).toBeVisible()
  await sheet(page).getByLabel('Note').fill('With the new goggles')
  expect(await item(page, 'Swim')).toBeUndefined()

  await sheet(page).getByRole('button', { name: 'OK' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await expect(message(page)).toContainText('Swim moved to tomorrow')
  expect(await dayList(page)).toMatchObject({ Afternoon: ['16:30 Call Mum, fixed, 20 min'] })
  await day(page, /^Saturday, 11/).click()
  expect(await dayList(page)).toEqual({ Morning: ['07:30 Vitamin D, Omega-3, fixed'], Evening: ['19:30 Swim, fixed, 45 min'] })
  await expect.poll(() => item(page, 'Swim')).toMatchObject({ day: '2027-09-11', start_min: 1170, length_min: 45, note: 'With the new goggles' })

  await undo(page)
  await page.getByRole('button', { name: 'Back to today' }).click()
  expect(await dayList(page)).toEqual(FRIDAY)
})

test('every field of the sheet has room for its words, also on a small phone', async ({ page }) => {
  for (const width of [1920, 1280, 390, 360]) {
    await page.setViewportSize({ width, height: 844 })
    await openDay(page)
    await words(page, 'Gym').click()
    for (let i = 0; i < 2; i += 1) await sheet(page).getByRole('button', { name: 'Longer' }).click()
    const cut = await sheet(page)
      .locator('input')
      .evaluateAll((all) => (all as HTMLInputElement[]).filter((one) => one.scrollWidth > one.clientWidth).map(({ value }) => value))
    expect(cut, `at ${width}`).toEqual([])
  }
})

test('the sheet keeps what was changed, however it is closed', async ({ page }) => {
  await openDay(page)
  const ways: [string, () => Promise<void>][] = [
    ['75 min', () => sheet(page).getByRole('button', { name: 'OK' }).click()],
    ['90 min', () => page.keyboard.press('Escape')],
    ['105 min', () => sheet(page).getByRole('button', { name: 'Close' }).click()],
    ['2 h', () => page.mouse.click(300, 600)],
    ['2 h 15 min', () => sheet(page).getByLabel('What').press('Enter')],
  ]
  for (const [length, close] of ways) {
    await words(page, 'Gym').click()
    await sheet(page).getByRole('button', { name: 'Longer' }).click()
    await expect(sheet(page).getByLabel('Length')).toHaveValue(length)
    await close()
    await expect(sheet(page)).toHaveCount(0)
    await expect(nextUp(page)).toContainText(`14:00 Gym, ${length}`)
  }
})

test('picking another timing and going back brings the old times back', async ({ page }) => {
  await openDay(page)
  await words(page, 'Gym').click()
  await sheet(page).getByLabel('From', { exact: true }).fill('13:30')
  await page.keyboard.press('Escape')
  await words(page, 'Gym').click()
  await sheet(page).getByRole('radio', { name: 'Anytime' }).click()
  await expect(sheet(page).getByLabel('From', { exact: true })).toHaveCount(0)
  await sheet(page).getByRole('radio', { name: 'Flexible' }).click()
  await expect(sheet(page).getByLabel('From', { exact: true })).toHaveValue('13:30')
  await expect(sheet(page).getByText('Planned at 14:00')).toBeVisible()
})

test('the sheet begins fresh every time', async ({ page }) => {
  await openDay(page)
  await words(page, 'Gym').click()
  await sheet(page).getByRole('button', { name: 'Longer' }).click()
  await page.keyboard.press('Escape')
  await expect(nextUp(page)).toContainText('14:00 Gym, 75 min')
  await page.keyboard.press('Control+z')
  await expect(nextUp(page)).toContainText('14:00 Gym, 60 min')

  await words(page, 'Gym').click()
  await expect(sheet(page).getByLabel('Length')).toHaveValue('60 min')
})

test('a line can count something else', async ({ page }) => {
  await openDay(page)
  await words(page, 'Call Mum').click()
  await expect(sheet(page).getByText('Ticking it counts')).toHaveCount(0)
  await sheet(page).getByRole('radio', { name: 'Pages' }).click()
  await sheet(page).getByRole('button', { name: 'More pages' }).click()
  await expect(sheet(page).getByText('Ticking it counts 21 pages.')).toBeVisible()
  await page.keyboard.press('Escape')
  await check(page, 'Call Mum').click()
  const values = async () => ((await onTwin(page, 'logs')) as Rows['logs'][]).filter((log) => log.day === '2027-09-10').map(({ value }) => value)
  await expect.poll(values).toContain(21)
})

test('leaving with an open sheet keeps what was changed', async ({ page }) => {
  await openDay(page)
  await words(page, 'Gym').click()
  await sheet(page).getByRole('button', { name: 'Longer' }).click()
  // The laptop is closed, or another tab is opened.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => item(page, 'Gym')).toMatchObject({ length_min: 75 })
  await expect(message(page)).toBeEmpty()
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
  })

  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Me', exact: true }).click()
  await page.goBack()
  await words(page, 'Gym').click()
  await sheet(page).getByRole('button', { name: 'Longer' }).click()
  await page.goForward()
  await expect(page).toHaveURL('/me')
  await expect.poll(() => item(page, 'Gym')).toMatchObject({ length_min: 90 })
})

test('a line that another tab takes away closes its sheet for good', async ({ page, context }) => {
  await openDay(page)
  await words(page, 'Gym').click()
  await expect(sheet(page)).toBeVisible()
  const other = await context.newPage()
  await openDay(other)
  await words(other, 'Gym').click()
  await sheet(other).getByRole('button', { name: 'Remove' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await undo(other)
  await expect(check(page, 'Gym')).toBeVisible()
  await expect(sheet(page)).toHaveCount(0)
})

test('a time that is not clear is said in the sheet, and never saved', async ({ page }) => {
  await openDay(page)
  await words(page, 'Call Mum').click()
  const time = sheet(page).getByLabel('Time', { exact: true })
  await time.fill('half')
  await time.press('Enter')
  await expect(sheet(page).getByText('That is not a time. Try 7:30')).toBeVisible()
  await expect(time).toBeFocused()
  await sheet(page).getByRole('button', { name: 'OK' }).click()
  await expect(time).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  expect(await dayList(page)).toEqual(FRIDAY)
})

test('a line can be removed, and comes back with Undo', async ({ page }) => {
  await openDay(page)
  await words(page, 'Gym').click()
  await sheet(page).getByRole('button', { name: 'Remove' }).click()
  await expect(message(page)).toContainText('Gym removed')
  expect(await dayList(page)).toMatchObject({ Afternoon: ['16:30 Call Mum, fixed, 20 min'] })
  await undo(page)
  await expect.poll(() => dayList(page)).toEqual(FRIDAY)
})

test('Undo in a message takes back what it says, not what came after it', async ({ page }) => {
  await openDay(page)
  await check(page, 'Gym').focus()
  await page.keyboard.press('Delete')
  await expect(message(page)).toContainText('Gym removed')
  // A tick says nothing, so the message stays.
  await check(page, 'Call Mum').click()
  await expect(page.getByRole('button', { name: 'Done (4)' })).toBeVisible()
  await undo(page)
  await expect.poll(() => dayList(page)).toMatchObject({ Afternoon: ['14:00 Gym, flexible, 12:00 to 18:00'] })
  await expect(page.getByRole('button', { name: 'Done (4)' })).toBeVisible()
})

test('every day has its own address', async ({ page }) => {
  await openDay(page)
  await day(page, /^Thursday, 9/).click()
  await expect(page).toHaveURL('/?day=2027-09-09')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Yesterday')
  await expect(nextUp(page)).toHaveCount(0)
  // A day that is over shows what was done, and what was left open.
  expect(await dayList(page)).toEqual({
    Anytime: ['any Send the parcel'],
    Done: ['07:30 Vitamin D, Omega-3 *', '09:00 Deep work *', 'any Read 20 pages *', '12:30 Walk *'],
  })

  await page.getByRole('button', { name: 'Week after' }).click()
  await expect(page).toHaveURL('/?day=2027-09-16')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Thursday')
  await expect(page.getByText('Nothing planned yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Plan my day' }).click()
  await expect(field(page)).toBeFocused()

  await page.reload()
  await expect(page.getByText('Thursday, 16 September')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Yesterday')
  await page.getByRole('button', { name: 'Back to today' }).click()
  await expect(page).toHaveURL('/')
  expect(await dayList(page)).toEqual(FRIDAY)

  await page.goto('/?day=2028-01-01')
  await expect(page.getByText('Saturday, 1 January 2028')).toBeVisible()
  for (const nonsense of ['nonsense', '2027-02-30', '5', '']) {
    await page.goto(`/?day=${nonsense}`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Good afternoon')
  }
})

test('a day keeps its place while its page fades away', async ({ page }) => {
  await openDay(page, { path: '/?day=2027-09-09' })
  const film = await page.context().newCDPSession(page)
  await film.send('Animation.enable')
  await film.send('Animation.setPlaybackRate', { playbackRate: 0.05 })
  await page.getByRole('link', { name: 'My week' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(['Yesterday', 'My week'])
})

test('the page turns to the new day at four in the morning', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-09-11T03:58:00Z') })
  await page.goto('/')
  await expect(page.getByText('Friday, 10 September')).toBeVisible()
  await page.clock.runFor('02:30')
  await expect(page.getByText('Saturday, 11 September')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Good morning')
  await expect(page.getByText('Nothing planned yet.')).toBeVisible()
})
