import type { Item, Rows } from '@lifemaxxing/core'
import { expect, type Page } from '@playwright/test'
import { dayList, openDay } from './day.ts'
import { clickFast, spot } from './hand.ts'
import { test } from './test.ts'
import { onTwin } from './twin.ts'

// What the morning check-in asks, and where the answers go.

test.use({ timezoneId: 'UTC' })

const layer = (page: Page) => page.getByRole('dialog', { name: 'Morning check-in' })
const main = (page: Page) => layer(page).locator('.checkin-next')
const question = (page: Page, name: string) => layer(page).getByRole('heading', { name })
const place = (page: Page, n: number) => layer(page).locator('.big-things li').nth(n - 1)
const idea = (page: Page, name: string) => layer(page).getByRole('group', { name: 'Ideas' }).getByRole('button', { name, exact: true })

const TODAY = '2027-09-10'
const YESTERDAY = '2027-09-09'
/** Until this step, with the main button alone. */
async function skipTo(page: Page, name: string) {
  while (!(await question(page, name).isVisible())) await main(page).click()
}
const openMorning = async (page: Page, more = {}) => {
  await openDay(page, { at: '08:00', morning: true, ...more })
  await expect(layer(page)).toBeVisible()
}
const lineOn = async (page: Page, title: string) =>
  ((await onTwin(page, 'items')) as Item[]).find((item) => item.title === title)
/** The titles of today's big things. */
async function bigOnes(page: Page) {
  const [days, items] = [(await onTwin(page, 'days')) as Rows['days'][], (await onTwin(page, 'items')) as Item[]]
  return days.find(({ day }) => day === TODAY)?.top3.map((id) => items.find((item) => item.id === id)?.title)
}
/** What was logged today with a check-in, like `{ mood: 5 }`. */
async function answers(page: Page) {
  const [logs, metrics] = [(await onTwin(page, 'logs')) as Rows['logs'][], (await onTwin(page, 'metrics')) as Rows['metrics'][]]
  const mine = logs.filter(({ day, source, deleted_at }) => day === TODAY && source === 'check_in' && !deleted_at)
  return Object.fromEntries(mine.map(({ metric_id, value }) => [metrics.find(({ id }) => id === metric_id)?.key, value]))
}

