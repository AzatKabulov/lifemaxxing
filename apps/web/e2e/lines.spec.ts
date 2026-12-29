import type { Habit, Item, Log } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'
import { check, dayList, field, message, openDay, sheet, undo, words } from './day.ts'
import { carry, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin } from './twin.ts'

// Habits in the day list. The two supplements of the made-up day are at half past seven, so there it is just that time.
test.use({ timezoneId: 'UTC' })

const PILLS = 'Vitamin D, Omega-3'
const early = (page: Page) => openDay(page, { at: '07:31' })

const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const circle = (page: Page, name: string, title: string) => card(page, name).getByRole('checkbox', { name: title, exact: true })
/** Also under "Done". What is on its way out doesn't count. */
const inList = (page: Page, title: string) =>
  card(page, 'Day list').locator('[data-line]:not([inert])').getByRole('checkbox', { name: title, exact: true })
const line = (page: Page, title: string) => page.locator('.day-list [data-line]:not([inert])').filter({ hasText: title })
const next = (page: Page) => page.locator('.next')
const ring = (page: Page, name: string) => card(page, 'Rings').getByRole('listitem').filter({ hasText: name })
const morning = async (page: Page) => (await dayList(page)).Morning
const logs = async (page: Page) => ((await onTwin(page, 'logs')) as Log[]).filter((log) => !log.deleted_at)

test('supplements at the same time are one line, and it ticks them on their card too', async ({ page }) => {
  await early(page)
  expect(await morning(page)).toEqual([`07:30 ${PILLS}, fixed`, '09:00 Deep work, fixed, 90 min'])
  await expect(next(page)).toContainText(`07:30 ${PILLS}`)
  await expect(ring(page, 'Habits')).toContainText('3 of 9')
  const before = (await logs(page)).length

  // One is taken on the card.
  await circle(page, 'Supplements', 'Omega-3').click()
  await expect(line(page, PILLS)).toContainText('1 of 2 taken')
  await expect(inList(page, PILLS)).not.toBeChecked()

  // The line takes the rest.
  await inList(page, PILLS).click()
  await expect(inList(page, PILLS)).toBeChecked()
  await expect(circle(page, 'Supplements', 'Vitamin D')).toBeChecked()
  await expect(ring(page, 'Habits')).toContainText('5 of 9')
  await expect(ring(page, 'Plan')).toContainText('2 of 7')

  await page.keyboard.press('Control+z')
  await expect(message(page)).toContainText(`Undone: ${PILLS} taken`)
  await expect(circle(page, 'Supplements', 'Vitamin D')).not.toBeChecked()
  await expect(circle(page, 'Supplements', 'Omega-3')).toBeChecked()

  // The button at the top does the same.
  await next(page).getByRole('button').click()
  await expect(circle(page, 'Supplements', 'Vitamin D')).toBeChecked()
  await expect.poll(async () => (await logs(page)).length).toBe(before + 2)
  await forgetCopy(page)
  await page.reload()
  await expect(circle(page, 'Supplements', 'Vitamin D')).toBeChecked()
  await expect(ring(page, 'Habits')).toContainText('5 of 9')
  expect((await logs(page)).length).toBe(before + 2)
})

test('its words show each one by itself, and there the time can be changed', async ({ page }) => {
  await early(page)
  await words(page, PILLS).click()
  await expect(sheet(page)).toHaveAccessibleName(PILLS)
  await sheet(page).getByRole('checkbox', { name: 'Vitamin D' }).click()
  await expect(sheet(page).getByRole('checkbox', { name: 'Vitamin D' })).toBeChecked()

  await sheet(page).getByRole('button', { name: 'Omega-3' }).click()
  const top = sheet(page).last()
  await expect(top).toHaveAccessibleName('Omega-3')
  await top.getByRole('textbox', { name: 'At' }).fill('8:00')
  await page.keyboard.press('Escape')
  await expect(message(page)).toContainText('Omega-3 changed')
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await expect.poll(() => morning(page)).toEqual(['08:00 Omega-3, fixed', '09:00 Deep work, fixed, 90 min'])

  // Alone in its line, its own sheet opens at once.
  await words(page, 'Omega-3').click()
  await expect(sheet(page).getByRole('textbox', { name: 'At' })).toHaveValue('08:00')
  await sheet(page).getByRole('button', { name: 'Remove' }).click()
  await expect(line(page, 'Omega-3')).toHaveCount(0)
  await undo(page)
  await expect(line(page, 'Omega-3')).toHaveCount(1)
})

