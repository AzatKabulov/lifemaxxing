import { dialPlace } from '@lifemaxxxing/core'
import { expect, type Locator, type Page } from '@playwright/test'
import { field, message, openDay, sheet, undo } from './day.ts'
import { clickFast, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin } from './twin.ts'

// Sleep, Move my body and Reading.

test.use({ timezoneId: 'UTC' })

type Name = 'Sleep' | 'Move my body' | 'Reading'
const card = (page: Page, name: Name) => page.getByRole('region', { name, exact: true })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const rings = (page: Page) => page.getByRole('region', { name: 'Rings' })
const score = (page: Page) => page.getByRole('img', { name: /^Day score/ })
const day = (page: Page, name: RegExp) => page.getByRole('radio', { name }).first()
const openYesterday = (page: Page) => day(page, /^Thursday, 9/).click()
const openTomorrow = (page: Page) => day(page, /^Saturday, 11/).click()
const NOT_YET = 'That day has not come yet.'

const dial = (page: Page) => page.getByRole('slider', { name: 'Sleep' })
const steps = (page: Page) => card(page, 'Move my body').getByRole('img', { name: /steps?$/ })
const typedSteps = (page: Page) => card(page, 'Move my body').getByRole('textbox', { name: 'Steps' })
const pages = (page: Page) => card(page, 'Reading').getByRole('img', { name: /pages?$/ })

/** What the server has for something that is counted, one log after the other. */
async function logs(page: Page, key: string) {
  const metric = (await onTwin(page, 'metrics')).find((row) => 'key' in row && row.key === key)
  const all = (await onTwin(page, 'logs')) as { metric_id: string; deleted_at: string | null; day: string; value: number; meta: object }[]
  return all.filter((log) => log.metric_id === metric?.id && !log.deleted_at)
}
const values = async (page: Page, key: string, on = '2027-09-10') => (await logs(page, key)).filter((log) => log.day === on).map(({ value }) => value)

/** Where the handle stands for a night of this length. */
async function handle(page: Page, minutes: number) {
  const turn = Math.PI * (1 - dialPlace(minutes, { from: 420, to: 540 }))
  return spot(dial(page), (290 + 205 * Math.cos(turn)) / 580, (272 - 205 * Math.sin(turn)) / 284)
}

/** Pulls the handle there and holds it. */
async function pull(page: Page, from: number, to: number) {
  await dial(page).scrollIntoViewIfNeeded()
  await page.mouse.move(...(await handle(page, from)))
  await page.mouse.down()
  await page.mouse.move(...(await handle(page, to)), { steps: 12 })
}

const fromTheServer = async (page: Page) => {
  await forgetCopy(page)
  await page.reload()
  await rings(page).waitFor()
}