test('from the first question to the start of the day', async ({ page }) => {
  await openMorning(page)
  await expect(main(page)).toHaveText('Skip')
  await layer(page).getByRole('slider', { name: 'Sleep' }).press('ArrowRight')
  await expect(main(page)).toHaveText('Next')
  await main(page).click()

  await layer(page).getByRole('radiogroup', { name: 'Energy' }).getByRole('radio', { name: 'Good' }).click()
  await layer(page).getByRole('radiogroup', { name: 'Mood' }).getByRole('radio', { name: 'Great' }).click()
  await main(page).click()

  await layer(page).getByRole('group', { name: 'Send the parcel' }).getByRole('button', { name: 'Today' }).click()
  await main(page).click()

  await layer(page).getByRole('textbox').fill('Finish the report')
  await layer(page).getByRole('textbox').press('Enter')
  await idea(page, 'Send the parcel').click()
  await layer(page).getByRole('textbox').fill('Buy flowers')
  await main(page).click()

  await expect(layer(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Morning check-in' })).toHaveCount(0)
  await expect.poll(() => bigOnes(page)).toEqual(['Finish the report', 'Send the parcel', 'Buy flowers'])
  expect(await lineOn(page, 'Send the parcel')).toMatchObject({ day: TODAY, status: 'open' })
  await expect(page.getByRole('region', { name: 'Day list' }).getByLabel('Big thing')).toHaveCount(3)
  expect(await answers(page)).toMatchObject({ energy: 4, mood: 5 })
})

test('with the keys alone', async ({ page }) => {
  await openMorning(page)
  await page.keyboard.press('Enter')
  await expect(question(page, 'How do you feel?')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(layer(page).getByRole('radiogroup', { name: 'Energy' }).getByRole('radio', { name: 'Low' })).toBeChecked()
  await page.keyboard.press('Enter')
  await expect(question(page, 'Still open from before')).toBeVisible()
  // On a button, Enter is this button.
  await page.keyboard.press('Enter')
  await expect(layer(page).getByRole('button', { name: 'Today', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await main(page).focus()
  await page.keyboard.press('Enter')
  await expect(layer(page).getByRole('textbox')).toBeFocused()
  for (const word of ['One', 'Two', 'Three']) {
    await page.keyboard.type(word)
    await page.keyboard.press('Enter')
  }
  await expect(place(page, 3)).toHaveText('Three')
  // The field is gone now, and Enter still goes on.
  await page.keyboard.press('Enter')
  await expect(layer(page)).toHaveCount(0)
})

test('four quick clicks on one spot skip all of it, and nothing is changed', async ({ page }) => {
  await openMorning(page)
  const before = await dayList(page)
  const button = await spot(main(page))
  await clickFast(page, [button, button, button, button], 70)
  await expect(layer(page)).toHaveCount(0)
  expect(await dayList(page)).toEqual(before)
  expect(await lineOn(page, 'Send the parcel')).toMatchObject({ day: YESTERDAY, status: 'open' })
})

test('what is left over: a second click on the same answer puts it back', async ({ page }) => {
  await openMorning(page)
  await skipTo(page, 'Still open from before')
  const line = layer(page).getByRole('group', { name: 'Send the parcel' })
  for (const [answer, day, status] of [
    ['Today', TODAY, 'open'],
    ['Later', null, 'open'],
    ['Drop', YESTERDAY, 'dropped'],
  ] as const) {
    await line.getByRole('button', { name: answer }).click()
    await expect(line.getByRole('button', { name: answer })).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => lineOn(page, 'Send the parcel')).toMatchObject({ day, status })
  }
  await line.getByRole('button', { name: 'Drop' }).click()
  await expect.poll(() => lineOn(page, 'Send the parcel')).toMatchObject({ day: YESTERDAY, status: 'open' })
})

test('an idea can be picked and put back, three are the most, and nothing jumps', async ({ page }) => {
  await openMorning(page)
  await skipTo(page, 'Your 3 big things today')
  const ideas = layer(page).getByRole('group', { name: 'Ideas' }).getByRole('button')
  const names = await ideas.allTextContents()
  expect(names.length).toBeGreaterThan(3)
  expect(names).toContain('Send the parcel')
  const spots = await Promise.all(names.slice(0, 3).map((_, i) => spot(ideas.nth(i))))
  await clickFast(page, spots, 60)
  await expect(layer(page).locator('.big-things li[data-picked]')).toHaveText(names.slice(0, 3))
  await expect(layer(page).getByRole('textbox')).toHaveCount(0)
  await expect(ideas.nth(3)).toBeDisabled()
  expect(await ideas.allTextContents()).toEqual(names)
  await clickFast(page, spots, 60)
  await expect(layer(page).locator('.big-things li[data-picked]')).toHaveCount(0)
  await expect.poll(() => bigOnes(page)).toEqual([])
  await expect.poll(() => lineOn(page, 'Send the parcel')).toMatchObject({ day: YESTERDAY, status: 'open' })
})

test('words in the field are kept when it is closed', async ({ page }) => {
  await openMorning(page)
  await skipTo(page, 'Your 3 big things today')
  await layer(page).getByRole('textbox').fill('Water the plants')
  await page.keyboard.press('Escape')
  await expect(layer(page)).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Water the plants' })).toBeVisible()
})

test('Ctrl+Z takes back one answer after the other', async ({ page }) => {
  await openMorning(page)
  await skipTo(page, 'How do you feel?')
  const mood = layer(page).getByRole('radiogroup', { name: 'Mood' })
  await mood.getByRole('radio', { name: 'Good' }).click()
  await mood.getByRole('radio', { name: 'Great' }).click()
  await page.keyboard.press('Control+z')
  await expect(mood.getByRole('radio', { name: 'Good' })).toBeChecked()
  await page.keyboard.press('Control+z')
  await expect(mood.locator('[aria-checked="true"]')).toHaveCount(0)
})
