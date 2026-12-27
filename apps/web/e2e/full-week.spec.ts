import type { Rows } from '@lifemaxxing/core'
import { expect, type Locator, type Page } from '@playwright/test'
import { enter, goTo, layer, main, question, step } from './checkin.ts'
import { check, dayList, field, message, sheet, words } from './day.ts'
import { carry, spot } from './hand.ts'
import { startNote, text } from './notes.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, plugIn, startEmpty, unplug } from './twin.ts'
import { block, column, loose } from './week.ts'

// The goal of the second phase: a full week is planned in ten minutes, and then it is lived.
// It begins on a Sunday evening with a planner that was never used.

test.use({ timezoneId: 'UTC' })

const SUNDAY = '2027-09-05'
/** How long a hand needs that isn't in a hurry: 40 words a minute, and a thought before everything. (s) */
const PACE = { letter: 0.3, click: 1.5, drag: 3, thought: 5 }
const TEN_MINUTES = 600

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

/** It works as fast as the page lets it, and adds up what a person would need. */
function slowHand(page: Page) {
  let seconds = 0
  return {
    seconds: () => Math.round(seconds),
    click: async (target: Locator) => {
      seconds += PACE.click
      await page.mouse.click(...(await spot(target)))
    },
    /** One sentence in the box of Ctrl+K, from any page. */
    write: async (text: string, answer: string) => {
      seconds += PACE.thought + 2 * PACE.click + text.length * PACE.letter
      await page.keyboard.press('Control+k')
      await expect(page.getByRole('combobox', { name: 'Find or add' })).toBeFocused()
      await page.keyboard.type(text)
      await page.keyboard.press('Enter')
      await expect(message(page).last()).toContainText(answer)
      await expect(page.getByRole('combobox', { name: 'Find or add' })).toHaveCount(0)
    },
    /** A click on an empty hour, and what goes there. */
    add: async (place: readonly [number, number], text: string) => {
      seconds += PACE.thought + 2 * PACE.click + text.length * PACE.letter
      await page.mouse.click(...place)
      await expect(page.getByRole('combobox', { name: 'Add' })).toBeFocused()
      await page.keyboard.type(text)
      await page.keyboard.press('Enter')
    },
    drag: async (from: readonly [number, number], to: readonly [number, number]) => {
      seconds += PACE.thought + PACE.drag
      await carry(page, from, to)
      await page.mouse.up()
    },
  }
}

/** Everything comes from the server again, once nothing is on its way there any more. */
async function fromTheServer(page: Page, card = 'Week') {
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  await forgetCopy(page)
  await page.reload()
  await region(page, card).waitFor()
}

/** Where something from the tray has to be held so that it begins at this hour. */
async function hourOf(page: Page, day: string, hour: number, grip: number): Promise<[number, number]> {
  const [{ x, width }, { y, height }] = [(await column(page, day).boundingBox())!, (await page.locator('.week-grid').boundingBox())!]
  return [x + width / 2, y + ((hour - 4) / 24) * height + grip]
}

/** Nine sentences, as somebody would type them who thinks through the week. */
const WEEK: [text: string, answer: string][] = [
  ['deep work every weekday 9:00 90 min', 'Deep work'],
  ['gym mon wed fri 18:00 60 min every week', 'Gym'],
  ['walk every day 12:30 30 min', 'Walk'],
  ['lunch with a friend tue 13:00 1h, dentist wed 14:00 45 min, call mum thu 19:30 20 min', '3 things written down'],
  ['team call mon 11:00 45 min, write the report tue 15:00 90 min, plan the trip thu 16:00 1h', '3 things written down'],
  ['cook dinner tue thu 19:00 45 min', '2 things written down'],
  ['market sat 10:00 90 min, bike ride sat 15:00 3h, party sat 21:00 2h 30 min', '3 things written down'],
  ['brunch sun 11:00 1h, read in the park sun 14:00 90 min, plan the week sun 18:00 45 min', '3 things written down'],
  ['buy milk, book a haircut, water the plants, return the books by thursday', '4 things written down'],
]

