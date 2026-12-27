import type { Item, Rows } from '@lifemaxxing/core'
import { expect, type Locator, type Page } from '@playwright/test'
import { check, dayList, field, message, openDay, sheet, suggestion, undo, words } from './day.ts'
import { carry, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, plugIn, unplug } from './twin.ts'

test.use({ timezoneId: 'UTC' })

const quick = (page: Page) => page.getByRole('region', { name: 'Quick tasks' })

/** What was counted today, by what it counts. */
const counted = async (page: Page) => {
  const logs = (await onTwin(page, 'logs')) as Rows['logs'][]
  const names = new Map(((await onTwin(page, 'metrics')) as Rows['metrics'][]).map(({ id, key }) => [id, key]))
  const sums: Record<string, number> = {}
  for (const { metric_id, value, deleted_at } of logs) {
    const name = names.get(metric_id)!
    if (!deleted_at) sums[name] = (sums[name] ?? 0) + value
  }
  return sums
}

test('a day is planned and finished with the mouse only', async ({ page }) => {
  await openDay(page, { at: '08:00', empty: true })
  await expect(page.getByText('Nothing planned yet.')).toBeVisible()
  for (const title of ['Gym', 'Deep work', 'Read 20 pages', 'Walk']) await suggestion(page, title).click()

  await words(page, 'Gym').click()
  await sheet(page).getByRole('radio', { name: 'Fixed' }).click()
  await sheet(page).getByRole('button', { name: 'Time, later' }).click({ clickCount: 3, delay: 20 })
  await sheet(page).getByRole('button', { name: 'Longer' }).click()
  await sheet(page).getByRole('button', { name: 'OK' }).click()
  await words(page, 'Walk').click()
  await sheet(page).getByRole('radio', { name: 'Flexible' }).click()
  await page.mouse.click(300, 600)
  await words(page, 'Deep work').click()
  await sheet(page).getByRole('button', { name: 'Remove' }).click()
  await undo(page)
  await expect(sheet(page)).toHaveCount(0)
  expect(await dayList(page)).toEqual({
    Morning: ['08:00 Walk, flexible, 08:00 to 12:00', '08:45 Gym, fixed, 75 min'],
    Anytime: ['any Deep work, 90 min', 'any Read 20 pages'],
  })

  // The block of deep work goes in after the gym.
  await words(page, 'Gym').scrollIntoViewIfNeeded()
  await still(page)
  await carry(page, await spot(words(page, 'Deep work')), await spot(words(page, 'Gym'), 0.5, 1.3))
  await page.mouse.up()
  await expect(message(page)).toContainText('Deep work moved to 10:00')
  expect(await dayList(page)).toEqual({
    Morning: ['08:00 Walk, flexible, 08:00 to 12:00', '08:45 Gym, fixed, 75 min', '10:00 Deep work, fixed, 90 min'],
    Anytime: ['any Read 20 pages'],
  })

  await page.getByRole('button', { name: 'Walk done' }).click()
  await check(page, 'Read 20 pages').click()
  await check(page, 'Gym').click()
  await check(page, 'Deep work').click()
  await expect(page.locator('.next')).toHaveText('All done for today.')
  await expect(page.getByRole('region', { name: 'Rings' })).toContainText('4 of 4 done')
  await expect.poll(() => counted(page)).toEqual({ workout_min: 75 + 30, focus_min: 90, pages: 20 })
})

test('a day is planned and finished with the keyboard only', async ({ page }) => {
  await openDay(page, { at: '08:00', empty: true })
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

  await tabTo(field(page))
  await page.keyboard.type('deep work 9am, gym 2pm, call mum 4:30pm 20 min, read 20 pages')
  await press('Enter')
  await tabTo(check(page, 'Deep work'), 'Shift+Tab')
  await press('ArrowDown', 'ArrowDown')
  await expect(check(page, 'Gym')).toBeFocused()
  await press('Control+ArrowDown')
  await expect(message(page)).toContainText('Gym moved to 17:00')
  await expect(check(page, 'Gym')).toBeFocused()

  await press('Enter')
  await tabTo(sheet(page).getByLabel('Length'))
  await press('ArrowUp', 'Enter')
  await expect(sheet(page)).toHaveCount(0)
  await expect(check(page, 'Gym')).toBeFocused()
  await press('ArrowUp', 'Control+ArrowRight')
  await expect(message(page)).toContainText('Call mum moved to tomorrow')
  await expect(check(page, 'Gym')).toBeFocused()
  expect(await dayList(page)).toEqual({ Morning: ['09:00 Deep work, fixed, 90 min'], Anytime: ['any Read 20 pages'], Afternoon: ['17:00 Gym, fixed, 75 min'] })

  await press('Delete')
  await expect(check(page, 'Read 20 pages')).toBeFocused()
  await press('Control+z')
  await expect(check(page, 'Gym')).toBeVisible()
  await press('Home', 'Space')
  await expect(check(page, 'Read 20 pages')).toBeFocused()
  await press('Space')
  await expect(check(page, 'Gym')).toBeFocused()
  await press('Space')
  await expect(page.locator('.next')).toHaveText('All done for today.')
  // The list is empty now, so the keys are on the button that shows what is done.
  await expect(page.getByRole('button', { name: 'Done (3)' })).toBeFocused()
  await expect.poll(() => counted(page)).toEqual({ workout_min: 75, focus_min: 90, pages: 20 })

  // Two small things without a time: one is done, and the other one waits until tomorrow.
  await tabTo(quick(page).getByRole('button', { name: 'New quick task' }))
  await press('Enter')
  await page.keyboard.type('Buy stamps')
  await press('Enter')
  await page.keyboard.type('Sort the photos')
  await press('Enter', 'Escape')
  await tabTo(quick(page).getByRole('button', { name: 'Buy stamps', exact: true }))
  await press('ArrowRight')
  await expect(quick(page).getByRole('button', { name: 'Sort the photos', exact: true })).toBeFocused()
  await press('ArrowLeft')
  await expect(quick(page)).toContainText('All clear')
  await expect(page.getByRole('region', { name: 'Rings' })).toContainText('4 of 4 done')
})

