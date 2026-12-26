import type { Item, Rows } from '@lifemaxxing/core'
import { expect, type Page } from '@playwright/test'
import { goTo, layer, main, question } from './checkin.ts'
import { dayList, field, openDay } from './day.ts'
import { clickFast, spot } from './hand.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin } from './twin.ts'

// What the morning check-in asks, and where the answers go.

test.use({ timezoneId: 'UTC' })

const place = (page: Page, n: number) => layer(page).locator('.big-things li').nth(n - 1)
const idea = (page: Page, name: string) => layer(page).getByRole('group', { name: 'Ideas' }).getByRole('button', { name, exact: true })

const TODAY = '2027-09-10'
const YESTERDAY = '2027-09-09'
const TOMORROW = '2027-09-11'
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
  await layer(page).getByRole('slider', { name: 'Sleep' }).press('ArrowRight')
  await expect(main(page)).toHaveText('Next')
  await main(page).click()

  await expect(main(page)).toHaveText('Skip')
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

test('the night has the same length and times everywhere', async ({ page }) => {
  await openMorning(page)
  const night = async () => {
    const metric = ((await onTwin(page, 'metrics')) as Rows['metrics'][]).find(({ key }) => key === 'sleep_min')
    const logs = ((await onTwin(page, 'logs')) as Rows['logs'][]).filter((log) => log.metric_id === metric?.id && log.day === TODAY)
    return logs.map(({ value, meta }) => [value, meta])
  }
  const [from, to] = [23 * 60 + 30, 7 * 60]
  expect(await night()).toEqual([[450, { from, to }]])

  // A longer night began earlier, because the owner still got up at 07:00.
  await layer(page).getByRole('slider', { name: 'Sleep' }).press('ArrowRight')
  await expect.poll(night).toEqual([[465, { from: from - 15, to }]])
  await page.keyboard.press('Escape')
  await expect(layer(page)).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Sleep' })).toContainText('23:15 to 07:00')
})

