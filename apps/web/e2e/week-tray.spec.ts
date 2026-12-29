import { addItem, apply, NO_ROWS, type Change, type Row, type Table, type World } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'
import { dayList, message, undo } from './day.ts'
import { carry, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { block, column, loose, openWeek, weekRows } from './week.ts'

test.use({ timezoneId: 'UTC' })

/** Where the pointer has to be so that a chip from the tray begins at this hour of the day. */
async function timeOf(page: Page, day: string, hour: number, grip: number): Promise<[number, number]> {
  const [{ x, width }, { y, height }] = [(await column(page, day).boundingBox())!, (await page.locator('.week-grid').boundingBox())!]
  return [x + width / 2, y + ((hour - 4) / 24) * height + grip]
}

test('a task is dragged out of the tray into the week, and back', { tag: '@safari' }, async ({ page }) => {
  await openWeek(page)
  await still(page)
  const from = await spot(loose(page, 'Buy milk'))
  const { height } = (await loose(page, 'Buy milk').boundingBox())!
  await carry(page, from, await timeOf(page, 'Sunday, 12 September', 13, height / 2))
  await expect(page.locator('.week-hand')).toContainText('13:00')
  await page.mouse.up()
  await expect(message(page)).toContainText('Buy milk: Sun 13:00')
  await expect(block(page, 'Buy milk', '2027-09-12')).toHaveAccessibleName(/^Buy milk, 13:00 to 13:30/)
  await expect(loose(page, 'Buy milk')).toHaveCount(0)

  await still(page)
  await carry(page, await spot(block(page, 'Gym'), 0.4, 0.3), await spot(loose(page, 'Book a haircut')))
  await expect(page.getByRole('region', { name: 'Without a day' })).toHaveAttribute('data-over', '')
  await page.mouse.up()
  await expect(message(page)).toContainText('Gym is a quick task now')
  await expect(loose(page, 'Gym')).toBeVisible()
  await undo(page)
  await expect(loose(page, 'Gym')).toHaveCount(0)
  await expect(block(page, 'Gym', '2027-09-10')).toHaveAccessibleName(/^Gym, 14:00 to 15:00, flexible/)
})

test('the next step of a project gets a time, and stands on Today', async ({ page }) => {
  await openWeek(page)
  await still(page)
  const { height } = (await loose(page, 'Play one easy song').boundingBox())!
  await carry(page, await spot(loose(page, 'Play one easy song')), await timeOf(page, 'Friday, 10 September', 15.5, height / 2))
  await page.mouse.up()
  await expect(message(page)).toContainText('Play one easy song: Fri 15:30')
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Day list' })).toBeVisible()
  await expect.poll(async () => (await dayList(page)).Afternoon?.[1]).toContain('15:30 Play one easy song')
})

test('the tray with the keys', async ({ page }) => {
  await openWeek(page)
  await loose(page, 'Buy milk').focus()
  await page.keyboard.press('ArrowDown')
  await expect(loose(page, 'Book a haircut')).toBeFocused()
  // Today, at the first time that is free from now on.
  await page.keyboard.press('Control+ArrowLeft')
  await expect(block(page, 'Book a haircut', '2027-09-10')).toHaveAccessibleName(/^Book a haircut, 13:15 to 13:45/)
  await expect(block(page, 'Book a haircut')).toBeFocused()
  await page.keyboard.press('Control+End')
  await expect(loose(page, 'Book a haircut')).toBeFocused()
  await page.keyboard.press('Delete')
  await expect(message(page)).toContainText('Book a haircut removed')
  // What stands below it moves up and gets the keys.
  await expect(loose(page, 'Play one easy song')).toBeFocused()
})

/** The made-up week, and a run on every morning. */
function withRuns(): string {
  const twin = JSON.parse(weekRows()) as { clock: number; rows: Record<Table, Row[]> }
  const there = Object.entries(twin.rows).flatMap(([table, rows]) => rows.map((row) => ({ op: 'add', table, row }) as Change))
  const world: World = {
    rows: apply(NO_ROWS, there),
    now: new Date('2027-09-10T13:00:00Z'),
    timezone: 'UTC',
    userId: '00000000-0000-4000-8000-000000000001',
    newId: () => '0000aaaa-0000-4000-9000-000000000999',
  }
  const run = { title: 'Morning run', day: '2027-09-06', start_min: 360, length_min: 45, repeat: { every: 'day', step: 1, until: null } } as const
  for (const change of addItem(world, run)) {
    if (change.op === 'add') twin.rows[change.table].push({ ...change.row, updated_at: '2027-09-10T13:08:00.000001+00:00' })
  }
  return JSON.stringify(twin)
}

test('of what repeats only the one day is moved', { tag: '@safari' }, async ({ page }) => {
  await page.addInitScript((twin) => {
    if (localStorage.getItem('twin') === null) localStorage.setItem('twin', twin)
  }, withRuns())
  await openWeek(page)
  await expect(page.getByRole('button', { name: /^Morning run/ })).toHaveCount(7)
  await block(page, 'Morning run', '2027-09-10').focus()
  await still(page)
  await carry(page, await spot(block(page, 'Morning run', '2027-09-10'), 0.4, 0.3), await spot(block(page, 'Market'), 0.4, 0.3))
  await page.mouse.up()
  await expect(message(page)).toContainText('Morning run: Fri 06:00 to Sat')
  await expect(block(page, 'Morning run', '2027-09-10')).toHaveCount(0)
  await expect(page.locator('[data-block^="2027-09-11/"]').filter({ hasText: 'Morning run' })).toHaveCount(2)
  for (const day of ['2027-09-09', '2027-09-12']) await expect(block(page, 'Morning run', day)).toHaveAccessibleName(/^Morning run, 06:00 to 06:45/)
  await undo(page)
  await expect(page.getByRole('button', { name: /^Morning run, 06:00 to 06:45/ })).toHaveCount(7)
})

const adding = (page: Page, day: string) => page.getByRole('dialog', { name: day, exact: true }).getByRole('combobox', { name: 'Add' })

test('a click on an empty hour adds something there', { tag: '@safari' }, async ({ page }) => {
  await openWeek(page)
  await still(page)
  // Between 15:30 and 16:00, on the day before today and on the one after.
  await page.mouse.click(...(await timeOf(page, 'Sunday, 12 September', 15.8, 0)))
  await expect(adding(page, 'Sunday, 12 September')).toBeFocused()
  await expect(adding(page, 'Sunday, 12 September')).toHaveValue(' 15:30')
  await page.keyboard.type('ice cream')
  await expect(page.getByRole('option')).toHaveText(['Ice cream, Sun 12 Sep 15:30'])
  await page.keyboard.press('Enter')
  await expect(block(page, 'Ice cream', '2027-09-12')).toHaveAccessibleName(/^Ice cream, 15:30 to 16:00/)
  await expect(adding(page, 'Sunday, 12 September')).toHaveCount(0)

  // Above the hours it has no time. What was forgotten on a day that is over can be added too.
  const box = (await page.getByRole('group', { name: 'Tuesday, 7 September, anytime' }).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 4)
  await expect(adding(page, 'Tuesday, 7 September')).toHaveValue('')
  await page.keyboard.type('laundry')
  await page.keyboard.press('Enter')
  await expect(block(page, 'Laundry', '2027-09-07')).toHaveAccessibleName(/^Laundry, anytime/)
})

test('a drag that ends on an empty hour asks for nothing, and Ctrl+K is the whole box again', async ({ page }) => {
  await openWeek(page)
  await still(page)
  await carry(page, await spot(block(page, 'Gym'), 0.4, 0.3), await timeOf(page, 'Friday, 10 September', 15, 5))
  await page.mouse.up()
  await expect(message(page)).toContainText('Gym: 14:00 to')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await still(page)
  await page.mouse.click(...(await timeOf(page, 'Sunday, 12 September', 16.2, 0)))
  await expect(adding(page, 'Sunday, 12 September')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('combobox', { name: 'Find or add' })).toHaveValue('')
  // Without a word for the day it waits in the tray, and not on today.
  await page.keyboard.type('stamps, taxes by friday')
  await expect(page.getByRole('option')).toHaveText(['StampsTaxes, due Fri 17 Sep'])
  await page.keyboard.press('Enter')
  await expect(loose(page, 'Stamps')).toBeVisible()
  await expect(loose(page, 'Taxes')).toBeVisible()
})
