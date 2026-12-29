import type { Item, Rows } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'
import { countingHand, enter, goTo, layer, main, MOST, onOtherLaptop, question, staysAway, step, steps } from './checkin.ts'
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

test('from what got done to "Good night"', { tag: '@safari' }, async ({ page }) => {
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
  // The words and the end of the check-in are two steps, and the server gets one after the other.
  await expect.poll(() => dayRow(page)).toMatchObject({ good_thing: 'A long walk in the sun', evening_skipped: false, sealed_at: null })
  const row = (await dayRow(page))!
  await expect(layer(page).locator('.score-number > span').first()).toHaveText(String(row.score))
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
  await expect(page.getByText('Day closed')).toBeVisible()
  await expect(headScore(page)).toHaveAccessibleName(`Day score ${row.score} of 100`)
  await expect(page.getByText('1 moved on')).toBeVisible()
})

/** The score as the rings say it, from their words: the average of what is done of each. */
async function averageOfRings(page: Page) {
  const words = await page.getByRole('region', { name: 'Rings' }).locator('.legend small').allTextContents()
  const parts = words.map((text) => {
    const [have, of] = text.split(' of ').map(Number.parseFloat)
    return Math.min(1, have! / of!)
  })
  expect(parts).toHaveLength(3)
  return Math.round((parts.reduce((sum, part) => sum + part, 0) / parts.length) * 100)
}
/** One number, wherever the score of the day stands. */
async function expectOneScore(page: Page) {
  const { score } = (await dayRow(page))!
  expect(score).toBeGreaterThan(0)
  await expect(headScore(page)).toHaveAccessibleName(`Day score ${score} of 100`)
  expect(await averageOfRings(page)).toBe(score)
  return score!
}
/** What was answered about the mood today, by the names of the check-ins. */
async function moods(page: Page) {
  const metric = ((await onTwin(page, 'metrics')) as Rows['metrics'][]).find(({ key }) => key === 'mood')
  const logs = ((await onTwin(page, 'logs')) as Rows['logs'][]).filter((log) => log.metric_id === metric?.id && log.day === TODAY && !log.deleted_at)
  return logs.map(({ value }) => value)
}

test('with the mouse only, everything is answered in a few clicks', async ({ page }) => {
  await openDay(page, { at: '21:30' })
  const { click, count } = countingHand(page)
  await click(page.getByRole('button', { name: 'Close my day' }))
  await expect(question(page)).toHaveText('What got done?')
  const open = await step(page).getByRole('checkbox', { checked: false }).all()
  for (const box of open.toReversed()) if (!(await box.innerText()).includes('Read 20 pages')) await click(box)
  await click(main(page))
  await click(answer(page, 'Read 20 pages', 'Tomorrow'))
  await click(main(page))
  await click(step(page).getByRole('radio', { name: 'Great' }))
  await click(main(page))
  // Without the keys there is nothing to write, so this one is skipped.
  await expect(main(page)).toHaveText('Skip')
  await click(main(page))
  await expect(question(page)).toHaveText('Your day')
  const shown = layer(page).locator('.score-number > span').first()
  await expect.poll(async () => (await dayRow(page))?.score).toBeTruthy()
  await expect(shown).toHaveText(String((await dayRow(page))!.score))
  await click(main(page))

  await expect(layer(page)).toHaveCount(0)
  expect(count()).toBeLessThan(MOST)
  await expectOneScore(page)
  expect(await dayRow(page)).toMatchObject({ evening_skipped: false })
  expect(await lineOn(page, 'Read 20 pages')).toMatchObject({ day: TOMORROW, status: 'open' })
})