/** Plans the week from an empty planner, and gives back the hand with its time. */
async function planTheWeek(page: Page) {
  const hand = slowHand(page)
  await page.clock.setFixedTime(new Date(`${SUNDAY}T20:00:00Z`))
  await startEmpty(page)
  await page.goto('/week')
  await page.getByRole('region', { name: 'Week', exact: true }).waitFor()
  await hand.click(page.getByRole('button', { name: 'Week after' }))
  for (const [text, answer] of WEEK) await hand.write(text, answer)

  // Two small things get a time out of the tray, and one thing comes to mind while looking at Friday.
  await still(page)
  for (const [title, day, hour] of [
    ['Buy milk', 'Monday, 6 September', 17],
    ['Book a haircut', 'Friday, 10 September', 16],
  ] as const) {
    const { height } = (await loose(page, title).boundingBox())!
    await hand.drag(await spot(loose(page, title)), await hourOf(page, day, hour, height / 2))
    await expect(message(page).last()).toContainText(new RegExp(`${title}: .+ ${hour}:00`))
    await still(page)
  }
  await hand.add(await hourOf(page, 'Friday, 10 September', 20, 5), 'film night 2h')
  await expect(block(page, 'Film night')).toHaveAccessibleName(/^Film night, 20:00 to 22:00/)
  // The gym on Wednesday is too much after the dentist. Only this one goes to Thursday.
  await still(page)
  await hand.drag(await spot(block(page, 'Gym', '2027-09-08'), 0.4, 0.3), await spot(block(page, 'Plan the trip'), 0.4, 1.4))
  await expect(message(page).last()).toContainText(/Gym: Wed .+ to Thu/)
  await expect(block(page, 'Gym', '2027-09-09')).toBeVisible()
  return hand
}

/** How many blocks stand on each day, Monday first. */
async function countBlocks(page: Page, counts: number[]) {
  for (const [i, count] of counts.entries()) {
    const day = `2027-09-${String(6 + i).padStart(2, '0')}`
    await expect(page.locator(`.week-block[data-block^="${day}/"]`), day).toHaveCount(count)
  }
}

test('a full week is planned in less than ten minutes', { tag: '@safari' }, async ({ page }) => {
  const hand = await planTheWeek(page)
  test.info().annotations.push({ type: 'seconds', description: String(hand.seconds()) })
  expect(hand.seconds()).toBeLessThan(TEN_MINUTES)

  const isThere = async () => {
    await expect(page.locator('.week-block')).toHaveCount(32)
    await countBlocks(page, [5, 5, 3, 6, 5, 4, 4])
    await expect(loose(page, 'Water the plants')).toBeVisible()
    await expect(loose(page, 'Return the books')).toBeVisible()
  }
  await isThere()
  await fromTheServer(page)
  await isThere()
  expect(await onTwin(page, 'client_errors')).toEqual([])
})

// ---------------------------------------------------------------------------
// Two days of it
// ---------------------------------------------------------------------------
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const goPage = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).click()
const score = (page: Page) => page.getByRole('img', { name: /^Day score/ }).first()
const timer = (page: Page) => region(page, 'Focus timer').getByRole('timer')
const dayRow = async (page: Page, day: string) => ((await onTwin(page, 'days')) as Rows['days'][]).find((row) => row.day === day)

/** The page is still open, and the owner looks at it again. */
async function at(page: Page, day: number, time: string) {
  await page.clock.setFixedTime(new Date(`2027-09-0${day}T${time}:00Z`))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
}

async function write(page: Page, what: string) {
  await field(page).fill(what)
  await field(page).press('Enter')
  await expect(field(page)).toHaveValue('')
}

/** Starts a round with the button in the sheet of a line. */
async function focusOn(page: Page, title: string) {
  await words(page, title).click()
  await button(page, 'Start a focus round').click()
  await expect(sheet(page)).toHaveCount(0)
}

/** Sleep, and one big thing. */
async function wakeUp(page: Page, keys: number, big: string) {
  await expect(question(page)).toHaveText('How did you sleep?')
  for (let key = 0; key < keys; key++) await layer(page).getByRole('slider', { name: 'Sleep' }).press('ArrowRight')
  await goTo(page, 'Your 3 big things today')
  await layer(page).getByRole('textbox').fill(big)
  await layer(page).getByRole('textbox').press('Enter')
  await expect(layer(page).locator('.big-things li[data-picked]')).toHaveCount(1)
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
}

interface End {
  points: number
  plan: string
  water: string
  /** Minutes in the focus timer and with ticks, together. */
  focus: number
}

/** What a day says at its end, on Today. The card of the timer is only there on the day itself. */
async function says(page: Page, { points, plan, water }: End) {
  await expect(region(page, 'Rings')).toContainText(plan)
  await expect(region(page, 'Rings')).toContainText(water)
  await expect(score(page)).toHaveAccessibleName(`Day score ${points} of 100`)
}

/** All focus minutes the server has for a day. */
async function focusOf(page: Page, day: string) {
  const id = ((await onTwin(page, 'metrics')) as Rows['metrics'][]).find(({ key }) => key === 'focus_min')!.id
  const logs = ((await onTwin(page, 'logs')) as Rows['logs'][]).filter((log) => log.metric_id === id && log.day === day && !log.deleted_at)
  return logs.reduce((sum, { value }) => sum + value, 0)
}

