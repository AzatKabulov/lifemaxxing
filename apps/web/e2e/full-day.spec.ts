import { COLORS, type ColorKey, type Rows } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'
import { enter, goTo, layer, main, question, step } from './checkin.ts'
import { weakText, type Weak } from './contrast.ts'
import { check, dayList, field, message, openDay, sheet, words } from './day.ts'
import { carry, clickFast, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin } from './twin.ts'

// The goal of the first phase: a whole real day is logged in every color, and it is still there after a reload.
// It begins with a planner that was never used, and ends the morning after. Each color lives its day a bit differently,
// so what is right at the end is written down here by hand and not worked out by the planner.

test.use({ timezoneId: 'UTC' })

const TODAY = '2027-09-10'
const TOMORROW = '2027-09-11'

interface Life {
  /** How often the right arrow is pressed on the dial. The first one takes the goal, seven hours. */
  night: { keys: number; is: string }
  mood: 'Low' | 'Okay' | 'Good' | 'Great'
  /** Quick clicks on "+ glass" in the morning. Four more glasses come later. */
  glasses: number
  /** How the gym is brought forward from six in the evening. */
  gym: 'typed' | 'keys' | 'dragged'
  /** What is ticked in the evening check-in. */
  late: readonly string[]
  /** What happens to the rest there. Without an answer it waits for the next morning. */
  rest: Readonly<Record<string, 'Tomorrow' | 'Later' | 'Drop'>>
  /** The friend got a message, still before midnight or long after it. */
  friend: boolean
  hides: 'Quote' | 'Calm mind' | 'Reading' | 'My projects'
  /** What has to stand there at the end of it. The eight lines are seven of the day and one step of a project. */
  ends: { plan: string; water: string; habits: string; score: number }
}

const LUNCH = 'Lunch with a friend'
const MILK = 'Buy milk'
const CALL = 'Call the landlord'

const LIVES: Record<ColorKey, Life> = {
  phthalo: {
    night: { keys: 3, is: '7 h 30 min' },
    mood: 'Good',
    glasses: 2,
    gym: 'typed',
    late: [LUNCH],
    rest: { [MILK]: 'Tomorrow', [CALL]: 'Later' },
    friend: true,
    hides: 'Quote',
    // 75, 75 and 100.
    ends: { plan: '6 of 8 done', water: '6 of 8 glasses', habits: '4 of 4 done', score: 83 },
  },
  midnight: {
    night: { keys: 1, is: '7 h' },
    mood: 'Okay',
    glasses: 1,
    gym: 'keys',
    late: [LUNCH, MILK],
    rest: { [CALL]: 'Drop' },
    friend: false,
    hides: 'Calm mind',
    // 87.5, 62.5 and 75.
    ends: { plan: '7 of 8 done', water: '5 of 8 glasses', habits: '3 of 4 done', score: 75 },
  },
  violet: {
    night: { keys: 5, is: '8 h' },
    mood: 'Great',
    glasses: 3,
    gym: 'dragged',
    late: [],
    rest: {},
    friend: true,
    hides: 'Quote',
    // 62.5, 87.5 and 100.
    ends: { plan: '5 of 8 done', water: '7 of 8 glasses', habits: '4 of 4 done', score: 83 },
  },
  red: {
    night: { keys: 2, is: '7 h 15 min' },
    mood: 'Great',
    glasses: 0,
    gym: 'typed',
    late: [LUNCH, MILK, CALL],
    rest: {},
    friend: true,
    hides: 'My projects',
    // 100, 50 and 100.
    ends: { plan: '8 of 8 done', water: '4 of 8 glasses', habits: '4 of 4 done', score: 83 },
  },
  orange: {
    night: { keys: 7, is: '8 h 30 min' },
    mood: 'Low',
    glasses: 4,
    gym: 'keys',
    late: [LUNCH],
    rest: { [MILK]: 'Tomorrow', [CALL]: 'Tomorrow' },
    friend: false,
    hides: 'Quote',
    // 75, 100 and 75.
    ends: { plan: '6 of 8 done', water: '8 of 8 glasses', habits: '3 of 4 done', score: 83 },
  },
  gold: {
    night: { keys: 4, is: '7 h 45 min' },
    mood: 'Good',
    glasses: 5,
    gym: 'dragged',
    late: [],
    rest: { [LUNCH]: 'Drop', [MILK]: 'Later', [CALL]: 'Tomorrow' },
    friend: false,
    hides: 'Reading',
    // 62.5, 100 and 75. More than the goal fills the ring and no more.
    ends: { plan: '5 of 8 done', water: '9 of 8 glasses', habits: '3 of 4 done', score: 79 },
  },
  graphite: {
    night: { keys: 6, is: '8 h 15 min' },
    mood: 'Okay',
    glasses: 1,
    gym: 'typed',
    late: [MILK],
    rest: { [LUNCH]: 'Drop' },
    friend: true,
    hides: 'Calm mind',
    // 75, 62.5 and 100.
    ends: { plan: '6 of 8 done', water: '5 of 8 glasses', habits: '4 of 4 done', score: 79 },
  },
}

