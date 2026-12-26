import type { Item, Rows } from '@lifemaxxing/core'
import { expect, type Page } from '@playwright/test'
import { enter, goTo, layer, main, question, step, steps } from './checkin.ts'
import { field, openDay } from './day.ts'
import { spot } from './hand.ts'
import { test } from './test.ts'
import { onTwin } from './twin.ts'

// What the evening check-in asks, and that the day is closed with the score that counts up.

test.use({ timezoneId: 'UTC' })

const TODAY = '2027-09-10'
const TOMORROW = '2027-09-11'
const tick = (page: Page, title: string) => step(page).getByRole('checkbox', { name: new RegExp(`^${title}`) })
const answer = (page: Page, title: string, name: string) => layer(page).getByRole('group', { name: title }).getByRole('button', { name })

async function openEvening(page: Page, at = '21:30') {
  await openDay(page, { at })
  await enter(page)
}
const dayRow = async (page: Page, day = TODAY) => ((await onTwin(page, 'days')) as Rows['days'][]).find((row) => row.day === day)
const lineOn = async (page: Page, title: string) => ((await onTwin(page, 'items')) as Item[]).findLast((item) => item.title === title)
const headScore = (page: Page) => page.getByRole('banner').or(page.locator('main')).getByRole('img', { name: /^Day score/ }).first()

test('from what got done to "Good night"', async ({ page }) => {
  await openEvening(page)
  await tick(page, 'Evening close').click()
  await expect(tick(page, 'Evening close')).toBeChecked()
  await main(page).click()

  await expect(question(page)).toHaveText('What about the rest?')
  await answer(page, 'Read 20 pages', 'Tomorrow').click()
  await main(page).click()

  await layer(page).getByRole('radiogroup', { name: 'Mood' }).getByRole('radio', { name: 'Good' }).click()
  await main(page).click()
  await layer(page).getByRole('textbox', { name: 'One good thing' }).fill('A long walk in the sun')
  await page.keyboard.press('Enter')

  await expect(question(page)).toHaveText('Your day')
  await expect.poll(async () => (await dayRow(page))?.good_thing).toBe('A long walk in the sun')
  const row = (await dayRow(page))!
  expect(row).toMatchObject({ evening_skipped: false, sealed_at: null })
  await expect(layer(page).locator('.score-number > span').first()).toHaveText(String(row.score))
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
  await expect(page.getByText('Day closed')).toBeVisible()
  await expect(headScore(page)).toHaveAccessibleName(`Day score ${row.score} of 100`)
  await expect(page.getByText('1 moved on')).toBeVisible()
})

test('quick clicks end at the score, and one more click says good night', async ({ page }) => {
  await openEvening(page)
  const all = await steps(page)
  // A real double click counts its clicks, so "Good night" knows that it was not meant.
  const button = await spot(main(page))
  for (let click = 1; click <= all + 2; click++) {
    await page.mouse.move(...button)
    await page.mouse.down({ clickCount: click })
    await page.mouse.up({ clickCount: click })
  }
  await expect(question(page)).toHaveText('Your day')
  await page.waitForTimeout(300)
  await expect(layer(page)).toBeVisible()
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
})

test('the score is the same after the rest has moved to tomorrow', async ({ page }) => {
  await openDay(page, { at: '21:30' })
  const before = await headScore(page).getAttribute('aria-label')
  await enter(page)
  await goTo(page, 'What about the rest?')
  const lines = layer(page).locator('.leftovers li')
  const names = await lines.locator('> div').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')!))
  for (const [i, name] of names.entries()) await answer(page, name, ['Tomorrow', 'Later', 'Drop'][i % 3]!).click()
  await expect(lines).toHaveCount(names.length)
  await page.keyboard.press('Escape')
  await expect(headScore(page)).toHaveAccessibleName(before!)
  expect(await lineOn(page, names[0]!)).toMatchObject({ day: TOMORROW, status: 'open' })
  expect((await dayRow(page))?.evening_skipped).toBe(true)
})

test('a habit that is due stands there too, and its tick is the one of its card', async ({ page }) => {
  await openDay(page, { at: '21:30' })
  const people = page.getByRole('region', { name: 'People I love' })
  await expect(people.getByRole('checkbox', { name: 'Message a friend' })).not.toBeChecked()
  await enter(page)
  await tick(page, 'Message a friend').click()
  await expect(tick(page, 'Message a friend')).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(people.getByRole('checkbox', { name: 'Message a friend' })).toBeChecked()
})

test('with the keys alone', async ({ page }) => {
  await openDay(page, { at: '21:30' })
  await page.getByRole('button', { name: 'Close my day' }).focus()
  await page.keyboard.press('Enter')
  await expect(question(page)).toHaveText('What got done?')
  await page.keyboard.press('Space')
  await expect(tick(page, 'Read 20 pages')).toBeChecked()
  await page.keyboard.press('Enter')
  await expect(question(page)).toHaveText('How was your day?')
  await page.keyboard.press('ArrowLeft')
  await expect(step(page).getByRole('radio', { name: 'Great' })).toBeChecked()
  await page.keyboard.press('Enter')
  await page.keyboard.type('Sun')
  await page.keyboard.press('Enter')
  await expect(question(page)).toHaveText('Your day')
  await main(page).focus()
  await page.keyboard.press('Enter')
  await expect(layer(page)).toHaveCount(0)
  await expect.poll(async () => await dayRow(page)).toMatchObject({ evening_skipped: false, good_thing: 'Sun' })
})

