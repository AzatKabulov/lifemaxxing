import { COLORS } from '@lifemaxxing/core'
import { expect, type Page } from '@playwright/test'
import { goTo, layer } from './checkin.ts'
import { weakText } from './contrast.ts'
import { check, message, sheet, undo } from './day.ts'
import { carry, clickFast, spot } from './hand.ts'
import { still } from './still.ts'
import { listed, lists, openTasks, pill, planDay, row } from './tasks.ts'
import { test } from './test.ts'
import { onTwin } from './twin.ts'

test.use({ timezoneId: 'UTC' })

const INBOX = ['Buy milk', 'Water the plants, 10 min', 'Sort the photos, 1 of 3 steps']
const newTask = (page: Page) => page.getByRole('textbox', { name: 'New task' })
const add = async (page: Page, text: string) => {
  await newTask(page).fill(text)
  await page.keyboard.press('Enter')
}

test('every task is in the list where it belongs, and the list stands in the address', async ({ page }) => {
  await openTasks(page)
  expect(await listed(page)).toEqual(INBOX)
  await pill(page, 'Today').click()
  await expect(page).toHaveURL('/tasks?list=today')
  await expect
    .poll(() => listed(page))
    .toEqual(['Due', 'Return the library books, was due yesterday', 'Today', 'Gym, 14:00, 60 min', 'Left over', 'Fix the bike, Wed 8 Sep'])
  await pill(page, 'Coming up').click()
  await expect.poll(() => listed(page)).toEqual(['Mon 13 Sep', 'Dentist, 10:00, 30 min', 'Tue 14 Sep', 'Send the tax form, due'])
  await pill(page, 'Done').click()
  await expect
    .poll(() => listed(page))
    .toEqual(['Today', 'Deep work *', 'Wed 8 Sep', 'Buy the paint, Paint the kitchen *', 'Tue 7 Sep', 'Pick a color, Paint the kitchen *'])

  await page.goBack()
  await expect(pill(page, 'Coming up')).toBeChecked()
  await page.reload()
  await expect(pill(page, 'Coming up')).toBeChecked()
  await page.goto('/tasks?list=nonsense')
  await expect(pill(page, 'Inbox')).toBeChecked()
})

test('what is typed says first how it is understood, and goes into its list', async ({ page }) => {
  await openTasks(page)
  await newTask(page).fill('call the bank tomorrow 10:00')
  await expect(page.locator('.task-add p')).toHaveText('Call the bank, tomorrow 10:00')
  await page.keyboard.press('Enter')
  await expect(newTask(page)).toHaveValue('')
  await expect(newTask(page)).toBeFocused()
  await expect(message(page)).toContainText('Call the bank, tomorrow 10:00')
  expect(await listed(page)).toEqual(INBOX)

  await add(page, 'Stamps')
  await expect.poll(() => listed(page)).toEqual([...INBOX, 'Stamps'])
  await undo(page)
  await expect.poll(() => listed(page)).toEqual(INBOX)

  await pill(page, 'Coming up').click()
  await expect.poll(() => listed(page)).toContain('Call the bank, 10:00')
  // In "Today" a task without a day is for today.
  await pill(page, 'Today').click()
  await add(page, 'Stamps')
  await expect.poll(() => listed(page)).toContain('Stamps')
  await pill(page, 'Coming up').click()
  await add(page, 'Taxes by Friday')
  await expect.poll(async () => (await listed(page)).slice(-2)).toEqual(['Fri 17 Sep', 'Taxes, due'])
})