test('it stays where it is: no hand, no Delete, no Ctrl with an arrow, but others can go around it', async ({ page }) => {
  await openDay(page, { at: '06:30' })
  await still(page)
  const before = await dayList(page)
  await expect(line(page, PILLS).locator('.line-box')).not.toHaveCSS('cursor', 'grab')
  await expect(line(page, 'Morning start').locator('.line-box')).toHaveCSS('cursor', 'grab')

  await carry(page, await spot(line(page, PILLS), 0.4), await spot(line(page, 'Deep work'), 0.4, 1.2))
  await expect(page.locator('.in-hand')).toHaveCount(0)
  await page.mouse.up()
  await expect(sheet(page)).toHaveCount(0)
  await inList(page, PILLS).focus()
  for (const key of ['Delete', 'Control+ArrowDown', 'Control+ArrowUp', 'Control+ArrowRight']) await page.keyboard.press(key)
  await expect(inList(page, PILLS)).toBeFocused()
  expect(await dayList(page)).toEqual(before)
  await expect(message(page)).toBeEmpty()
  // The keys walk over it like over any other line.
  await page.keyboard.press('ArrowDown')
  await expect(inList(page, 'Deep work')).toBeFocused()

  await carry(page, await spot(line(page, 'Morning start'), 0.4), await spot(line(page, PILLS), 0.4, 0.9))
  await page.mouse.up()
  await expect(message(page)).toContainText('Morning start moved to')
  expect((await morning(page))!.map((words) => words.slice(6, 14))).toEqual(['Vitamin ', 'Morning ', 'Deep wor'])
  await still(page)
  await carry(page, await spot(line(page, 'Deep work'), 0.4), await spot(line(page, PILLS), 0.4, 0.1))
  await page.mouse.up()
  await expect(message(page)).toContainText('Deep work moved to')
  expect((await morning(page))![0]).toContain('Deep work')
})

test('a habit and the line with its name are one thing', async ({ page }) => {
  await openDay(page)
  // The line was there first. The new habit takes it.
  await card(page, 'Habits').getByRole('button', { name: 'New habit' }).click()
  await sheet(page).getByRole('button', { name: 'Add Gym' }).click()
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)

  await inList(page, 'Gym').click()
  await expect(circle(page, 'Habits', 'Gym')).toBeChecked()
  await expect(line(page, 'Gym')).toHaveCount(0)
  await circle(page, 'Habits', 'Gym').click()
  await expect(inList(page, 'Gym')).not.toBeChecked()
  const workouts = async () => (await logs(page)).filter(({ day, value }) => day === '2027-09-10' && value === 60).length
  await expect.poll(workouts).toBe(0)
  await circle(page, 'Habits', 'Gym').click()
  await expect.poll(workouts).toBe(1)
  await circle(page, 'Habits', 'Gym').click()

  // Its sheet says so, and it can be taken apart.
  await words(page, 'Gym').click()
  const habit = sheet(page).getByRole('radiogroup', { name: 'Habit' })
  await expect(habit.getByRole('radio', { name: 'Gym' })).toBeChecked()
  await expect(sheet(page)).toContainText('Ticking one of them ticks the other too.')
  await habit.getByRole('radio', { name: 'None' }).click()
  await page.keyboard.press('Escape')
  await expect(message(page)).toContainText('Gym changed')
  await inList(page, 'Gym').click()
  await expect(inList(page, 'Gym')).toBeChecked()
  await expect(circle(page, 'Habits', 'Gym')).not.toBeChecked()

  const gym = ((await onTwin(page, 'habits')) as Habit[]).find(({ name }) => name === 'Gym')
  const links = ((await onTwin(page, 'items')) as Item[]).filter(({ habit_id }) => habit_id === gym!.id)
  expect(links).toEqual([])
})

