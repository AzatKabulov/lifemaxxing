import { expect, type Page } from '@playwright/test'
import { TICK_WAIT } from '../src/look/timing.ts'
import { openDay } from './day.ts'
import { clickFast, finger, likeSafari, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'

// The first minute with an empty planner: quick clicks on the suggestions. Whatever the first one changes above them,
// they have to stay below the hand, or the next clicks add something else.

test.use({ timezoneId: 'UTC' })

/** The cards, each with something that only it suggests. A card about quitting takes the name of what was added first. */
const CARDS = {
  Supplements: 'Omega-3',
  Habits: 'Drink enough water',
  Quitting: 'Smoke-free',
  'People I love': 'Message a friend',
  'Tell me your day': 'Read 20 pages',
}
type Name = keyof typeof CARDS
const names = Object.keys(CARDS) as Name[]
const offers = (page: Page, card: Name) =>
  page
    .getByRole('group', { name: 'Suggestions' })
    .filter({ has: page.getByRole('button', { name: `Add ${CARDS[card]}`, exact: true }) })
    .getByRole('button')

/** The places of the first four, read once like by an eye. */
async function look(page: Page, card: Name) {
  await openDay(page, { empty: true })
  const all = offers(page, card)
  await all.first().waitFor()
  await still(page)
  await all.nth(Math.min(3, (await all.count()) - 1)).scrollIntoViewIfNeeded()
  await still(page)
  const four = (await all.all()).slice(0, 4)
  return { wanted: await Promise.all(four.map((one) => one.getAttribute('aria-label'))), places: await Promise.all(four.map((one) => spot(one))) }
}
const added = (page: Page, card: Name) =>
  offers(page, card).evaluateAll((all) => all.filter((one) => one.ariaPressed === 'true').map((one) => one.getAttribute('aria-label')))

// In a lower window the message would lie over the suggestions at its lower edge.
for (const [width, height] of [[1920, 950], [1440, 900], [900, 900]] as const) {
  test.describe(`${width} wide`, () => {
    test.use({ viewport: { width, height } })
    for (const card of names) {
      test(`quick clicks on the suggestions of "${card}" all hit what was there`, async ({ page }) => {
        const { wanted, places } = await look(page, card)
        await clickFast(page, places, 120)
        await expect.poll(() => added(page, card)).toEqual(wanted)
      })
    }
  })
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  for (const card of names) {
    test(`quick taps on the suggestions of "${card}" all hit what was there`, async ({ page }) => {
      const { wanted, places } = await look(page, card)
      const hand = await finger(page)
      for (const place of places) {
        await hand.down(place)
        await page.waitForTimeout(60)
        await hand.up()
        await page.waitForTimeout(100)
      }
      await expect.poll(() => added(page, card)).toEqual(wanted)
    })
  }

  test('after a tap the suggestions wait for the next one, on an iPhone too', async ({ page }) => {
    await likeSafari(page)
    const { wanted } = await look(page, 'Supplements')
    const first = offers(page, 'Supplements').first()
    await first.tap()
    await page.waitForTimeout(TICK_WAIT + 800)
    expect(await added(page, 'Supplements')).toEqual([wanted[0]])
    // A second tap takes it back.
    await first.tap()
    await expect.poll(() => added(page, 'Supplements')).toEqual([])
    await expect(first).toBeVisible()
  })
})