const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
const score = (page: Page) => page.getByRole('img', { name: /^Day score/ }).first()
const dayRow = async (page: Page, day: string) => ((await onTwin(page, 'days')) as Rows['days'][]).find((row) => row.day === day)

/** The page stays open, and the owner looks at it again at this time. */
async function later(page: Page, time: string) {
  await page.clock.setFixedTime(new Date(`${time}:00Z`))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
}

/** Everything is on the server, and nothing is on its way any more. */
const isSaved = async (page: Page) => {
  await expect(page.getByText('Not saved yet')).toHaveCount(0)
  let before = ''
  await expect(async () => {
    const now = await page.evaluate(() => localStorage.getItem('twin')!)
    const isSame = now === before
    before = now
    expect(isSame).toBe(true)
  }).toPass({ intervals: [300] })
}

async function fromTheServer(page: Page) {
  await isSaved(page)
  await forgetCopy(page)
  await page.reload()
  await card(page, 'Rings').waitFor()
}

/** All that Today says: the score, the rings, the list of the day and every card. */
async function seen(page: Page) {
  await still(page)
  return {
    score: await score(page).getAttribute('aria-label'),
    rings: await card(page, 'Rings').innerText(),
    list: await dayList(page),
    cards: await page.locator('[data-card]').evaluateAll((all) => all.map((one) => [one.getAttribute('data-card'), (one as HTMLElement).innerText])),
  }
}

async function morning(page: Page, { night, mood }: Life) {
  await page.getByRole('button', { name: 'Morning check-in' }).click()
  await expect(question(page)).toHaveText('How did you sleep?')
  for (let key = 0; key < night.keys; key++) await layer(page).getByRole('slider', { name: 'Sleep' }).press('ArrowRight')
  await main(page).click()
  await layer(page).getByRole('radiogroup', { name: 'Energy' }).getByRole('radio', { name: 'Okay' }).click()
  await layer(page).getByRole('radiogroup', { name: 'Mood' }).getByRole('radio', { name: mood }).click()
  await main(page).click()
  for (const [i, big] of ['report 10:00', CALL, 'gym 18:00 60 min'].entries()) {
    await layer(page).getByRole('textbox').fill(big)
    await layer(page).getByRole('textbox').press('Enter')
    await expect(layer(page).locator('.big-things li[data-picked]')).toHaveCount(i + 1)
  }
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
}

/** The first minutes with an empty planner: a sentence, and what every day should have. */
async function setUp(page: Page) {
  await field(page).fill(`breakfast 7:30, ${LUNCH} 12:30 45 min, ${MILK}, read 20 pages, 1 glass`)
  await field(page).press('Enter')
  await expect(message(page)).toContainText('5 things written down')
  for (const [where, what] of [
    ['Habits', 'Read'],
    ['Habits', 'Make the bed'],
    ['Supplements', 'Vitamin D'],
    ['People I love', 'Message a friend'],
    ['Quitting', 'Sugar-free'],
  ] as const) {
    await card(page, where).getByRole('button', { name: `Add ${what}`, exact: true }).click()
  }
  await card(page, 'My projects').getByRole('button', { name: 'New project' }).first().click()
  await page.keyboard.type('Learn the guitar')
  await page.keyboard.press('Enter')
  await card(page, 'My projects').getByRole('button', { name: /step/i }).first().click()
  await page.keyboard.type('Tune it')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(check(page, 'Tune it')).toBeVisible()
}

/** The gym moves from six in the evening to right after lunch. */
async function moveGym(page: Page, how: Life['gym']) {
  if (how === 'typed') {
    await field(page).fill('move gym to 13:15')
    await field(page).press('Enter')
  } else if (how === 'keys') {
    await check(page, 'Gym').focus()
    await page.keyboard.press('Control+ArrowUp')
  } else {
    // The cards were used last, so the list is above the window.
    await page.getByRole('region', { name: 'Day list' }).scrollIntoViewIfNeeded()
    await still(page)
    await carry(page, await spot(words(page, 'Gym')), await spot(words(page, LUNCH), 0.5, 1.3))
    await page.mouse.up()
  }
  await expect.poll(async () => (await dayList(page)).Afternoon).toEqual([`12:30 ${LUNCH}, fixed, 45 min`, '13:15 Gym, fixed, 60 min'])
}