test('a tick stays for a moment and then goes to Done, and a second click takes it back', async ({ page }) => {
  await openTasks(page, { path: '/tasks?list=today' })
  await still(page)
  const circle = await spot(check(page, 'Fix the bike'))
  await clickFast(page, [circle], 40)
  await expect(check(page, 'Fix the bike')).toBeChecked()
  await clickFast(page, [circle], 40)
  await expect(check(page, 'Fix the bike')).not.toBeChecked()
  // It is a left over one again, from the same day.
  await expect.poll(async () => (await listed(page)).slice(-2)).toEqual(['Left over', 'Fix the bike, Wed 8 Sep'])

  await check(page, 'Fix the bike').click()
  await expect(check(page, 'Fix the bike')).toHaveCount(0)
  await pill(page, 'Done').click()
  await expect.poll(async () => (await listed(page)).slice(0, 3)).toEqual(['Today', 'Fix the bike *', 'Deep work *'])
  await check(page, 'Fix the bike').click()
  await pill(page, 'Today').click()
  await expect(check(page, 'Fix the bike')).not.toBeChecked()
})

test('a task is dragged onto a day', async ({ page }) => {
  await openTasks(page)
  await still(page)
  await carry(page, await spot(row(page, 'Water the plants'), 0.3), await spot(planDay(page, '2027-09-15')))
  await expect(planDay(page, '2027-09-15')).toHaveAttribute('data-over', '')
  await page.mouse.up()
  await expect(message(page)).toContainText('Water the plants moved to Wed 15 Sep')
  await expect(page.locator('.in-hand')).toHaveCount(0)
  await expect(planDay(page, '2027-09-15')).toHaveAccessibleName('Wednesday, 15 September, 1 to do')
  expect(await listed(page)).toEqual(['Buy milk', 'Sort the photos, 1 of 3 steps'])
  await undo(page)
  await expect.poll(() => listed(page)).toEqual(INBOX)
})

test('a drag that ends nowhere, or with Esc, changes nothing', async ({ page }) => {
  await openTasks(page)
  await still(page)
  const from = await spot(row(page, 'Water the plants'), 0.3)
  await carry(page, from, await spot(planDay(page, '2027-09-15')))
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('.in-hand')).toHaveCount(0)
  // The days that are over take nothing.
  await carry(page, from, await spot(page.locator('.board-days > span').first()))
  await expect(page.locator('.in-hand')).toBeVisible()
  await expect(page.locator('[data-over]')).toHaveCount(0)
  await page.mouse.up()
  await expect(page.locator('.in-hand')).toHaveCount(0)
  expect(await listed(page)).toEqual(INBOX)
  await expect(message(page)).toBeEmpty()
  await expect(sheet(page)).toHaveCount(0)
})

test('a click on a day opens it on Today', async ({ page }) => {
  await openTasks(page)
  await planDay(page, '2027-09-13').click()
  await expect(page).toHaveURL('/?day=2027-09-13')
})