test('a habit that was saved half typed takes the line once it has its name, and keeps it under a new one', async ({ page }) => {
  await openDay(page, { empty: true })
  await field(page).fill('gym 6pm')
  await page.keyboard.press('Enter')
  await expect(inList(page, 'Gym')).toBeVisible()

  const name = sheet(page).getByRole('textbox', { name: 'Name' })
  const hide = (value: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, value)
  await card(page, 'Habits').getByRole('button', { name: 'New habit' }).click()
  await name.fill('Gy')
  await hide(true)
  await expect(circle(page, 'Habits', 'Gy')).toHaveCount(1)
  await hide(false)
  await name.fill('Gym')
  await sheet(page).getByRole('radiogroup', { name: 'Time' }).getByRole('radio', { name: 'At a time' }).click()
  await sheet(page).getByRole('textbox', { name: 'At' }).fill('8:00')
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)

  // The habit has a time of its own, but on this day the line stands for it.
  await expect(inList(page, 'Gym')).toHaveCount(1)
  await inList(page, 'Gym').click()
  await expect(circle(page, 'Habits', 'Gym')).toBeChecked()

  await card(page, 'Habits').getByRole('listitem').filter({ hasText: 'Gym' }).locator('.line-words').click()
  await name.fill('Climbing')
  await page.keyboard.press('Escape')
  await expect(circle(page, 'Habits', 'Climbing')).toBeChecked()
  await page.getByRole('button', { name: 'Done (1)' }).click()
  await inList(page, 'Gym').click()
  await expect(circle(page, 'Habits', 'Climbing')).not.toBeChecked()
})

test('"vitamin d done" ticks the habit, and without "done" it is a line for this day', async ({ page }) => {
  await early(page)
  await field(page).fill('vitamin d done')
  await expect(page.locator('.meant p')).toHaveText(['Vitamin D, done'])
  await page.keyboard.press('Enter')
  await expect(circle(page, 'Supplements', 'Vitamin D')).toBeChecked()
  await expect(line(page, PILLS)).toContainText('1 of 2 taken')

  await field(page).fill('omega-3 at 21:00')
  await page.keyboard.press('Enter')
  // It stands for the habit today, and tomorrow the habit is back at its time.
  await expect.poll(async () => (await dayList(page)).Evening).toEqual(['21:00 Omega-3, fixed', '22:30 Evening close, fixed, 5 min'])
  await check(page, 'Omega-3').first().click()
  await expect(circle(page, 'Supplements', 'Omega-3')).toBeChecked()

  await field(page).fill('move vitamin d to 9am')
  await expect(page.locator('.meant p')).toHaveText(['"Vitamin D" is a habit. Click on it to change its time.'])
})

test('a past day can be filled in, and a day to come can not', async ({ page }) => {
  await openDay(page, { path: '/?day=2027-09-11' })
  expect(await morning(page)).toEqual([`07:30 ${PILLS}, fixed`])
  // It is there every day, so this day still has no plan.
  await expect(page.getByText('Nothing planned yet.')).toBeVisible()
  await inList(page, PILLS).click()
  await expect(message(page)).toContainText('That day has not come yet.')
  await expect(inList(page, PILLS)).not.toBeChecked()

  await page.goto('/?day=2027-09-09')
  await inList(page, PILLS).click()
  await expect(inList(page, PILLS)).not.toBeChecked()
  await expect(circle(page, 'Supplements', 'Vitamin D')).not.toBeChecked()
  await inList(page, PILLS).click()
  await expect(circle(page, 'Supplements', 'Omega-3')).toBeChecked()
})
