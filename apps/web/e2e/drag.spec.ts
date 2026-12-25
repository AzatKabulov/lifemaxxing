import { expect, test, type Page } from '@playwright/test'
import { dayList, message, openDay, sheet, undo } from './day.ts'
import { carry, spot } from './hand.ts'
import { still } from './still.ts'

test.use({ timezoneId: 'UTC' })

const FRIDAY = {
  Anytime: ['any Read 20 pages'],
  Afternoon: ['14:00 Gym, flexible, 12:00 to 18:00', '16:30 Call Mum, fixed, 20 min'],
  Evening: ['22:30 Evening close, fixed, 5 min'],
}

const line = (page: Page, title: string) => page.locator('.day-list [data-line]:not([inert])').filter({ hasText: title })
const next = (page: Page) => page.locator('.next')

async function openStill(page: Page) {
  await openDay(page)
  await still(page)
}

test('a line can be dragged to another place, and the others make room for it before it is let go', async ({ page }) => {
  await openStill(page)
  await carry(page, await spot(line(page, 'Call Mum'), 0.4), await spot(line(page, 'Gym'), 0.4, 0.4))
  await expect.poll(async () => (await dayList(page)).Afternoon).toEqual(['13:40 Call Mum, fixed, 20 min', '14:00 Gym, flexible, 12:00 to 18:00'])
  // It is only shown there. Nothing has happened yet.
  await expect(next(page)).toContainText('14:00 Gym')
  await expect(message(page)).toBeEmpty()

  await page.mouse.up()
  await expect(message(page)).toContainText('Call Mum moved to 13:40')
  await expect(next(page)).toContainText('13:40 Call Mum')
  await expect(page.locator('.in-hand')).toHaveCount(0)
  await expect(sheet(page)).toHaveCount(0)

  await undo(page)
  await expect.poll(() => dayList(page)).toEqual(FRIDAY)
})