async function cards(page: Page, { glasses, gym }: Life) {
  await later(page, `${TODAY}T07:45`)
  await check(page, 'Breakfast').click()
  await check(page, 'Make the bed').click()
  await check(page, 'Vitamin D').click()
  const glass = card(page, 'Food and water').getByRole('button', { name: '+ glass' })
  await glass.scrollIntoViewIfNeeded()
  await still(page)
  const place = await spot(glass)
  await clickFast(page, Array.from({ length: glasses }, () => place), 80)
  await expect(card(page, 'Rings')).toContainText(`${glasses + 1} of 6 glasses`)

  await later(page, `${TODAY}T10:50`)
  await check(page, 'Report').click()
  await card(page, 'Food and water').getByRole('button', { name: '+ bottle' }).click()
  await card(page, 'Reading').getByRole('button', { name: '+ 10 pages' }).click()
  // The card has ten of them already, so the line brings the other ten.
  await check(page, 'Read 20 pages').click()
  await card(page, 'Move my body').getByRole('textbox', { name: 'Steps' }).fill('4200')
  await page.keyboard.press('Enter')
  await check(page, 'Tune it').click()

  await card(page, 'Food and water').getByRole('button', { name: 'Goal and sizes' }).click()
  await sheet(page).getByRole('textbox').first().fill('2 L')
  await page.keyboard.press('Enter')
  await expect(sheet(page)).toHaveCount(0)
  await expect(card(page, 'Rings')).toContainText(`${glasses + 3} of 8 glasses`)
  await moveGym(page, gym)
}

async function hide(page: Page, name: string) {
  await link(page, 'Edit').click()
  await page.getByRole('switch', { name: new RegExp(`^${name}`) }).click()
  await expect(message(page)).toContainText(`${name} hidden`)
  await link(page, 'Today').click()
  await expect(card(page, 'Rings')).toBeVisible()
  await expect(card(page, name)).toHaveCount(0)
}

async function evening(page: Page, { late, rest, mood }: Life) {
  await later(page, `${TODAY}T18:40`)
  await check(page, 'Gym').click()
  await later(page, `${TODAY}T21:30`)
  await enter(page)
  await expect(question(page)).toHaveText('What got done?')
  for (const title of late) await step(page).getByRole('checkbox', { name: new RegExp(`^${title}`) }).click()
  await main(page).click()
  for (const [title, answer] of Object.entries(rest)) {
    await expect(question(page)).toHaveText('What about the rest?')
    await layer(page).getByRole('group', { name: title }).getByRole('button', { name: answer }).click()
  }
  await goTo(page, 'How was your day?')
  await layer(page).getByRole('radio', { name: mood }).click()
  await main(page).click()
  await layer(page).getByRole('textbox', { name: 'One good thing' }).fill('The sun came out at lunch')
  await page.keyboard.press('Enter')
  await expect(question(page)).toHaveText('Your day')
  await expect.poll(async () => (await dayRow(page, TODAY))?.good_thing).toBe('The sun came out at lunch')
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
  await expect(page.getByText('Day closed')).toBeVisible()
}

