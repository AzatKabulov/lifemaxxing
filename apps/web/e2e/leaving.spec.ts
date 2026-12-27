import { expect, type Page } from '@playwright/test'
import { openDay, sheet, words } from './day.ts'
import { test } from './test.ts'
import { unplug } from './twin.ts'

// Nobody presses "OK" before a tab is closed or loaded again. What stands in a field then has to be there afterwards.
// Safari doesn't finish what a page begins to write in its last moment, so all of this also runs in its engine.

test.use({ timezoneId: 'UTC' })

const name = (page: Page) => page.getByRole('textbox', { name: 'Name' })
const what = (page: Page) => page.getByRole('textbox', { name: 'What' })

const FIELDS: { field: string; path: string; open: (page: Page) => Promise<unknown>; type: (page: Page) => Promise<unknown>; is: (page: Page) => Promise<unknown> }[] = [
  {
    field: 'a line',
    path: '/',
    open: (page) => words(page, 'Gym').click(),
    type: (page) => what(page).fill('Gym with a friend'),
    is: (page) => expect(words(page, 'Gym with a friend')).toBeVisible(),
  },
  {
    field: 'a quote',
    path: '/',
    open: (page) => page.getByRole('button', { name: 'Your quotes' }).click(),
    type: (page) => sheet(page).getByRole('textbox', { name: 'One quote in each line' }).fill('Tea first.'),
    is: (page) => expect(page.getByRole('region', { name: 'Quote' })).toContainText('Tea first.'),
  },
  {
    field: 'the name on Me',
    path: '/me',
    open: (page) => name(page).click(),
    type: (page) => name(page).fill('Robin'),
    is: (page) => expect(name(page)).toHaveValue('Robin'),
  },
]

for (const { field, path, open, type, is } of FIELDS) {
  test(`${field} is still there when the page is loaded again in the middle of it, also without a connection`, { tag: '@safari' }, async ({ page }) => {
    await openDay(page)
    await page.goto(path)
    await open(page)
    await type(page)
    await page.reload()
    await is(page)

    await unplug(page)
    await page.reload()
    await is(page)
  })
}

test('what is typed stays when the tab is closed, and other tabs show it a moment later', { tag: '@safari' }, async ({ page, context }) => {
  await openDay(page)
  const tab = await context.newPage()
  await tab.clock.setFixedTime(new Date('2027-09-10T13:10:00Z'))
  await tab.goto('/')
  await words(tab, 'Gym').click()
  await what(tab).fill('Gym with a friend')
  const closed = tab.waitForEvent('close')
  await tab.close({ runBeforeUnload: true })
  await closed
  await expect(words(page, 'Gym with a friend')).toBeVisible()
  await page.reload()
  await expect(words(page, 'Gym with a friend')).toBeVisible()
})