test('with the keys alone', async ({ page }) => {
  await openMorning(page)
  await page.keyboard.press('Enter')
  await expect(question(page)).toHaveText('How do you feel?')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(layer(page).getByRole('radiogroup', { name: 'Energy' }).getByRole('radio', { name: 'Low' })).toBeChecked()
  await page.keyboard.press('Enter')
  await expect(question(page)).toHaveText('Still open from before')
  // A button is only meant when the owner went there.
  await page.keyboard.press('Tab')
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

test('Enter only ever goes on: many leftovers stay where they are, and three big things stay picked', async ({ page }) => {
  await openDay(page, { at: '21:30' })
  const names = ['Wash the car', 'Call the bank', 'Fix the bike']
  await field(page).fill(names.join(', '))
  await field(page).press('Enter')
  await expect(page.getByRole('checkbox', { name: 'Fix the bike' })).toBeVisible()
  await page.clock.setFixedTime(new Date('2027-09-11T09:00:00Z'))
  await page.reload()
  await expect(layer(page)).toBeVisible()

  const walk = async () => {
    for (const name of ['How did you sleep?', 'How do you feel?', 'Still open from before', 'Your 3 big things today']) {
      await expect(question(page)).toHaveText(name)
      if (!name.startsWith('Your')) await page.keyboard.press('Enter')
    }
  }
  await walk()
  for (const name of names) {
    expect(await lineOn(page, name)).toMatchObject({ day: TODAY, status: 'open' })
    await idea(page, name).click()
  }
  await expect(layer(page).locator('.big-things li[data-picked]')).toHaveCount(3)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Morning check-in' }).click()
  await walk()
  await page.keyboard.press('Enter')
  await expect(layer(page)).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Day list' }).getByLabel('Big thing')).toHaveCount(3)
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

test('after a quick "Back" the keys work in the step that came back', async ({ page }) => {
  await openMorning(page)
  const next = await spot(main(page))
  await main(page).click()
  const back = await spot(layer(page).getByRole('button', { name: 'Back' }))
  await goTo(page, 'How did you sleep?', layer(page).getByRole('button', { name: 'Back' }))
  await page.waitForTimeout(500)
  await clickFast(page, [next, back], 40)
  await expect(question(page)).toHaveText('How did you sleep?')
  await page.keyboard.press('ArrowRight')
  await expect(main(page)).toHaveText('Next')
})

test('Enter goes on after an answer that was clicked', async ({ page }) => {
  await openMorning(page)
  await goTo(page, 'Still open from before')
  await layer(page).getByRole('group', { name: 'Send the parcel' }).getByRole('button', { name: 'Today' }).click()
  await page.keyboard.press('Enter')
  await expect(question(page)).toHaveText('Your 3 big things today')
  await expect.poll(() => lineOn(page, 'Send the parcel')).toMatchObject({ day: TODAY })
})

test('what is left over: a second click on the same answer puts it back', async ({ page }) => {
  await openMorning(page)
  await goTo(page, 'Still open from before')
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
  await goTo(page, 'Your 3 big things today')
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
  await goTo(page, 'Your 3 big things today')
  await layer(page).getByRole('textbox').fill('Water the plants')
  await page.keyboard.press('Escape')
  await expect(layer(page)).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Water the plants' })).toBeVisible()
})

test('an answer that was taken back is not lit any more, and the next click counts', async ({ page }) => {
  await openMorning(page)
  await goTo(page, 'Still open from before')
  const pill = (name: string) => layer(page).getByRole('group', { name: 'Send the parcel' }).getByRole('button', { name })
  await pill('Today').click()
  await pill('Later').click()
  await expect(pill('Later')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Control+z')
  await expect(pill('Today')).toHaveAttribute('aria-pressed', 'true')
  await expect(pill('Later')).toHaveAttribute('aria-pressed', 'false')
  await pill('Later').click()
  await expect.poll(() => lineOn(page, 'Send the parcel')).toMatchObject({ day: null, status: 'open' })
  await pill('Later').click()
  await expect.poll(() => lineOn(page, 'Send the parcel')).toMatchObject({ day: YESTERDAY, status: 'open' })

  // What the next step does with it counts as well.
  await main(page).click()
  await idea(page, 'Send the parcel').click()
  await layer(page).getByRole('button', { name: 'Back' }).click()
  await expect(pill('Today')).toHaveAttribute('aria-pressed', 'true')
  await expect(pill('Later')).toHaveAttribute('aria-pressed', 'false')
})

test('a second click on an idea puts it back, also onto a later day and after "Back"', async ({ page }) => {
  await openMorning(page)
  await page.keyboard.press('Escape')
  // Another laptop has planned a line that is due today for tomorrow.
  await page.evaluate(
    ([today, tomorrow]) => {
      const twin = JSON.parse(localStorage.getItem('twin')!)
      Object.assign(
        twin.rows.items.find(({ title }: Item) => title === 'Buy milk'),
        { day: tomorrow, due_day: today },
      )
      localStorage.setItem('twin', JSON.stringify(twin))
    },
    [TODAY, TOMORROW],
  )
  await forgetCopy(page)
  await page.reload()
  await page.getByRole('button', { name: 'Morning check-in' }).click()
  await goTo(page, 'Your 3 big things today')
  for (const [title, day] of [
    ['Buy milk', TOMORROW],
    ['Send the parcel', YESTERDAY],
  ] as const) {
    await idea(page, title).click()
    await expect.poll(() => lineOn(page, title)).toMatchObject({ day: TODAY })
    await idea(page, title).click()
    await expect.poll(() => lineOn(page, title)).toMatchObject({ day, status: 'open' })
    await idea(page, title).click()
    await layer(page).getByRole('button', { name: 'Back' }).click()
    await expect(question(page)).toHaveText('Still open from before')
    await main(page).click()
    await idea(page, title).click()
    await expect.poll(() => lineOn(page, title)).toMatchObject({ day, status: 'open' })
  }
  await expect.poll(() => bigOnes(page)).toEqual([])
})

test('a click beside the panel takes nothing away: the words stay, and so do the keys', async ({ page }) => {
  await openMorning(page)
  await goTo(page, 'How do you feel?')
  const mood = layer(page).getByRole('radiogroup', { name: 'Mood' })
  await mood.getByRole('radio', { name: 'Good' }).click()
  await page.mouse.click(30, 500)
  await page.keyboard.press('Control+z')
  await expect(mood.locator('[aria-checked="true"]')).toHaveCount(0)
  await page.mouse.click(30, 500)
  await page.keyboard.press('Enter')
  await goTo(page, 'Your 3 big things today')
  await page.keyboard.type('report')
  await page.mouse.click(30, 500)
  await expect(layer(page).getByRole('textbox')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(layer(page)).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'report' })).toBeVisible()
})

test('a double click on an X takes one big thing away, not two', async ({ page }) => {
  await openMorning(page)
  await goTo(page, 'Your 3 big things today')
  const picked = layer(page).locator('.big-things li[data-picked]')
  const names = (await layer(page).getByRole('group', { name: 'Ideas' }).getByRole('button').allTextContents()).slice(0, 3)
  for (const name of names) await idea(page, name).click()
  await expect(picked).toHaveCount(3)
  await page.mouse.dblclick(...(await spot(picked.first().getByRole('button'))))
  await expect(picked).toHaveText(names.slice(1))
  // The keys press it as well.
  await picked.last().getByRole('button').focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Enter')
  await expect(picked).toHaveText(names.slice(2))
})

test('words that find no free place become a line of today', async ({ page }) => {
  await openMorning(page)
  await goTo(page, 'Your 3 big things today')
  const names = (await layer(page).getByRole('group', { name: 'Ideas' }).getByRole('button').allTextContents()).slice(0, 3)
  for (const name of names.slice(0, 2)) await idea(page, name).click()
  await layer(page).getByRole('textbox').fill('Paint the fence')
  await idea(page, names[2]!).click()
  await expect(layer(page).getByRole('textbox')).toHaveCount(0)
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
  await expect.poll(() => lineOn(page, 'Paint the fence')).toMatchObject({ day: TODAY, status: 'open' })
  await expect.poll(() => bigOnes(page)).toEqual(names)
})

test('words in the field are still there after a reload', async ({ page }) => {
  await openMorning(page)
  await goTo(page, 'Your 3 big things today')
  await layer(page).getByRole('textbox').fill('Paint the fe')
  await page.reload()
  await expect(layer(page).getByRole('textbox')).toHaveValue('Paint the fe')
  expect(await lineOn(page, 'Paint the fe')).toBeUndefined()
  await layer(page).getByRole('textbox').fill('Paint the fence')
  await main(page).click()
  await expect.poll(() => bigOnes(page)).toEqual(['Paint the fence'])
})

test('after the button that has opened it is gone, the keys go on in the page', async ({ page }) => {
  await openMorning(page)
  await page.keyboard.press('Escape')
  const button = page.getByRole('button', { name: 'Morning check-in' })
  await button.click()
  await page.keyboard.press('Escape')
  await expect(button).toBeFocused()
  await button.click()
  await goTo(page, 'Your 3 big things today')
  await main(page).click()
  await expect(button).toHaveCount(0)
  await expect(page.getByRole('main')).toBeFocused()
})

test('Ctrl+Z takes back one answer after the other', async ({ page }) => {
  await openMorning(page)
  await goTo(page, 'How do you feel?')
  const mood = layer(page).getByRole('radiogroup', { name: 'Mood' })
  await mood.getByRole('radio', { name: 'Good' }).click()
  await mood.getByRole('radio', { name: 'Great' }).click()
  await page.keyboard.press('Control+z')
  await expect(mood.getByRole('radio', { name: 'Good' })).toBeChecked()
  await page.keyboard.press('Control+z')
  await expect(mood.locator('[aria-checked="true"]')).toHaveCount(0)
})