test.describe('sleep', () => {
  test('only the number moves while the dial is pulled, and letting go is one step', async ({ page }) => {
    await openDay(page, { empty: true })
    await still(page)
    await expect(card(page, 'Sleep')).toContainText('Goal: 7 to 9 hours')
    await expect(dial(page)).toHaveAttribute('aria-valuetext', 'Not logged yet')
    await pull(page, 300, 450)
    await expect(dial(page)).toHaveAttribute('aria-valuenow', '450')
    await expect(card(page, 'Sleep')).toContainText('On track')
    expect(await logs(page, 'sleep_min')).toEqual([])
    await page.mouse.up()
    await expect.poll(() => values(page, 'sleep_min')).toEqual([450])

    // Nobody said a time, so none is made up.
    await expect(card(page, 'Sleep')).toContainText('Add the times')
    expect((await logs(page, 'sleep_min'))[0]!.meta).toEqual({})

    await pull(page, 450, 345)
    await page.mouse.up()
    await expect(card(page, 'Sleep')).toContainText('Under your goal')
    await expect.poll(() => values(page, 'sleep_min')).toEqual([345])
    await fromTheServer(page)
    await expect(dial(page)).toHaveAttribute('aria-valuetext', '5 h 45 min, fair')
  })

  test('Undo takes back one pull at a time', async ({ page }) => {
    await openDay(page, { empty: true })
    await still(page)
    await pull(page, 300, 450)
    await page.mouse.up()
    await pull(page, 450, 600)
    await page.mouse.up()
    await expect(card(page, 'Sleep')).toContainText('Long night')
    await page.keyboard.press('Control+z')
    await expect(dial(page)).toHaveAttribute('aria-valuenow', '450')
    await expect(message(page)).toContainText('Undone: Sleep, 10 h')
    await page.keyboard.press('Control+z')
    await expect(dial(page)).toHaveAttribute('aria-valuetext', 'Not logged yet')
    await expect(card(page, 'Sleep')).not.toContainText('On track')
  })

  test('twenty fast keys are one step, and Esc lets go without a change', async ({ page }) => {
    await openDay(page, { empty: true })
    await dial(page).focus()
    for (let i = 0; i < 20; i += 1) await page.keyboard.press('ArrowRight')
    // The first key takes the goal, the others go on from there.
    await expect(dial(page)).toHaveAttribute('aria-valuenow', '705')
    await expect.poll(() => values(page, 'sleep_min')).toEqual([705])
    await page.keyboard.press('ArrowLeft')
    await expect(dial(page)).toHaveAttribute('aria-valuenow', '690')
    await page.keyboard.press('Escape')
    await expect(dial(page)).toHaveAttribute('aria-valuenow', '705')
    await page.keyboard.press('Control+z')
    await expect(dial(page)).toHaveAttribute('aria-valuetext', 'Not logged yet')
  })

  test('keys count for their own day, also when another one opens right after them', async ({ page }) => {
    await openDay(page, { empty: true })
    await openYesterday(page)
    await dial(page).focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await page.evaluate(() => history.back())
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Friday, 10 September')
    await expect.poll(() => values(page, 'sleep_min', '2027-09-09')).toEqual([435])
    expect(await values(page, 'sleep_min')).toEqual([])
    await expect(dial(page)).toHaveAttribute('aria-valuetext', 'Not logged yet')
  })

  test('a night across midnight: the times make the length, and the dial moves the beginning', async ({ page }) => {
    await openDay(page, { empty: true })
    await openYesterday(page)
    await button(page, 'Add the times').click()
    await expect(sheet(page)).toContainText('The night before yesterday')
    await sheet(page).getByRole('textbox', { name: 'Fell asleep' }).fill('23:30')
    await expect(sheet(page)).toContainText('With both times, the night counts.')
    await sheet(page).getByRole('textbox', { name: 'Got up' }).fill('7')
    await expect(sheet(page)).toContainText('That makes 7 h 30 min.')
    await button(page, 'OK').click()
    await expect(message(page)).toContainText('Sleep, 23:30 to 07:00')
    await expect(card(page, 'Sleep')).toContainText('23:30 to 07:00')
    await expect(dial(page)).toHaveAttribute('aria-valuenow', '450')

    // The next night starts with the same time of getting up.
    await page.getByRole('button', { name: 'Back to today' }).click()
    await still(page)
    await pull(page, 420, 480)
    await expect(card(page, 'Sleep')).toContainText('23:00 to 07:00')
    await pull(page, 480, 375)
    await expect(card(page, 'Sleep')).toContainText('00:45 to 07:00')
    await page.mouse.up()
    await expect.poll(async () => (await logs(page, 'sleep_min')).map(({ value, meta }) => [value, meta])).toEqual([
      [450, { from: 1410, to: 420 }],
      [375, { from: 45, to: 420 }],
    ])
    await fromTheServer(page)
    await expect(card(page, 'Sleep')).toContainText('00:45 to 07:00')
  })

  test('one time is enough when the length is known, and a slip of the hand is not saved', async ({ page }) => {
    await openDay(page, { empty: true })
    await field(page).fill('slept 7h30')
    await page.keyboard.press('Enter')
    await button(page, 'Add the times').click()
    const [asleep, up] = ['Fell asleep', 'Got up'].map((name) => sheet(page).getByRole('textbox', { name }))
    await up!.fill('7')
    await expect(asleep!).toHaveValue('23:30')
    await asleep!.fill('11:00')
    await expect(sheet(page)).toContainText('That would be 20 h.')
    await button(page, 'OK').click()
    await expect(sheet(page)).toBeVisible()
    await asleep!.fill('23')
    await page.keyboard.press('Enter')
    await expect(sheet(page)).toHaveCount(0)
    await expect(card(page, 'Sleep')).toContainText('23:00 to 07:00')
    await undo(page)
    await expect(card(page, 'Sleep')).toContainText('Add the times')
    await expect(dial(page)).toHaveAttribute('aria-valuenow', '450')
  })

  test('a new goal changes the words, the chip and the dial at once, and only from that day on', async ({ page }) => {
    await openDay(page, { empty: true })
    await field(page).fill('slept 7h, slept 7h yesterday')
    await page.keyboard.press('Enter')
    await expect(card(page, 'Sleep')).toContainText('On track')
    await button(page, 'Goal and times').click()
    await sheet(page).getByRole('textbox', { name: 'At least' }).fill('7.5')
    await page.keyboard.press('Escape')
    await expect(message(page)).toContainText('Your goal is 7:30 to 9 hours now')
    await expect(card(page, 'Sleep')).toContainText('Goal: 7:30 to 9 hours')
    await expect(card(page, 'Sleep')).toContainText('Under your goal')
    await expect(dial(page)).toHaveAttribute('aria-valuetext', '7 h, fair')
    await openYesterday(page)
    await expect(card(page, 'Sleep')).toContainText('On track')
    await expect(card(page, 'Sleep')).toContainText('Goal: 7 to 9 hours')
  })
})