test('a minute without a connection, many clicks and a reload in between: nothing is lost', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-09-10T13:10:00Z') })
  await page.goto('/')
  await expect(check(page, 'Gym')).toBeVisible()
  await expect.poll(async () => (await onTwin(page, 'cards')).length).toBeGreaterThan(0)
  const known = JSON.stringify(await onTwin(page, 'items'))
  await unplug(page)

  await check(page, 'Gym').click()
  await suggestion(page, 'Meditate').click()
  await field(page).fill('call the bank 5pm, 2 glasses')
  await field(page).press('Enter')
  await words(page, 'Call Mum').click()
  await sheet(page).getByRole('button', { name: 'Longer' }).click()
  await page.keyboard.press('Escape')
  await page.clock.runFor(30_000)
  await expect(page.getByText('Not saved yet')).toBeVisible()
  const before = await dayList(page)
  expect(before).toEqual({
    Anytime: ['any Read 20 pages', 'any Meditate, 10 min'],
    Afternoon: ['16:30 Call Mum, fixed, 30 min', '17:00 Call the bank, fixed'],
    Evening: ['22:30 Evening close, fixed, 5 min'],
  })

  await page.reload()
  await expect(check(page, 'Call the bank')).toBeVisible()
  expect(await dayList(page)).toEqual(before)
  await check(page, 'Read 20 pages').click()
  await check(page, 'Call the bank').click()
  await words(page, 'Evening close').click()
  await sheet(page).getByRole('button', { name: 'Remove' }).click()
  await quick(page).getByRole('button', { name: 'Done: Buy milk' }).click()
  await quick(page).getByRole('button', { name: 'Later: Water the plants' }).click()
  await page.clock.runFor(30_000)
  expect(JSON.stringify(await onTwin(page, 'items'))).toBe(known)

  const seen = async () => ({
    list: await dayList(page),
    rings: await page.getByRole('region', { name: 'Rings' }).innerText(),
    quick: await quick(page).locator('.quick-card:not([data-gone])').allInnerTexts(),
  })
  await page.getByRole('button', { name: 'Done (7)' }).click()
  const shown = await seen()
  await plugIn(page)
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  // The changes arrive one after the other. The copy in the browser may only be deleted when the last one is there too.
  await expect.poll(async () => ((await onTwin(page, 'items')) as Item[]).find(({ title }) => title === 'Water the plants')?.snoozed_until).toBe('2027-09-11')

  await forgetCopy(page)
  await page.reload()
  await page.getByRole('button', { name: 'Done (7)' }).click()
  expect(await seen()).toEqual(shown)
  expect(shown.rings).toContain('6 of 6 glasses')
  expect(shown.quick).toEqual(['Call the dentist'])
  expect(await onTwin(page, 'client_errors')).toEqual([])
})

test('two tabs show the same after a click in one of them', async ({ page, context }) => {
  await openDay(page)
  const other = await context.newPage()
  await openDay(other)
  await check(page, 'Gym').click()
  await expect(other.getByRole('button', { name: 'Done (4)' })).toBeVisible()
  await field(other).fill('move call mum to 6pm')
  await field(other).press('Enter')
  await expect.poll(() => dayList(page)).toMatchObject({ Evening: ['18:00 Call Mum, fixed, 20 min', '22:30 Evening close, fixed, 5 min'] })
  expect(await dayList(page)).toEqual(await dayList(other))
})
