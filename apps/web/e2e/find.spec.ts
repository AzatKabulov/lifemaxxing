import type { Item } from '@lifemaxxing/core'
import { expect, type Page } from '@playwright/test'
import { weakText } from './contrast.ts'
import { check, field, message, openDay, sheet, words } from './day.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, plugIn, unplug } from './twin.ts'

// Ctrl+K on the made-up Friday: one box to add, find or go somewhere.
test.use({ timezoneId: 'UTC' })

const box = (page: Page) => page.getByRole('combobox', { name: 'Find or add' })
const options = (page: Page) => page.getByRole('option')
const picked = (page: Page) => page.getByRole('option', { selected: true })
/** The box can still be on its way out below it. */
const opened = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true })
const group = (page: Page, name: string) => page.getByRole('group', { name, exact: true }).getByRole('option')

async function open(page: Page) {
  await page.keyboard.press('Control+k')
  await expect(box(page)).toBeFocused()
}

test('it opens on every page, and goes to another one', { tag: '@safari' }, async ({ page }) => {
  await openDay(page)
  await open(page)
  await expect(group(page, 'Go to')).toHaveText(['Today', 'My week', 'Tasks', 'Goals', 'Notes', 'Coaches', 'Edit', 'Me'])
  await box(page).fill('ta')
  await expect(picked(page)).toHaveText('Tasks')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/tasks')
  await expect(box(page)).toHaveCount(0)

  for (const path of ['/edit', '/me', '/week']) {
    await page.goto(path)
    await page.getByRole('button', { name: 'Find or add' }).waitFor()
    await open(page)
    await page.keyboard.press('Control+k')
    await expect(box(page)).toHaveCount(0)
  }
  // With the mouse there is a button for it.
  await page.getByRole('button', { name: 'Find or add' }).click()
  await expect(box(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(box(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Find or add' })).toBeFocused()
})

test('a line is found and opens in its sheet, on top of any page', async ({ page }) => {
  await openDay(page)
  await page.goto('/me')
  await page.getByRole('button', { name: 'Find or add' }).waitFor()
  await open(page)
  await box(page).fill('call')
  await expect(picked(page)).toHaveText(/^Call Mum\s*today 16:30$/)
  await page.keyboard.press('Enter')
  await opened(page, 'Call Mum').getByRole('textbox', { name: 'Time' }).fill('17:00')
  await page.keyboard.press('Escape')
  await expect(message(page)).toContainText('Call Mum moved to 17:00')
  await expect(page).toHaveURL('/me')
})

test('habits and projects are found, and what repeats is there once', async ({ page }) => {
  await openDay(page)
  await field(page).fill('stretch every day 18:00')
  await field(page).press('Enter')
  await expect(field(page)).toHaveValue('')
  await open(page)
  await box(page).fill('stretch')
  await expect(group(page, 'Things to do')).toHaveText([/^Stretch\s*today 18:00, every day$/])
  await group(page, 'Habits').click()
  await expect(opened(page, 'Stretch').getByRole('textbox', { name: 'Name' })).toBeVisible()
  await page.keyboard.press('Escape')

  const project = ((await onTwin(page, 'projects')) as unknown as { name: string }[])[0]!.name
  await open(page)
  await box(page).fill(project)
  await group(page, 'Projects').click()
  await expect(opened(page, project)).toBeVisible()
})

test('what is not there is added, with its meaning shown before', { tag: '@safari' }, async ({ page }) => {
  await openDay(page, { path: '/?day=2027-09-11' })
  await open(page)
  await box(page).fill('buy flowers 11:00')
  await expect(options(page)).toHaveText(['Buy flowers, tomorrow 11:00'])
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('Buy flowers, tomorrow 11:00')
  // The day that is open on Today counts here too.
  await expect(check(page, 'Buy flowers')).toBeVisible()

  // Days alone can be meant for every week.
  await open(page)
  await box(page).fill('water plants mon thu 9:00')
  await expect(group(page, 'Add')).toHaveCount(2)
  await page.keyboard.press('ArrowDown')
  await expect(picked(page)).toHaveText('Water plants, every Mon and Thu 09:00, from Mon 13 Sep')
  await page.keyboard.press('Enter')
  const rows = async () => ((await onTwin(page, 'items')) as Item[]).filter(({ title }) => title === 'Water plants').length
  await expect.poll(rows).toBe(1)
})

test('a day alone opens that day, and what is not clear is said', async ({ page }) => {
  await openDay(page)
  await open(page)
  await box(page).fill('18 september')
  await expect(picked(page)).toHaveText('Saturday, 18 September')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/?day=2027-09-18')
  await open(page)
  await box(page).fill('run 3 times a week')
  await expect(options(page)).toHaveCount(0)
  await expect(page.getByText('make a habit')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(box(page)).toBeVisible()
})

test('opened again at once, it is empty and has the keys', async ({ page }) => {
  await openDay(page)
  await open(page)
  await box(page).fill('mum')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('gym')
  await expect(box(page)).toHaveValue('gym')
})

test('before the rows are there it only goes to pages, and it says why', async ({ page }) => {
  await openDay(page)
  await unplug(page)
  await forgetCopy(page)
  await page.goto('/edit')
  await page.getByRole('progressbar', { name: 'Loading' }).waitFor()
  await open(page)
  await box(page).fill('call')
  await expect(page.getByText('Your planner is still loading.')).toBeVisible()
  await expect(options(page)).toHaveCount(0)
  await plugIn(page)
  await expect(picked(page)).toHaveText(/^Call Mum/)
})

test('up and down go round, and a sheet that is open stays', async ({ page }) => {
  await openDay(page)
  await open(page)
  await page.keyboard.press('ArrowUp')
  await expect(picked(page)).toHaveText('Me')
  await page.keyboard.press('ArrowDown')
  await expect(options(page).first()).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Escape')

  await words(page, 'Call Mum').click()
  await page.keyboard.press('Control+k')
  await expect(sheet(page)).toHaveAccessibleName('Call Mum')
  await expect(box(page)).toHaveCount(0)
})

for (const [name, width, height] of [
  ['a laptop', 1440, 800],
  ['a phone', 390, 844],
] as const) {
  test(`everything in it can be read, and it keeps its height, on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openDay(page)
    await page.getByRole('button', { name: 'Find or add' }).click()
    await still(page)
    const before = (await sheet(page).boundingBox())!
    await box(page).fill('e')
    await still(page)
    expect(await weakText(page)).toEqual([])
    const after = (await sheet(page).boundingBox())!
    expect([after.y, after.height]).toEqual([before.y, before.height])
    expect(after.x + after.width).toBeLessThanOrEqual(width)
    expect(after.y + after.height).toBeLessThanOrEqual(height)
  })
}