test.describe('moving', () => {
  test('ten fast clicks on plus count ten times, and each can be taken back', async ({ page }) => {
    await openDay(page, { empty: true })
    await still(page)
    const plus = button(page, '500 steps more')
    await plus.scrollIntoViewIfNeeded()
    const place = await spot(plus)
    await clickFast(page, Array.from({ length: 10 }, () => place), 60)
    await expect(steps(page)).toHaveAccessibleName('5000 steps')
    await expect(card(page, 'Move my body').getByRole('progressbar', { name: 'Steps' })).toHaveAttribute('aria-valuenow', '63')
    await page.keyboard.press('Control+z')
    await expect(steps(page)).toHaveAccessibleName('4500 steps')
    await button(page, '500 steps less').click()
    await expect(steps(page)).toHaveAccessibleName('4000 steps')
    await expect.poll(() => values(page, 'steps')).toEqual([4000])
  })

  test('a typed number is saved once it is finished, and holding plus is one step', async ({ page }) => {
    await openDay(page, { empty: true })
    await typedSteps(page).click()
    await page.keyboard.type('6240', { delay: 40 })
    await expect(steps(page)).toHaveAccessibleName('6240 steps')
    await page.waitForTimeout(900)
    expect(await logs(page, 'steps')).toEqual([])
    await page.keyboard.press('Enter')
    await expect.poll(() => values(page, 'steps')).toEqual([6240])

    await still(page)
    await page.mouse.move(...(await spot(button(page, '500 steps more'))))
    await page.mouse.down()
    await page.waitForTimeout(900)
    expect(await values(page, 'steps')).toEqual([6240])
    await page.mouse.up()
    await expect.poll(async () => (await values(page, 'steps'))[0]).toBeGreaterThan(7500)
    await page.keyboard.press('Control+z')
    await expect(steps(page)).toHaveAccessibleName('6240 steps')
    await expect.poll(() => values(page, 'steps')).toEqual([6240])
    await fromTheServer(page)
    await expect(steps(page)).toHaveAccessibleName('6240 steps')
  })

  test('nonsense is not saved, and the number stays', async ({ page }) => {
    await openDay(page, { empty: true })
    await typedSteps(page).fill('4000')
    await page.keyboard.press('Enter')
    await typedSteps(page).fill('many')
    await page.keyboard.press('Tab')
    await expect(card(page, 'Move my body')).toContainText('That is not a number. Try 6000')
    await typedSteps(page).fill('')
    await page.keyboard.press('Tab')
    await expect(typedSteps(page)).toHaveValue('4000')
    await expect.poll(() => values(page, 'steps')).toEqual([4000])
  })

  test('a tap ticks the open line, with its minutes, the ring and the score, and Undo takes all of it back', async ({ page }) => {
    await openDay(page, { empty: true })
    await field(page).fill('gym 2pm, read 20 pages')
    await page.keyboard.press('Enter')
    const move = card(page, 'Move my body')
    await expect(move).toContainText('No workout yet')
    await expect(rings(page)).toContainText('0 of 2 done')
    await expect(score(page)).toHaveAccessibleName(/nothing logged yet/)
    await move.getByRole('button', { name: /^Gym/ }).click()
    await expect(page.locator('.effect-pop')).toHaveText('+1')
    await expect(move).toContainText('60 min workout')
    await expect(rings(page)).toContainText('1 of 2 done')
    // Half of the plan, and no water yet: (50 + 0) / 2.
    await expect(score(page)).toHaveAccessibleName('Day score 25 of 100')
    await expect(page.getByRole('button', { name: 'Done (1)' })).toBeVisible()

    await move.getByRole('button', { name: /^Gym/ }).click()
    await expect(message(page)).toContainText('"Gym" is done already.')
    await expect(rings(page)).toContainText('1 of 2 done')

    await page.keyboard.press('Control+z')
    await expect(move).toContainText('No workout yet')
    await expect(rings(page)).toContainText('0 of 2 done')
    await expect(score(page)).toHaveAccessibleName(/nothing logged yet/)
  })

  test('four fast taps count four workouts, and they are still there on another laptop', async ({ page }) => {
    await openDay(page)
    await still(page)
    const move = card(page, 'Move my body')
    await move.scrollIntoViewIfNeeded()
    const spots = await Promise.all([/^Walk/, /^Run/, /^Gym/, /^Yoga/].map((name) => spot(move.getByRole('button', { name }), 0.3)))
    await clickFast(page, spots, 100)
    await expect(move).toContainText('2 h 30 min workout')
    await expect(rings(page)).toContainText('7 of 10 done')
    await expect.poll(() => values(page, 'workout_min')).toHaveLength(4)
    await fromTheServer(page)
    await expect(move).toContainText('2 h 30 min workout')
  })

  test('goals: steps change the bar at once, and a workout can get its first one', async ({ page }) => {
    await openDay(page, { empty: true })
    const move = card(page, 'Move my body')
    await field(page).fill('4000 steps')
    await page.keyboard.press('Enter')
    await expect(move.getByRole('progressbar', { name: 'Steps' })).toHaveAttribute('aria-valuenow', '50')
    await button(page, 'Goals for moving').click()
    await expect(sheet(page).getByRole('textbox', { name: 'Workout a day' })).toHaveValue('')
    await sheet(page).getByRole('textbox', { name: 'Steps a day' }).fill('5000')
    await sheet(page).getByRole('textbox', { name: 'Workout a day' }).fill('45')
    await button(page, 'Close').click()
    await expect(message(page)).toContainText('Your goals changed')
    await expect(move).toContainText('of 5000 steps')
    await expect(move.getByRole('progressbar', { name: 'Steps' })).toHaveAttribute('aria-valuenow', '80')
    await expect(move).toContainText('0 of 45 min workout')
    await undo(page)
    await expect(move).toContainText('of 8000 steps')
    await expect(move).toContainText('No workout yet')
  })
})