test('two days of this week are lived, from seven in the morning until after four at night', async ({ page: first, context }) => {
  test.setTimeout(120_000)
  await planTheWeek(first)
  let page = first

  // Monday -----------------------------------------------------------------
  await at(page, 6, '07:00')
  await goPage(page, 'Today')
  await wakeUp(page, 3, 'answer the landlord by wednesday')
  expect(await dayList(page)).toEqual({
    Morning: ['09:00 Deep work, fixed, 90 min', '11:00 Team call, fixed, 45 min'],
    Afternoon: ['12:30 Walk, fixed, 30 min', '17:00 Buy milk, fixed'],
    Evening: ['18:00 Gym, fixed, 60 min'],
    Anytime: ['any Answer the landlord'],
  })
  await region(page, 'Supplements').getByRole('button', { name: 'Add Vitamin D', exact: true }).click()
  await check(page, 'Vitamin D').click()
  // What was counted is about today on every page.
  await goPage(page, 'Tasks')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('2 glasses')
  await page.keyboard.press('Enter')
  await expect(message(page).last()).toContainText('Water, 2 glasses')
  await goPage(page, 'Today')

  // A long round, and the laptop is closed while it runs.
  await at(page, 6, '09:02')
  await region(page, 'Focus timer').getByRole('radio', { name: /90\/20/ }).click()
  await focusOn(page, 'Deep work')
  await expect(timer(page)).toHaveAccessibleName('90:00 left, round 1 today')
  await expect.poll(async () => (await onTwin(page, 'focus_sessions')).length).toBe(1)
  await page.close()
  page = await context.newPage()
  await page.clock.setFixedTime(new Date('2027-09-06T10:45:00Z'))
  await page.goto('/')
  await expect(message(page)).toContainText('90 focus minutes')
  await region(page, 'Focus timer').getByRole('button', { name: 'End break' }).click()
  await check(page, 'Deep work').click()

  await at(page, 6, '11:50')
  await check(page, 'Team call').click()
  await goPage(page, 'Notes')
  await startNote(page)
  await page.keyboard.type('Team call')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Ask for the numbers')
  await button(page, 'Link to a day').click()
  await sheet(page).getByRole('radio', { name: /^Monday, 6/ }).click()
  await page.keyboard.press('Escape')
  await expect(button(page, 'today')).toBeVisible()
  await goPage(page, 'Today')

  // Out for a walk, without a connection until half past three.
  await unplug(page)
  await at(page, 6, '13:05')
  await check(page, 'Walk').click()
  await write(page, 'call the bank 15:00 20 min')
  await at(page, 6, '15:00')
  await region(page, 'Focus timer').getByRole('radio', { name: /25\/5/ }).click()
  await focusOn(page, 'Call the bank')
  await at(page, 6, '15:10')
  await region(page, 'Focus timer').getByRole('button', { name: 'Stop' }).click()
  await check(page, 'Call the bank').click()
  await expect(page.getByText('Not saved yet')).toBeVisible()
  await at(page, 6, '15:30')
  await plugIn(page)
  await expect(page.getByText('Not saved yet')).toHaveCount(0)

  // The gym has to wait until tomorrow, and a small thing from the inbox gets done.
  await goPage(page, 'My week')
  await still(page)
  const gym = await spot(block(page, 'Gym', '2027-09-06'), 0.4, 0.3)
  await carry(page, gym, [(await hourOf(page, 'Tuesday, 7 September', 18, 0))[0], gym[1] + 2])
  await page.mouse.up()
  await expect(message(page).last()).toContainText('Gym: Mon to Tue')
  await goPage(page, 'Tasks')
  await region(page, 'Lists').getByRole('checkbox', { name: 'Water the plants' }).click()
  await goPage(page, 'Today')
  await at(page, 6, '18:00')
  await check(page, 'Buy milk').click()

  await at(page, 6, '21:30')
  await enter(page)
  await goTo(page, 'What about the rest?')
  await layer(page).getByRole('group', { name: 'Answer the landlord' }).getByRole('button', { name: 'Tomorrow' }).click()
  await goTo(page, 'Your day')
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
  await at(page, 7, '00:30')
  await write(page, '1 glass')
  // Done are deep work, the call, the walk, the bank, the milk and the plants, and the landlord is not: 86, 50 and 100.
  const monday: End = { points: 79, plan: '6 of 7 done', water: '3 of 6 glasses', focus: 100 }
  await says(page, monday)
  await expect(timer(page)).toHaveAccessibleName(/, 100 min today$/)

  // Tuesday ----------------------------------------------------------------
  await at(page, 7, '04:05')
  await expect(region(page, 'Rings')).toContainText('0 of 6 glasses')
  await at(page, 7, '07:15')
  await wakeUp(page, 1, 'plan the birthday 16:45 30 min')
  // From now on deep work begins earlier. The walk is left out, but only today.
  await words(page, 'Deep work').click()
  await sheet(page).getByRole('radio', { name: 'From here on' }).click()
  await sheet(page).getByRole('textbox', { name: 'Time' }).fill('8:30')
  await sheet(page).getByRole('button', { name: 'OK' }).click()
  await words(page, 'Walk').click()
  await sheet(page).getByRole('button', { name: 'Remove' }).click()
  await expect.poll(() => dayList(page)).toEqual({
    Morning: ['08:30 Deep work, fixed, 90 min'],
    Afternoon: ['13:00 Lunch with a friend, fixed, 60 min', '15:00 Write the report, fixed, 90 min', '16:45 Plan the birthday, fixed, 30 min'],
    Evening: ['18:00 Gym, fixed, 60 min', '19:00 Cook dinner, fixed, 45 min'],
    Anytime: ['any Answer the landlord'],
  })

  // Two short rounds for deep work. Its tick only brings what is missing to an hour and a half.
  await at(page, 7, '09:00')
  await focusOn(page, 'Deep work')
  await at(page, 7, '09:25')
  await expect(message(page).last()).toContainText('25 focus minutes')
  await at(page, 7, '09:30')
  await region(page, 'Focus timer').getByRole('button', { name: 'Start' }).click()
  await at(page, 7, '10:00')
  await check(page, 'Deep work').click()
  await write(page, '4 glasses')
  await at(page, 7, '19:10')
  for (const title of ['Lunch with a friend', 'Write the report', 'Gym']) await check(page, title).click()

  // The evening without a connection, and the laptop only finds one again an hour later.
  await unplug(page)
  await at(page, 7, '22:00')
  await enter(page)
  await expect(question(page)).toHaveText('What got done?')
  await step(page).getByRole('checkbox', { name: /^Answer the landlord/ }).click()
  await goTo(page, 'What about the rest?')
  await layer(page).getByRole('group', { name: 'Cook dinner' }).getByRole('button', { name: 'Drop' }).click()
  await goTo(page, 'Your day')
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
  await at(page, 7, '23:00')
  await plugIn(page)
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  // Not done are the birthday and the dinner, and nobody took the vitamin: 71, 67 and 0.
  const tuesday: End = { points: 46, plan: '5 of 7 done', water: '4 of 6 glasses', focus: 90 }
  await says(page, tuesday)
  await expect(timer(page)).toHaveAccessibleName(/, 90 min today$/)

  // Wednesday --------------------------------------------------------------
  await at(page, 8, '04:05')
  await at(page, 8, '07:00')
  await expect(question(page)).toHaveText('How did you sleep?')
  await goTo(page, 'Still open from before')
  await expect(step(page).locator('.leftovers li')).toHaveText([/^Plan the birthday/])
  await goTo(page, 'Your 3 big things today')
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)

  // All of it once more, only from the server.
  await fromTheServer(page, 'Rings')
  await expect.poll(() => dayList(page)).toEqual({
    Morning: ['08:30 Deep work, fixed, 90 min'],
    Afternoon: ['12:30 Walk, fixed, 30 min', '14:00 Dentist, fixed, 45 min'],
  })
  for (const [name, end] of [
    [/^Tuesday, 7/, tuesday],
    [/^Monday, 6/, monday],
  ] as const) {
    await page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio', { name }).click()
    await says(page, end)
  }
  // What is done is folded away on a day that is over. Monday keeps the time it had, although the rule is another one now.
  const folded = page.getByRole('button', { name: /^Done \(/ })
  if ((await folded.getAttribute('aria-expanded')) !== 'true') await folded.click()
  expect((await dayList(page)).Done).toEqual([
    '09:00 Deep work *',
    '11:00 Team call *',
    'any Water the plants *',
    '12:30 Walk *',
    '15:00 Call the bank *',
    '17:00 Buy milk *',
  ])
  for (const [day, { points, focus }] of [
    ['2027-09-06', monday],
    ['2027-09-07', tuesday],
  ] as const) {
    await expect.poll(() => dayRow(page, day)).toMatchObject({ score: points, evening_skipped: false, sealed_at: expect.any(String) })
    expect(await focusOf(page, day), day).toBe(focus)
  }

  await goPage(page, 'My week')
  // On Tuesday the walk and the dinner are gone, and the gym and the birthday came.
  await countBlocks(page, [5, 5, 3, 6, 5, 4, 4])
  await goPage(page, 'Notes')
  await page.getByRole('link', { name: /^Team call/ }).click()
  await expect(text(page)).toHaveText('Ask for the numbers')
  await expect(button(page, 'Mon 6 Sep')).toBeVisible()
  expect(await onTwin(page, 'client_errors')).toEqual([])
})
