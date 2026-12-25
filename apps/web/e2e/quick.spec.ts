import { expect, test, type Page } from '@playwright/test'
import { dayList, message, openDay, undo } from './day.ts'
import { spot } from './hand.ts'
import { still } from './still.ts'

test.use({ timezoneId: 'UTC' })

const quick = (page: Page) => page.getByRole('region', { name: 'Quick tasks' })
const done = (page: Page) => quick(page).getByRole('button', { name: /^Done/ })
const later = (page: Page) => quick(page).getByRole('button', { name: /^Later/ })
/** The cards, the top one first. What flies away doesn't belong to them any more. */
const cards = (page: Page) => quick(page).locator('.quick-card:not([data-gone])')
const rings = (page: Page) => page.getByRole('region', { name: 'Rings' })

const ALL = ['Buy milk', 'Water the plants', 'Call the dentist']
const REST = ['Water the plants', 'Call the dentist']

async function openStill(page: Page) {
  await openDay(page)
  await still(page)
}

test('done goes into the day, later comes back tomorrow, and Undo brings both back', async ({ page }) => {
  await openStill(page)
  await expect(cards(page)).toHaveText(ALL)
  await expect(rings(page)).toContainText('3 of 7 done')

  await done(page).click()
  await expect(message(page)).toContainText('Buy milk done')
  await expect(cards(page)).toHaveText(REST)
  await expect(rings(page)).toContainText('4 of 8 done')
  await expect(page.getByRole('button', { name: 'Done (4)' })).toBeVisible()

  await later(page).click()
  await expect(message(page)).toContainText('Water the plants comes back tomorrow')
  await expect(cards(page)).toHaveText(['Call the dentist'])
  await undo(page)
  await expect(cards(page)).toHaveText(REST)
  await later(page).click()
  await expect(cards(page)).toHaveText(['Call the dentist'])

  await page.clock.setFixedTime(new Date('2027-09-11T09:00:00Z'))
  await page.reload()
  await expect(cards(page)).toHaveText(REST)
})

test('a finished one goes straight into Done, and nothing on the page moves', async ({ page }) => {
  await openStill(page)
  const [, y] = await spot(done(page))
  const places = page.evaluate(
    () =>
      new Promise<number[]>((then) => {
        const seen = new Set<number>()
        const until = performance.now() + 900
        const look = () => {
          const { top, height } = document.querySelector('.quick-row > :last-child')!.getBoundingClientRect()
          seen.add(Math.round(top + height / 2))
          if (performance.now() < until) requestAnimationFrame(look)
          else then([...seen])
        }
        look()
      }),
  )
  for (let i = 0; i < 3; i += 1) await page.mouse.click(...(await spot(done(page))))
  await expect(page.getByRole('button', { name: 'Done (6)' })).toBeVisible()
  expect((await dayList(page)).Anytime).toEqual(['any Read 20 pages'])
  expect(await places).toEqual([Math.round(y)])
})