// The first line of an empty day makes the list above higher. The cards have to stay below the hand then.
for (const [width, height] of [[1920, 950], [1440, 900], [1280, 720], [1024, 1366], [900, 700], [390, 844]] as const) {
  test(`fast taps on an empty day all hit what was there, ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openDay(page, { empty: true })
    const pills = [/^Walk/, /^Run/, /^Gym/, /^Yoga/].map((name) => card(page, 'Move my body').getByRole('button', { name }))
    await pills[3]!.scrollIntoViewIfNeeded()
    await still(page)
    await clickFast(page, await Promise.all(pills.map((pill) => spot(pill, 0.3))), 100)
    await expect(card(page, 'Move my body')).toContainText('2 h 30 min workout')
    await expect(rings(page)).toContainText('4 of 4 done')

    const ten = button(page, '+ 10 pages')
    await ten.scrollIntoViewIfNeeded()
    await still(page)
    const [place, less] = [await spot(ten), await spot(button(page, 'Fewer pages'))]
    await clickFast(page, [place, place, less, place], 100)
    await expect(pages(page)).toHaveAccessibleName('29 pages')
    await expect.poll(async () => (await values(page, 'pages')).reduce((sum, value) => sum + value, 0)).toBe(29)
  })
}

test.describe('reading', () => {
  test('ten fast clicks count ten pages, and Undo takes them back one by one', async ({ page }) => {
    await openDay(page, { empty: true })
    await still(page)
    const more = button(page, 'More pages')
    await more.scrollIntoViewIfNeeded()
    const place = await spot(more)
    await clickFast(page, Array.from({ length: 10 }, () => place), 60)
    await expect(pages(page)).toHaveAccessibleName('10 pages')
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Control+z')
    await expect(pages(page)).toHaveAccessibleName('8 pages')
    await button(page, '+ 10 pages').click()
    await expect(pages(page)).toHaveAccessibleName('18 pages')
    await expect.poll(() => values(page, 'pages')).toEqual([...Array.from({ length: 8 }, () => 1), 10])
    await fromTheServer(page)
    await expect(pages(page)).toHaveAccessibleName('18 pages')
  })

  test('while a button is held only the number runs, and letting go is one log', async ({ page }) => {
    await openDay(page, { empty: true })
    await still(page)
    const count = async () => Number.parseInt((await pages(page).getAttribute('aria-label')) ?? '', 10)
    const more = button(page, 'More pages')
    await more.scrollIntoViewIfNeeded()
    await page.mouse.move(...(await spot(more)))
    await page.mouse.down()
    await expect.poll(count).toBeGreaterThan(5)
    expect(await logs(page, 'pages')).toEqual([])
    await page.mouse.up()
    const reached = await count()
    await expect.poll(() => values(page, 'pages')).toEqual([reached])

    // Down to 0 and not further, however long it is held.
    await page.mouse.move(...(await spot(button(page, 'Fewer pages'))))
    await page.mouse.down()
    await expect.poll(count).toBe(0)
    await page.waitForTimeout(200)
    await page.mouse.up()
    await expect.poll(() => values(page, 'pages')).toEqual([reached, -reached])
    await page.keyboard.press('Control+z')
    await expect.poll(count).toBe(reached)
  })

  for (const key of ['Enter', 'Space']) {
    test(`holding ${key} is one step like holding the mouse, and a short press is saved at once`, async ({ page }) => {
      await openDay(page, { empty: true })
      const count = async () => Number.parseInt((await pages(page).getAttribute('aria-label')) ?? '', 10)
      /** A keyboard says the same key again and again while it is held. */
      const hold = async () => {
        for (let i = 0; i < 30; i += 1) {
          await page.keyboard.down(key)
          await page.waitForTimeout(33)
        }
      }
      await button(page, 'More pages').focus()
      await page.keyboard.press(key)
      await expect.poll(() => values(page, 'pages')).toEqual([1])

      await hold()
      expect(await count()).toBeGreaterThan(4)
      expect(await values(page, 'pages')).toEqual([1])
      // Another key on the way doesn't matter: it is let go all the same.
      await page.keyboard.down('Control')
      await page.keyboard.up(key)
      await page.keyboard.up('Control')
      const reached = await count()
      await expect.poll(() => values(page, 'pages')).toEqual([1, reached - 1])
      await page.waitForTimeout(400)
      expect(await count()).toBe(reached)

      // Down to 0 and not further. The focus leaves before the key is let go.
      await button(page, 'Fewer pages').focus()
      await hold()
      await expect.poll(count).toBe(0)
      await button(page, 'Goal for reading').focus()
      await expect.poll(() => values(page, 'pages')).toEqual([1, reached - 1, -reached])
      await page.keyboard.up(key)
      await expect(sheet(page)).toHaveCount(0)

      // This one doesn't run. However long it is held, it is one press.
      await button(page, '+ 10 pages').focus()
      await hold()
      await page.keyboard.up(key)
      await expect.poll(() => values(page, 'pages')).toEqual([1, reached - 1, -reached, 10])

      for (const before of [0, reached, 1, 0]) {
        await page.keyboard.press('Control+z')
        await expect.poll(count).toBe(before)
      }
    })
  }

  test('a line that counts pages and the card say the same', async ({ page }) => {
    await openDay(page)
    await page.getByRole('checkbox', { name: 'Read 20 pages' }).click()
    await expect(pages(page)).toHaveAccessibleName('20 pages')
    await expect(card(page, 'Reading').getByRole('progressbar', { name: 'Pages' })).toHaveAttribute('aria-valuenow', '100')
    await button(page, 'Fewer pages').click()
    await expect(pages(page)).toHaveAccessibleName('19 pages')
    await page.getByRole('button', { name: /^Done \(/ }).click()
    // For a moment it is still leaving the list, and there twice.
    const line = page.getByRole('checkbox', { name: 'Read 20 pages' })
    await expect(line).toHaveCount(1)
    await line.click()
    await expect(pages(page)).toHaveAccessibleName('0 pages')
    await button(page, 'More pages').click()
    await expect(pages(page)).toHaveAccessibleName('1 page')
  })
})

test('the number shines once when a click reaches the goal, but not on a past day', async ({ page }) => {
  await openDay(page, { empty: true })
  await page.evaluate(() => {
    const seen = { rays: 0 }
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes) for (const node of addedNodes) if ((node as Element).className === 'effect-ray') seen.rays += 1
    }).observe(document.body, { childList: true, subtree: true })
    Object.assign(window, { seen })
  })
  const rays = () => page.evaluate(() => (window as unknown as { seen: { rays: number } }).seen.rays)
  const ten = button(page, '+ 10 pages')
  await ten.click()
  expect(await rays()).toBe(0)
  await ten.click()
  await expect.poll(rays).toBe(10)
  await ten.click()
  await typedSteps(page).fill('7900')
  await page.keyboard.press('Enter')
  expect(await rays()).toBe(10)
  await button(page, '500 steps more').click()
  await expect.poll(rays).toBe(20)

  await openYesterday(page)
  await ten.click()
  await ten.click()
  await expect(pages(page)).toHaveAccessibleName('20 pages')
  expect(await rays()).toBe(20)
})

test('a habit that counts pages, the third ring and the score go along with the card', async ({ page }) => {
  await openDay(page, { empty: true })
  await expect.poll(async () => (await onTwin(page, 'metrics')).length).toBeGreaterThan(5)
  await page.evaluate(() => {
    const twin = JSON.parse(localStorage.getItem('twin')!)
    const metric = twin.rows.metrics.find((row: { key: string }) => row.key === 'pages')
    const kept = { user_id: metric.user_id, created_at: metric.created_at, updated_at: metric.updated_at, deleted_at: null }
    const empty = { area_id: null, weekdays: null, times_per_week: null, at_min: null, amount: null, dose: null, look: {}, card: null, sort: 1 }
    const id = '00000000-0000-4000-8000-0000000000aa'
    twin.rows.habits = [{ id, ...kept, ...empty, name: 'Read', icon: '', metric_id: metric.id, kind: 'build', start_day: '2027-09-01', end_day: null }]
    localStorage.setItem('twin', JSON.stringify(twin))
  })
  await fromTheServer(page)
  await expect(rings(page)).toContainText('0 of 1 done')
  await button(page, '+ 10 pages').click()
  await expect(rings(page)).toContainText('0 of 1 done')
  await button(page, '+ 10 pages').click()
  await expect(rings(page)).toContainText('1 of 1 done')
  await expect(score(page)).toHaveAccessibleName(/50/)
  await page.keyboard.press('Control+z')
  await expect(rings(page)).toContainText('0 of 1 done')
  await expect(score(page)).toHaveAccessibleName(/\b0/)

  // A lower goal is reached at once.
  await button(page, 'Goal for reading').click()
  await sheet(page).getByRole('textbox', { name: 'Pages a day' }).fill('10')
  await button(page, 'OK').click()
  await expect(card(page, 'Reading')).toContainText('of 10 pages')
  await expect(rings(page)).toContainText('1 of 1 done')
  await expect(score(page)).toHaveAccessibleName(/50/)
})

test('all of it works with the keys only', async ({ page }) => {
  await openDay(page, { empty: true })
  await button(page, 'Goal and times').focus()
  await page.keyboard.press('Tab')
  await expect(dial(page)).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Tab')
  await expect(button(page, 'Add the times')).toBeFocused()
  await page.keyboard.press('Enter')
  await sheet(page).getByRole('textbox', { name: 'Got up' }).focus()
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(card(page, 'Sleep')).toContainText('00:00 to 07:00')

  await typedSteps(page).focus()
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Tab')
  await expect(card(page, 'Move my body').getByRole('button', { name: /^Walk/ })).toBeFocused()
  await page.keyboard.press('Space')
  await expect(card(page, 'Move my body')).toContainText('30 min workout')
  await expect.poll(() => values(page, 'steps')).toEqual([2000])

  await button(page, 'More pages').focus()
  for (let i = 0; i < 3; i += 1) await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Space')
  await expect(pages(page)).toHaveAccessibleName('13 pages')
})

const SHEETS = [
  { name: 'Sleep', opener: 'Goal and times', label: 'At most', typed: ['9:30', '9:45', '10', '10:15', '10:30'], words: (typed: string) => `7 to ${typed} hours` },
  { name: 'Move my body', opener: 'Goals for moving', label: 'Steps a day', typed: ['6000', '6500', '7000', '7500', '9000'], words: (typed: string) => `${typed} steps` },
  { name: 'Reading', opener: 'Goal for reading', label: 'Pages a day', typed: ['30', '31', '32', '33', '34'], words: (typed: string) => `${typed} pages` },
] as const

for (const { name, opener: called, label, typed, words } of SHEETS) {
  test(`the sheet of "${name}" keeps what was changed, however it closes, and gives the keys back`, async ({ page }) => {
    await openDay(page, { empty: true })
    const opener = button(page, called)
    const ways: (() => Promise<void>)[] = [
      () => button(page, 'OK').click(),
      () => button(page, 'Close').click(),
      () => page.keyboard.press('Escape'),
      () => page.keyboard.press('Enter'),
      () => page.mouse.click(200, 400),
    ]
    for (const [i, close] of ways.entries()) {
      await opener.click()
      await sheet(page).getByRole('textbox', { name: label }).fill(typed[i]!)
      await close()
      await expect(sheet(page)).toHaveCount(0)
      await expect(card(page, name)).toContainText(words(typed[i]!))
      await expect(message(page).last()).toContainText(`Your goal is ${words(typed[i]!)} now`)
      await expect(opener).toBeFocused()
    }
    await undo(page)
    await expect(card(page, name)).toContainText(words(typed[3]))

    // Without a change there is nothing to say, and nothing to take back.
    await opener.click()
    await expect(sheet(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toHaveCount(0)
    await expect(message(page)).toBeEmpty()
    await expect(card(page, name)).toContainText(words(typed[3]))
  })
}

/** The goals the server has for something, and since when each one counts. */
const goals = async (page: Page, key: string) => {
  const metric = (await onTwin(page, 'metrics')).find((row) => 'key' in row && row.key === key)
  const all = (await onTwin(page, 'metric_targets')) as { metric_id: string; from_day: string; value: number; value_to: number | null }[]
  return all.filter(({ metric_id }) => metric_id === metric?.id).map(({ from_day, value, value_to }) => [from_day, value, value_to])
}
const nights = async (page: Page) => (await logs(page, 'sleep_min')).map(({ day: on, value, meta }) => [on, value, meta])
const box = (page: Page, name: string) => sheet(page).getByRole('textbox', { name })
const goOn = async (page: Page, to: string) => {
  await page.clock.setFixedTime(new Date(to))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
}
const heading = (page: Page) => page.getByRole('heading', { level: 1 })

/** Friday, and "Back" leads to Thursday. */
const openFriday = async (page: Page) => {
  await openDay(page, { empty: true, path: '/?day=2027-09-09' })
  await day(page, /^Friday, 10/).click()
  await expect(heading(page)).toHaveText('Friday, 10 September')
}

test.describe('another day opens under a sheet', () => {
  test('goals: with "Back" they stay, and count for the day they were typed for', async ({ page }) => {
    await openFriday(page)
    await button(page, 'Goals for moving').click()
    await box(page, 'Steps a day').fill('6000')
    await page.goBack()
    await expect(heading(page)).toHaveText('Yesterday')
    await expect(box(page, 'Steps a day')).toHaveValue('6000')
    await box(page, 'Workout a day').fill('45')
    await expect(sheet(page)).not.toContainText('It counts from')
    await button(page, 'OK').click()
    await expect(message(page)).toContainText('Your goals changed')
    await expect.poll(() => goals(page, 'steps')).toContainEqual(['2027-09-10', 6000, null])
    await expect.poll(() => goals(page, 'workout_min')).toEqual([['2027-09-10', 45, null]])
    await expect(card(page, 'Move my body')).toContainText('of 8000 steps')
    await day(page, /^Friday, 10/).click()
    await expect(card(page, 'Move my body')).toContainText('of 6000 steps')
  })

  test('goals: a new day begins and they stay with the old one, but a sheet without a change goes along', async ({ page }) => {
    await openDay(page, { empty: true, at: '03:59' })
    await button(page, 'Goals for moving').click()
    await box(page, 'Steps a day').fill('6000')
    await goOn(page, '2027-09-10T04:00:00Z')
    await expect(sheet(page)).toContainText('It counts from yesterday on.')
    await expect(box(page, 'Steps a day')).toHaveValue('6000')
    await page.keyboard.press('Escape')
    await expect.poll(() => goals(page, 'steps')).toContainEqual(['2027-09-09', 6000, null])

    // What was typed and taken out again is no change.
    await button(page, 'Goals for moving').click()
    await box(page, 'Workout a day').fill('30')
    await box(page, 'Workout a day').fill('')
    await goOn(page, '2027-09-11T09:00:00Z')
    await expect(day(page, /^Saturday, 11/)).toBeChecked()
    await expect(sheet(page)).not.toContainText('It counts from')
    await box(page, 'Workout a day').fill('45')
    await page.keyboard.press('Escape')
    await expect.poll(() => goals(page, 'workout_min')).toEqual([['2027-09-11', 45, null]])
  })

  test('sleep: with "Back" both times, the length and the goal are saved for the same day', async ({ page }) => {
    await openFriday(page)
    await button(page, 'Goal and times').click()
    await box(page, 'Fell asleep').fill('23:30')
    await box(page, 'At most').fill('10')
    await page.goBack()
    await expect(heading(page)).toHaveText('Yesterday')
    await expect(sheet(page)).toContainText('Last night')
    await expect(box(page, 'Fell asleep')).toHaveValue('23:30')
    await box(page, 'Got up').fill('7')
    await expect(sheet(page)).toContainText('That makes 7 h 30 min.')
    await button(page, 'OK').click()
    await expect(message(page)).toContainText('Sleep changed')
    await expect.poll(() => nights(page)).toEqual([['2027-09-10', 450, { from: 1410, to: 420 }]])
    await expect.poll(() => goals(page, 'sleep_min')).toContainEqual(['2027-09-10', 420, 600])
    expect((await goals(page, 'sleep_min')).filter(([from]) => from === '2027-09-09')).toEqual([])
    await expect(dial(page)).toHaveAttribute('aria-valuetext', 'Not logged yet')
    await expect(card(page, 'Sleep')).toContainText('Goal: 7 to 9 hours')
    await day(page, /^Friday, 10/).click()
    await expect(card(page, 'Sleep')).toContainText('23:30 to 07:00')
    await expect(card(page, 'Sleep')).toContainText('Goal: 7 to 10 hours')
  })

  test('sleep: a new day begins and the night stays with the old one, but a sheet without a change goes along', async ({ page }) => {
    await openDay(page, { empty: true, at: '03:59' })
    await button(page, 'Goal and times').click()
    await box(page, 'Fell asleep').fill('23')
    await goOn(page, '2027-09-10T04:00:00Z')
    await expect(sheet(page)).toContainText('The night before yesterday')
    await expect(box(page, 'Fell asleep')).toHaveValue('23')
    await box(page, 'Got up').fill('3:30')
    await page.keyboard.press('Escape')
    await expect(message(page)).toContainText('Sleep, 23:00 to 03:30')
    await expect.poll(() => nights(page)).toEqual([['2027-09-09', 270, { from: 1380, to: 210 }]])
    await expect(dial(page)).toHaveAttribute('aria-valuetext', 'Not logged yet')

    await button(page, 'Goal and times').click()
    await expect(sheet(page)).toContainText('Last night')
    await goOn(page, '2027-09-11T09:00:00Z')
    await expect(day(page, /^Saturday, 11/)).toBeChecked()
    await expect(sheet(page)).toContainText('Last night')
    await box(page, 'Fell asleep').fill('22')
    await box(page, 'Got up').fill('6')
    await page.keyboard.press('Escape')
    await expect.poll(() => nights(page)).toContainEqual(['2027-09-11', 480, { from: 1320, to: 360 }])
    expect(await nights(page)).toHaveLength(2)
  })

  test('sleep: the laptop is closed at night with the sheet open, and the next morning nothing is saved twice', async ({ page }) => {
    await openDay(page, { empty: true, at: '23:59' })
    await button(page, 'Goal and times').click()
    await box(page, 'Fell asleep').fill('23:30')
    await box(page, 'Got up').fill('7')
    const night = ['2027-09-10', 450, { from: 1410, to: 420 }]
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect.poll(() => nights(page)).toEqual([night])
    await page.evaluate(() => Reflect.deleteProperty(document, 'hidden'))
    await goOn(page, '2027-09-11T09:00:00Z')
    await expect(sheet(page)).toContainText('The night before yesterday')
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toHaveCount(0)
    await expect(dial(page)).toHaveAttribute('aria-valuetext', 'Not logged yet')
    await button(page, '+ 10 pages').click()
    await expect.poll(() => values(page, 'pages', '2027-09-11')).toEqual([10])
    expect(await nights(page)).toEqual([night])
  })
})

test('a past day can be filled in, and today does not change', async ({ page }) => {
  await openDay(page, { empty: true })
  await openYesterday(page)
  await still(page)
  await pull(page, 300, 480)
  await page.mouse.up()
  await button(page, '500 steps more').click()
  await card(page, 'Move my body').getByRole('button', { name: /^Run/ }).click()
  await button(page, '+ 10 pages').click()
  await expect(card(page, 'Move my body')).toContainText('30 min workout')
  await page.getByRole('button', { name: 'Back to today' }).click()
  await expect(pages(page)).toHaveAccessibleName('0 pages')
  await expect(steps(page)).toHaveAccessibleName('0 steps')
  await expect(dial(page)).toHaveAttribute('aria-valuetext', 'Not logged yet')
  await openYesterday(page)
  await expect(pages(page)).toHaveAccessibleName('10 pages')
  await expect(steps(page)).toHaveAccessibleName('500 steps')
  await expect(dial(page)).toHaveAttribute('aria-valuenow', '480')
})

test('nothing can be logged on a day that has not come yet, and it says why', async ({ page }) => {
  await openDay(page, { empty: true })
  await openTomorrow(page)
  await still(page)
  const move = card(page, 'Move my body')
  /** Playwright's own click would wait, because these buttons say that they are off. */
  const press = async (target: Locator) => {
    await target.scrollIntoViewIfNeeded()
    await page.mouse.click(...(await spot(target)))
  }
  const tries: (() => Promise<void>)[] = [
    async () => {
      await pull(page, 300, 450)
      await page.mouse.up()
    },
    () => press(button(page, '500 steps more')),
    () => press(move.getByRole('button', { name: /^Gym/ })),
    () => press(button(page, 'More pages')),
    () => press(button(page, '+ 10 pages')),
    async () => {
      await typedSteps(page).focus()
      await page.keyboard.press('5')
    },
    async () => {
      await dial(page).focus()
      await page.keyboard.press('ArrowRight')
    },
  ]
  for (const attempt of tries) {
    await attempt()
    await expect(message(page)).toContainText(NOT_YET)
    // The next one has to say it again by itself. A sheet that opens takes the message away.
    await button(page, 'Goal and times').click()
    await page.keyboard.press('Escape')
    await expect(message(page)).toBeEmpty()
  }
  await expect(typedSteps(page)).toHaveValue('')
  await expect(dial(page)).toHaveAttribute('aria-valuetext', 'Not logged yet')
  await expect(pages(page)).toHaveAccessibleName('0 pages')
  for (const key of ['sleep_min', 'steps', 'workout_min', 'pages']) expect(await logs(page, key)).toEqual([])
  await expect(page.getByText('Nothing planned yet.')).toBeVisible()
  // The goals can be changed, and the night is not asked for.
  await button(page, 'Goal and times').click()
  await expect(sheet(page)).toContainText('It counts from tomorrow on.')
  await expect(sheet(page).getByRole('textbox', { name: 'Got up' })).toHaveCount(0)
})

test('a second tab shows it too', async ({ page, context }) => {
  await openDay(page, { empty: true })
  const other = await context.newPage()
  await openDay(other)
  await button(page, '+ 10 pages').click()
  await typedSteps(page).fill('3000')
  await page.keyboard.press('Enter')
  await expect(pages(other)).toHaveAccessibleName('10 pages')
  await expect(steps(other)).toHaveAccessibleName('3000 steps')
  await button(other, 'More pages').click()
  await expect(pages(page)).toHaveAccessibleName('11 pages')
})

test('with less motion nothing flies, and all of it still counts', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openDay(page, { empty: true })
  await button(page, '+ 10 pages').click()
  await button(page, '+ 10 pages').click()
  await expect(pages(page)).toHaveAccessibleName('20 pages')
  await expect(page.locator('.effect-ray')).toHaveCount(0)
  await pull(page, 300, 480)
  // The handle is there at once.
  const turned = await dial(page).locator('[data-part="handle"]').getAttribute('transform')
  expect(turned).toContain(`rotate(${(180 * dialPlace(480, { from: 420, to: 540 })).toFixed(2)}`)
  await page.mouse.up()
  await expect(card(page, 'Sleep')).toContainText('On track')
})