for (const { key, name } of COLORS) {
  test(`a full day in ${name}, and it is still there after a reload`, async ({ page }) => {
    test.setTimeout(45_000)
    const life = LIVES[key]
    const { ends, friend, hides, night, rest } = life

    await openDay(page, { at: '07:00', empty: true })
    await link(page, 'Me').click()
    await page.getByRole('radio', { name }).click()
    await expect(page.locator('html')).toHaveAttribute('data-color', key)
    await link(page, 'Today').click()
    await morning(page, life)
    await setUp(page)
    await cards(page, life)
    await hide(page, hides)
    await evening(page, life)

    // Still awake after midnight: it is the same day, and it goes on counting.
    await later(page, `${TOMORROW}T00:30`)
    await field(page).fill('1 glass')
    await field(page).press('Enter')
    if (friend) await check(page, 'Message a friend').click()

    const isRight = async () => {
      await expect(score(page)).toHaveAccessibleName(`Day score ${ends.score} of 100`)
      for (const ring of [ends.plan, ends.water, ends.habits]) await expect(card(page, 'Rings')).toContainText(ring)
      await expect(page.getByRole('slider', { name: 'Sleep' })).toHaveAttribute('aria-valuetext', new RegExp(`^${night.is},`))
      if (hides !== 'Reading') await expect(card(page, 'Reading').getByRole('img', { name: '20 pages', exact: true })).toBeVisible()
      await expect(card(page, 'Move my body').getByRole('img', { name: /^4,?200 steps$/ })).toBeVisible()
      await expect(card(page, hides)).toHaveCount(0)
      await expect(page.locator('html')).toHaveAttribute('data-color', key)
    }
    await isRight()
    const shown = await seen(page)
    await fromTheServer(page)
    await isRight()
    await expect.poll(() => seen(page)).toEqual(shown)

    // The next morning asks for what nobody has answered, and yesterday stays as it was.
    await later(page, `${TOMORROW}T07:15`)
    await expect(question(page)).toHaveText('How did you sleep?')
    const open = 8 - Number(ends.plan[0]) - Object.keys(rest).length
    await main(page).click()
    await main(page).click()
    await expect(question(page)).toHaveText(open > 0 ? 'Still open from before' : 'Your 3 big things today')
    await expect(step(page).locator('.leftovers li')).toHaveCount(open)
    await goTo(page, 'Your 3 big things today')
    await main(page).click()
    await expect(layer(page)).toHaveCount(0)
    const moved = Object.values(rest).filter((answer) => answer === 'Tomorrow').length
    await expect(page.getByRole('region', { name: 'Day list' }).getByRole('listitem')).toHaveCount(moved)

    await fromTheServer(page)
    await page.getByRole('radio', { name: /^Friday, 10/ }).first().click()
    await isRight()
    // The seal comes a second after everything is quiet.
    await expect.poll(() => dayRow(page, TODAY)).toMatchObject({ score: ends.score, evening_skipped: false, sealed_at: expect.any(String) })
    expect(await onTwin(page, 'client_errors')).toEqual([])
  })
}

/** Ticks everything that can be ticked, brings every card to its goal and closes the day. */
async function finishAll(page: Page) {
  const open = page.getByRole('checkbox', { checked: false })
  // A step of a project makes room for the next one, so it ends when there is none left.
  while ((await open.count()) > 0) await open.first().click()
  const small = card(page, 'Quick tasks').getByRole('button', { name: /^Done: /, disabled: false })
  while ((await small.count()) > 0) await small.click()
  await expect(card(page, 'Quick tasks')).toContainText('All clear')
  for (const move of ['Walk', 'Run', 'Yoga']) await card(page, 'Move my body').getByRole('button', { name: new RegExp(`^${move}`) }).click()
  await card(page, 'Move my body').getByRole('textbox', { name: 'Steps' }).fill('8000')
  await page.keyboard.press('Enter')
  await card(page, 'Food and water').getByRole('button', { name: '+ bottle' }).click()
  for (const ring of ['Plan', 'Water', 'Habits']) await expect(card(page, 'Rings').getByRole('listitem').filter({ hasText: ring })).toContainText('100%')
  await expect(score(page)).toHaveAccessibleName('Day score 100 of 100')
  await enter(page)
  await goTo(page, 'Your day')
  await main(page).click()
  await expect(layer(page)).toHaveCount(0)
  await expect(page.getByText('Day closed')).toBeVisible()
  await page.getByRole('button', { name: /^Done \(/ }).click()
}

/** All weak words of the whole page, window by window: the background stands still while the cards move over it. */
async function weakOnPage(page: Page) {
  const found: { top: number; weak: Weak[] }[] = []
  for (let top = 0; ; top += 400) {
    const isEnd = await page.locator('.page').evaluate((box, to) => {
      box.scrollTo({ top: to, behavior: 'instant' })
      return box.scrollTop + box.clientHeight >= box.scrollHeight - 1
    }, top)
    await still(page)
    const weak = await weakText(page)
    if (weak.length > 0) found.push({ top, weak })
    if (isEnd) return { found, height: top }
  }
}

for (const { key, name } of COLORS) {
  test(`a finished day can be read in ${name}, everywhere on the page`, async ({ page }) => {
    // Contrast is measured behind every word, pixel by pixel, in about twenty windows.
    test.setTimeout(60_000)
    await page.addInitScript((look) => localStorage.setItem('look', JSON.stringify(look)), { color: key, sound: false })
    await openDay(page, { at: '21:30' })
    await expect(page.locator('html')).toHaveAttribute('data-color', key)
    await finishAll(page)
    await page.mouse.move(2, 2)
    for (const [width, height] of [[1920, 950], [390, 844]] as const) {
      await page.setViewportSize({ width, height })
      const { found, height: seen } = await weakOnPage(page)
      expect(found, `${width} wide`).toEqual([])
      expect(seen, `${width} wide`).toBeGreaterThan(height)
    }
  })
}