test('with the keys only, everything is answered in a few keys', async ({ page }) => {
  await openDay(page, { at: '21:30' })
  const { press, count } = countingHand(page)
  await page.getByRole('button', { name: 'Close my day' }).focus()
  await press('Enter')
  await expect(question(page)).toHaveText('What got done?')
  const boxes = await step(page).getByRole('checkbox').all()
  for (const [i, box] of boxes.entries()) {
    await expect(box).toBeFocused()
    if (!(await box.innerText()).includes('Read 20 pages')) await press('Space')
    if (i < boxes.length - 1) await press('Tab')
  }
  await press('Enter')
  await expect(question(page)).toHaveText('What about the rest?')
  await press('Tab', 'Space', 'Enter')
  await expect(question(page)).toHaveText('How was your day?')
  await press('ArrowLeft', 'Enter')
  await expect(question(page)).toHaveText('One good thing')
  await press('S', 'u', 'n', 'Enter')
  await expect(question(page)).toHaveText('Your day')
  await page.waitForTimeout(700)
  await press('Enter')

  await expect(layer(page)).toHaveCount(0)
  expect(count()).toBeLessThan(MOST)
  await expectOneScore(page)
  expect(await dayRow(page)).toMatchObject({ evening_skipped: false, good_thing: 'Sun' })
  expect(await lineOn(page, 'Read 20 pages')).toMatchObject({ day: TOMORROW, status: 'open' })
  expect(await moods(page)).toContain(5)
})

test('after a reload every step goes on with its answers, and in the end it never opens again', async ({ page, context, browser }) => {
  // It loads the page about ten times.
  test.setTimeout(40_000)
  await openEvening(page)
  const reload = async (name: string) => {
    await page.reload()
    await expect(question(page)).toHaveText(name)
  }
  await tick(page, 'Evening close').click()
  await expect(tick(page, 'Evening close')).toBeChecked()
  await reload('What got done?')
  await expect(tick(page, 'Evening close')).toHaveCount(0)
  await expect.poll(async () => (await lineOn(page, 'Evening close'))?.status).toBe('done')
  await main(page).click()

  await answer(page, 'Read 20 pages', 'Later').click()
  await reload('What about the rest?')
  await expect(layer(page)).toContainText('All of it has its place now.')
  await expect(main(page)).toHaveText('Next')
  await main(page).click()

  await step(page).getByRole('radio', { name: 'Low' }).click()
  await reload('How was your day?')
  await expect(step(page).getByRole('radio', { name: 'Low' })).toBeChecked()
  await main(page).click()

  await layer(page).getByRole('textbox').fill('A long walk')
  await reload('One good thing')
  await expect(layer(page).getByRole('textbox')).toHaveValue('A long walk')
  await main(page).click()

  await expect(question(page)).toHaveText('Your day')
  await expect.poll(async () => (await dayRow(page))?.evening_skipped).toBe(false)
  const { score } = (await dayRow(page))!
  await reload('Your day')
  await expect(layer(page).locator('.score-number > span').first()).toHaveText(String(score))
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
  expect(await dayRow(page)).toMatchObject({ evening_skipped: false, good_thing: 'A long walk', score })

  await page.reload()
  await staysAway(page)
  const tab = await context.newPage()
  await openDay(tab, { at: '21:35' })
  await staysAway(tab)
  const laptop = await onOtherLaptop(page, browser)
  await staysAway(laptop)
  for (const one of [page, tab, laptop]) {
    await expect(one.getByText('Day closed')).toBeVisible()
    await expect(one.getByRole('button', { name: 'Close my day' })).toHaveCount(0)
  }
})

test('the mood of the morning and the one of the evening are both there at the end of the day', async ({ page }) => {
  await openDay(page, { at: '08:00', morning: true })
  await goTo(page, 'How do you feel?')
  await layer(page).getByRole('radiogroup', { name: 'Mood' }).getByRole('radio', { name: 'Low' }).click()
  await goTo(page, 'Your 3 big things today')
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)

  await page.clock.setFixedTime(new Date(`${TODAY}T21:30:00Z`))
  await page.reload()
  await enter(page)
  await goTo(page, 'How was your day?')
  await expect(step(page).getByRole('radio', { checked: true })).toHaveCount(0)
  await step(page).getByRole('radio', { name: 'Great' }).click()
  await goTo(page, 'Your day')
  await main(page).click()
  await expect.poll(() => moods(page)).toEqual([2, 5])
  expect((await dayRow(page))?.facts).toMatchObject({ felt: { morning_mood: 2, evening_mood: 5 } })
  await expectOneScore(page)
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