test('the keys walk through the list, tick, open, move and remove', async ({ page }) => {
  await openTasks(page)
  await check(page, 'Buy milk').focus()
  await page.keyboard.press('ArrowDown')
  await expect(check(page, 'Water the plants')).toBeFocused()
  await page.keyboard.press('End')
  await expect(check(page, 'Sort the photos')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(sheet(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(check(page, 'Sort the photos')).toBeFocused()

  // Without a day it goes to today first. The next one takes its place, and the keys.
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Control+ArrowRight')
  await expect(message(page)).toContainText('Water the plants moved to today')
  await expect(check(page, 'Sort the photos')).toBeFocused()
  await page.keyboard.press('Delete')
  await expect(message(page)).toContainText('Sort the photos removed')
  await expect(check(page, 'Buy milk')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(check(page, 'Buy milk')).toBeChecked()
  await expect(lists(page).locator('.task-empty')).toBeVisible()
})

test('small steps are added, ticked, renamed, moved and removed in the sheet', async ({ page }) => {
  await openTasks(page)
  await row(page, 'Sort the photos').getByRole('button').click()
  const group = sheet(page).getByRole('group', { name: 'Small steps' })
  const names = () => group.getByRole('listitem').getByRole('textbox').evaluateAll((all) => all.map((one) => (one as HTMLInputElement).value))
  const field = group.getByRole('textbox', { name: 'New small step' })
  await field.fill('Print the best ones')
  await page.keyboard.press('Enter')
  await expect(field).toHaveValue('')
  await expect.poll(names).toEqual(['Copy them from the phone', 'Delete the blurry ones', 'Make an album', 'Print the best ones'])

  await group.getByRole('checkbox', { name: 'Delete the blurry ones' }).click()
  await expect(group.getByText('Small steps, 2 of 4 done')).toBeVisible()
  await group.getByRole('textbox', { name: 'Name of Make an album' }).fill('Make two albums')
  await page.keyboard.press('Enter')
  await expect(sheet(page)).toBeVisible()
  await group.getByRole('button', { name: 'Print the best ones, one up' }).click()
  await group.getByRole('button', { name: 'Remove Copy them from the phone' }).click()
  await expect.poll(names).toEqual(['Delete the blurry ones', 'Print the best ones', 'Make two albums'])
  await expect(field).toBeFocused()

  // What still stands in the field is kept too.
  await field.fill('Back them up')
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await expect.poll(async () => (await listed(page)).at(-1)).toBe('Sort the photos, 1 of 4 steps')
})

test('a task is added, gets a due day and is ticked', { tag: '@safari' }, async ({ page }) => {
  await openTasks(page)
  await add(page, 'Renew the passport')
  await row(page, 'Renew the passport').getByRole('button').click()
  await sheet(page).getByLabel('Due').fill('2027-09-10')
  await sheet(page).getByRole('button', { name: 'OK' }).click()
  await expect(sheet(page)).toHaveCount(0)
  await pill(page, 'Today').click()
  await expect.poll(() => listed(page)).toContain('Renew the passport, due today')
  await check(page, 'Renew the passport').click()
  await expect(row(page, 'Renew the passport')).toHaveCount(0)
  await pill(page, 'Done').click()
  await expect(check(page, 'Renew the passport')).toBeChecked()
})

test('a due day and a project are set in the sheet', async ({ page }) => {
  await openTasks(page)
  await row(page, 'Buy milk').getByRole('button').click()
  await sheet(page).getByLabel('Due').fill('2027-09-16')
  await sheet(page).getByRole('button', { name: 'OK' }).click()
  await expect(message(page)).toContainText('Buy milk is due Thu 16 Sep')
  await expect(planDay(page, '2027-09-16')).toHaveAccessibleName('Thursday, 16 September, 1 thing due')

  await pill(page, 'Coming up').click()
  await row(page, 'Buy milk').getByRole('button').click()
  await sheet(page).getByRole('button', { name: 'No due day' }).click()
  await sheet(page).getByRole('radio', { name: 'Paint the kitchen' }).click()
  await page.keyboard.press('Escape')
  await expect(row(page, 'Buy milk')).toHaveCount(0)
  await page.getByRole('button', { name: /^Paint the kitchen/ }).click()
  await expect(row(page, 'Buy milk')).toBeVisible()
})

test('what repeats stands under today, is coming up once, and each day of it goes its own way', async ({ page }) => {
  await openTasks(page)
  await newTask(page).fill('water the balcony every friday and saturday 10 min')
  await expect(page.locator('.task-add p')).toHaveText('Water the balcony, every Fri and Sat, 10 min')
  await page.keyboard.press('Enter')
  expect(await listed(page)).toEqual(INBOX)
  const balcony = async () => (await listed(page)).filter((line) => line.startsWith('Water the balcony') || /^\w+ \d+ \w+$|^(Today|Tomorrow)$/.test(line))

  await pill(page, 'Coming up').click()
  const EVERY = 'Water the balcony, 10 min, every Fri and Sat'
  await expect.poll(balcony).toEqual(['Tomorrow', EVERY, 'Mon 13 Sep', 'Tue 14 Sep'])
  await expect(planDay(page, '2027-09-17')).toHaveAccessibleName('Friday, 17 September, 1 to do')
  await still(page)
  await carry(page, await spot(row(page, 'Water the balcony'), 0.3), await spot(planDay(page, '2027-09-12')))
  await page.mouse.up()
  await expect(message(page)).toContainText('Water the balcony moved to Sun 12 Sep')
  await expect.poll(balcony).toEqual(['Sun 12 Sep', EVERY, 'Mon 13 Sep', 'Tue 14 Sep'])
  await expect(planDay(page, '2027-09-11')).toHaveAccessibleName('Saturday, 11 September')
  await expect(planDay(page, '2027-09-18')).toHaveAccessibleName('Saturday, 18 September, 1 to do')

  await pill(page, 'Today').click()
  await expect.poll(balcony).toEqual(['Today', EVERY])
  await check(page, 'Water the balcony').click()
  await expect.poll(balcony).toEqual(['Today'])
  await pill(page, 'Coming up').click()
  await expect.poll(balcony).toEqual(['Sun 12 Sep', EVERY, 'Mon 13 Sep', 'Tue 14 Sep'])
})

test('a small step belongs to one day of what repeats', async ({ page }) => {
  await openTasks(page, { path: '/tasks?list=today' })
  await add(page, 'Water the balcony every day')
  await row(page, 'Water the balcony').getByRole('button').click()
  await sheet(page).getByRole('textbox', { name: 'New small step' }).fill('Fill the can')
  await page.keyboard.press('Enter')
  await expect(sheet(page).getByRole('checkbox', { name: 'Fill the can' })).toBeVisible()
  // About all of its days there is no small step, and no due day.
  await sheet(page).getByRole('radio', { name: 'From here on' }).click()
  await expect(sheet(page).getByRole('group', { name: 'Small steps' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(() => listed(page)).toContain('Water the balcony, every day, 0 of 1 steps')
  await pill(page, 'Coming up').click()
  await expect.poll(() => listed(page)).toContain('Water the balcony, every day')
})

test('a project shows what repeats in it, and it is no step to the end', async ({ page }) => {
  await openTasks(page)
  await page.getByRole('region', { name: 'Projects' }).getByRole('button', { name: /^Learn the guitar/ }).first().click()
  await page.getByRole('textbox', { name: 'New step for Learn the guitar' }).fill('Practice every day 15 min')
  await page.keyboard.press('Enter')
  await expect.poll(() => listed(page)).toEqual(['Tune it', 'Learn three chords', 'Repeats', 'Practice, today, 15 min, every day'])
  await expect(lists(page).locator('.task-project')).toContainText('0 of 2')
})

test('the steps of a project have a list of their own, and the project is changed there', async ({ page }) => {
  await openTasks(page)
  await page.getByRole('button', { name: /^Paint the kitchen/ }).click()
  await expect(pill(page, 'Paint the kitchen')).toBeChecked()
  await expect
    .poll(() => listed(page))
    .toEqual(['Cover the floor', 'Paint the walls', 'Clean up', 'Done', 'Buy the paint, Wed 8 Sep *', 'Pick a color, Tue 7 Sep *'])

  await page.getByRole('textbox', { name: 'New step for Paint the kitchen' }).fill('Move the table tomorrow')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await listed(page))[3]).toBe('Move the table, tomorrow')
  await check(page, 'Cover the floor').click()
  await expect(lists(page).getByText('3 of 6')).toBeVisible()

  await page.getByRole('button', { name: 'Change Paint the kitchen' }).click()
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill('Paint the hall')
  await sheet(page).getByRole('radio', { name: 'Paused' }).click()
  await sheet(page).getByRole('button', { name: 'OK' }).click()
  await expect(pill(page, 'Paint the hall')).toBeChecked()
  await page.getByRole('button', { name: 'Paused or done (2)' }).click()
  await expect(page.getByRole('button', { name: /^Paint the hall/ })).toBeVisible()

  await page.getByRole('button', { name: 'New project' }).first().click()
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill('Write a song')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: /^Write a song/ })).toBeVisible()
})

test('a task that is due stands first among the ideas of the morning', async ({ page }) => {
  await openTasks(page, { path: '/', at: '08:30' })
  await expect(layer(page)).toBeVisible()
  await goTo(page, 'Your 3 big things today')
  const ideas = layer(page).getByRole('group', { name: 'Ideas' }).getByRole('button')
  await expect(ideas.first()).toHaveText('Return the library books was due yesterday')
})

test('500 tasks: only what can be seen is on the page, and all of them can be reached', async ({ page }) => {
  // On GitHub every picture is drawn without a graphics card.
  test.slow()
  await openTasks(page, { many: 500 })
  await expect(pill(page, 'Inbox')).toHaveAccessibleName('Inbox 503')
  const rows = lists(page).locator('[data-line]')
  expect(await rows.count()).toBeLessThan(60)
  /** Is there a row wherever the window looks? */
  const isFull = () =>
    lists(page)
      .locator('.task-scroll')
      .evaluate((box) => {
        const { left, top, bottom, width } = box.getBoundingClientRect()
        const at = (y: number) => document.elementFromPoint(left + width / 2, y)?.closest('[data-line]')
        return Boolean(at(top + 30) && at((top + bottom) / 2) && at(bottom - 30))
      })
  await page.mouse.move(...(await spot(rows.nth(3))))
  for (let i = 0; i < 6; i += 1) {
    await page.mouse.wheel(0, 4000)
    await expect.poll(isFull).toBe(true)
  }
  await check(page, 'Task 250').or(rows.first()).first().waitFor()

  await rows.first().getByRole('checkbox').focus()
  await page.keyboard.press('End')
  await expect(check(page, 'Task 500')).toBeFocused()
  await expect(check(page, 'Task 500')).toBeInViewport()
  await page.keyboard.press('Home')
  await expect(check(page, 'Buy milk')).toBeFocused()
  expect(await rows.count()).toBeLessThan(60)

  // Two keys before the next picture: the line that is left behind must not take the focus back.
  await check(page, 'Buy milk').evaluate((first) => {
    first.focus()
    for (const key of ['End', 'Home']) document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  })
  await expect(check(page, 'Buy milk')).toBeInViewport()
  await expect(check(page, 'Buy milk')).toBeFocused()

  // A new one is at the end, and the list goes there.
  await add(page, 'The last one')
  await expect(check(page, 'The last one')).toBeInViewport()
})

test('on a small laptop the days and the end of the list are in sight, and on a phone nothing is too wide', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await openTasks(page, { many: 100 })
  await still(page)
  await expect(planDay(page, '2027-10-03')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.task-scroll').first()).toBeInViewport({ ratio: 1 })
  await page.setViewportSize({ width: 390, height: 800 })
  await still(page)
  const wide = await page.evaluate(() => [...document.querySelectorAll('.page *')].filter((one) => one.getBoundingClientRect().right > innerWidth).length)
  expect(wide).toBe(0)
})

test('what is changed here reaches the server', async ({ page }) => {
  await openTasks(page)
  await add(page, 'Stamps by Friday')
  await expect.poll(async () => (await onTwin(page, 'items')).some((one) => 'due_day' in one && one.title === 'Stamps' && one.due_day === '2027-09-17')).toBe(true)
})

test.describe('the look', () => {
  test.describe.configure({ timeout: 40_000 })
  for (const { key: color, name } of COLORS) {
    test(`all text of the lists can be read in ${name}`, async ({ page }) => {
      await page.addInitScript((look) => localStorage.setItem('look', JSON.stringify(look)), { color, sound: false })
      await openTasks(page)
      await expect(page.locator('html')).toHaveAttribute('data-color', color)
      for (const list of ['Inbox', 'Today', 'Coming up', 'Done']) {
        await pill(page, list).click()
        await expect(pill(page, list)).toBeChecked()
        await page.mouse.move(2, 2)
        await still(page)
        expect(await weakText(page), list).toEqual([])
      }
    })
  }
})