for (const more of [[], ['Wash the car', 'Call the bank']]) {
  test(`Enter goes on and moves nothing, with ${more.length + 1} left`, async ({ page }) => {
    await openDay(page, { at: '21:30' })
    if (more.length > 0) {
      await field(page).fill(more.join(', '))
      await field(page).press('Enter')
      await expect(page.getByRole('checkbox', { name: 'Call the bank' })).toBeVisible()
    }
    await page.getByRole('button', { name: 'Close my day' }).focus()
    await page.keyboard.press('Enter')
    for (const name of ['What got done?', 'What about the rest?', 'How was your day?', 'One good thing']) {
      await expect(question(page)).toHaveText(name)
      await page.keyboard.press('Enter')
    }
    await expect(question(page)).toHaveText('Your day')
    for (const title of ['Read 20 pages', ...more]) expect(await lineOn(page, title)).toMatchObject({ day: TODAY, status: 'open' })
    await expect.poll(async () => (await dayRow(page))?.evening_skipped).toBe(false)
  })
}

test('a second quick Enter does not close the score before it was seen', async ({ page }) => {
  await openEvening(page)
  await goTo(page, 'One good thing')
  await page.keyboard.type('Sun')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(600)
  await expect(question(page)).toHaveText('Your day')
  await page.keyboard.press('Enter')
  await expect(layer(page)).toHaveCount(0)
})

test('the score is read out, and after "Good night" the keys go on in the page', async ({ page }) => {
  await openEvening(page)
  await goTo(page, 'Your day')
  const { score } = (await dayRow(page))!
  await expect(step(page).getByRole('group', { name: `Day score ${score} of 100` })).toBeFocused()
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
  await expect(page.getByRole('main')).toBeFocused()
})

test('many leftovers: all of them with one click, and Ctrl+Z takes back all of it', async ({ page }) => {
  await openDay(page, { at: '21:30' })
  const names = ['Wash the car', 'Call the bank', 'Fix the bike', 'Iron the shirts', 'Sort the mail', 'Clean the desk', 'Buy stamps']
  await field(page).fill(names.join(', '))
  await field(page).press('Enter')
  await expect(page.getByRole('checkbox', { name: 'Buy stamps' })).toBeVisible()
  const before = await headScore(page).getAttribute('aria-label')
  await enter(page)
  await goTo(page, 'What about the rest?')

  const picked = layer(page).locator('.leftovers [aria-pressed="true"]')
  const all = layer(page).getByRole('button', { name: 'All to tomorrow' })
  await all.click()
  await expect(picked).toHaveText([...names, 'Read 20 pages'].map(() => 'Tomorrow'))
  await page.keyboard.press('Control+z')
  await expect(picked).toHaveCount(0)
  await all.click()
  await answer(page, 'Fix the bike', 'Drop').click()
  await answer(page, 'Sort the mail', 'Tomorrow').click()
  await expect(picked).toHaveCount(names.length)
  await page.keyboard.press('Escape')

  await expect(headScore(page)).toHaveAccessibleName(before!)
  await expect(page.getByText('6 moved on, 1 dropped')).toBeVisible()
  expect(await lineOn(page, 'Sort the mail')).toMatchObject({ day: TODAY, status: 'open' })
})

test('a good thing is kept when the check-in is left, and it is there again', async ({ page }) => {
  await openEvening(page)
  await goTo(page, 'One good thing')
  await layer(page).getByRole('textbox').fill('Soup with friends')
  await page.keyboard.press('Escape')
  await expect(layer(page)).toHaveCount(0)
  await expect.poll(async () => (await dayRow(page))?.good_thing).toBe('Soup with friends')
  await enter(page)
  await goTo(page, 'One good thing')
  await expect(layer(page).getByRole('textbox')).toHaveValue('Soup with friends')
})

test('something ticked after "Back" counts, and the day is closed with it', async ({ page }) => {
  await openEvening(page)
  await goTo(page, 'Your day')
  const first = (await dayRow(page))?.score
  await goTo(page, 'What got done?', layer(page).getByRole('button', { name: 'Back' }))
  await tick(page, 'Read 20 pages').click()
  await goTo(page, 'Your day')
  await expect.poll(async () => (await dayRow(page))?.score).toBeGreaterThan(first ?? 100)
})

test('the evening may go on past four, and it stays the evening of its day', async ({ page }) => {
  await openEvening(page)
  await page.keyboard.press('Escape')
  await page.clock.setFixedTime(new Date('2027-09-11T03:50:00Z'))
  await page.reload()
  await enter(page)
  await page.clock.setFixedTime(new Date('2027-09-11T04:05:00Z'))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(layer(page)).toBeVisible()
  await goTo(page, 'Your day')
  await main(page).click()
  await expect.poll(async () => (await dayRow(page))?.evening_skipped).toBe(false)
  expect(await dayRow(page, TOMORROW)).toBeUndefined()
})

test('what a card has counted is not counted again by the line, and a habit with its name stands there once', async ({ page }) => {
  await openDay(page, { at: '21:30', empty: true })
  await page.getByRole('region', { name: 'Habits' }).getByRole('button', { name: 'Add Read', exact: true }).click()
  await field(page).fill('read 20 pages')
  await page.keyboard.press('Enter')
  const reading = page.getByRole('region', { name: 'Reading' })
  const pages = reading.getByRole('img', { name: '20 pages', exact: true })
  const more = reading.getByRole('button', { name: '+ 10 pages' })
  await more.click()
  await more.click()
  await expect(pages).toBeVisible()
  await enter(page)
  await expect(step(page).getByRole('checkbox')).toHaveCount(1)
  await tick(page, 'Read 20 pages').click()
  await expect(tick(page, 'Read 20 pages')).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(pages).toBeVisible()
})
