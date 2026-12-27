import { expect, type Locator, type Page } from '@playwright/test'
import { message } from './day.ts'
import { carry, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, startEmpty } from './twin.ts'
import { block, column, loose } from './week.ts'

// The goal of the second phase: a full week is planned in ten minutes, and then it is lived.
// It begins on a Sunday evening with a planner that was never used.

test.use({ timezoneId: 'UTC' })

const SUNDAY = '2027-09-05'
/** How long a hand needs that isn't in a hurry: 40 words a minute, and a thought before everything. (s) */
const PACE = { letter: 0.3, click: 1.5, drag: 3, thought: 5 }
const TEN_MINUTES = 600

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
async function fromTheServer(page: Page) {
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  await forgetCopy(page)
  await page.reload()
  await page.getByRole('region', { name: 'Week', exact: true }).waitFor()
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

const blocksOn = (page: Page, day: string) => page.locator(`.week-block[data-block^="${day}/"]`)

test('a full week is planned in less than ten minutes', async ({ page }) => {
  const hand = await planTheWeek(page)
  test.info().annotations.push({ type: 'seconds', description: String(hand.seconds()) })
  expect(hand.seconds()).toBeLessThan(TEN_MINUTES)

  const isThere = async () => {
    await expect(page.locator('.week-block')).toHaveCount(32)
    for (const [day, count] of [5, 5, 3, 6, 5, 4, 4].entries()) await expect(blocksOn(page, `2027-09-${String(6 + day).padStart(2, '0')}`)).toHaveCount(count)
    await expect(loose(page, 'Water the plants')).toBeVisible()
    await expect(loose(page, 'Return the books')).toBeVisible()
  }
  await isThere()
  await fromTheServer(page)
  await isThere()
  expect(await onTwin(page, 'client_errors')).toEqual([])
})
