import type { Log } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'
import { message, openDay, sheet } from './day.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin } from './twin.ts'

// The habits that stand as lines to tick on another card. All of them begin with a planner that was never used, on
// Friday, 10 September.
test.use({ timezoneId: 'UTC' })

const CARDS = [
  { name: 'Food and water', key: 'food', titles: ['Vegetables', 'Fruit'] },
  { name: 'Sleep', key: 'sleep', titles: ['No screens in bed', 'No late coffee'] },
  { name: 'Move my body', key: 'move', titles: ['Take the stairs', 'Go outside'] },
  { name: 'Calm mind', key: 'calm', titles: ['Write it down', 'Five slow breaths'] },
] as const

const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const circle = (page: Page, name: string, title: string) => card(page, name).getByRole('checkbox', { name: title, exact: true })
const line = (page: Page, name: string, title: string) => card(page, name).getByRole('listitem').filter({ hasText: title })
const rings = (page: Page) => page.getByRole('region', { name: 'Rings' })
const habitsRing = (page: Page) => rings(page).getByRole('listitem').filter({ hasText: 'Habits' })
const score = (page: Page, points: number) => page.getByRole('img', { name: `Day score ${points} of 100` })
const day = (page: Page, name: RegExp) => page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio', { name })
const logs = async (page: Page) => ((await onTwin(page, 'logs')) as Log[]).filter((log) => !log.deleted_at)

/** Adds what a card suggests, one click each. Then the mouse leaves, and the suggestions go. */
async function add(page: Page, name: string, ...titles: readonly string[]) {
  for (const title of titles) await card(page, name).getByRole('button', { name: `Add ${title}`, exact: true }).click()
  await page.mouse.move(2, 2)
  await expect(card(page, name).getByRole('group', { name: 'Suggestions' })).toHaveCount(0)
}

/** A habit with a goal, made in the sheet like the owner does it. */
async function addCounting(page: Page, name: string, counts: string) {
  await card(page, 'Habits').getByRole('button', { name: 'New habit' }).click()
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill(name)
  await sheet(page).getByRole('radiogroup', { name: 'Done when' }).getByRole('radio', { name: counts, exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
}

/** Keeps what the ring of the habits says in the very first picture after the next click, also when a key made it. */
const watchRing = (page: Page) =>
  habitsRing(page).evaluate((ring: HTMLElement) => {
    addEventListener('click', () => requestAnimationFrame(() => Object.assign(window, { ringSaid: ring.innerText })), { once: true })
  })
const ringSaid = (page: Page) => page.evaluate(() => (window as unknown as { ringSaid?: string }).ringSaid)

for (const { name, titles } of CARDS) {
  const [first, second] = titles
  test(`${name}: a check is ticked with the mouse, and the ring and the score change at once`, async ({ page }) => {
    await openDay(page, { empty: true })
    await add(page, name, first, second)
    const tick = circle(page, name, first)
    await watchRing(page)
    await tick.click()
    await expect.poll(() => ringSaid(page)).toContain('1 of 2 done')
    await expect(tick).toBeChecked()
    await expect(score(page, 25)).toBeVisible()

    await page.keyboard.press('Control+z')
    await expect(message(page)).toContainText(`Undone: ${first} done`)
    await expect(tick).not.toBeChecked()
    await expect(habitsRing(page)).toContainText('0 of 2 done')
    await expect.poll(() => logs(page)).toEqual([])

    // The browser forgets everything, so what is still there comes from the server.
    await tick.click()
    await expect.poll(async () => (await logs(page)).length).toBe(1)
    await forgetCopy(page)
    await page.reload()
    await expect(tick).toBeChecked()
    await expect(circle(page, name, second)).not.toBeChecked()
    await expect(habitsRing(page)).toContainText('1 of 2 done')
    await expect(score(page, 25)).toBeVisible()
  })

  test(`${name}: a check is ticked and taken back with the keys only`, async ({ page }) => {
    await openDay(page, { empty: true })
    await add(page, name, first, second)
    await line(page, name, first).locator('.line-words').focus()
    await page.keyboard.press('Tab')
    await expect(circle(page, name, first)).toBeFocused()
    await watchRing(page)
    await page.keyboard.press('Space')
    await expect.poll(() => ringSaid(page)).toContain('1 of 2 done')
    await expect(circle(page, name, first)).toBeChecked()

    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await expect(circle(page, name, second)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(circle(page, name, second)).toBeChecked()
    await expect(habitsRing(page)).toContainText('2 of 2 done')

    await page.keyboard.press('Control+z')
    await expect(circle(page, name, second)).not.toBeChecked()
    await expect(habitsRing(page)).toContainText('1 of 2 done')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(circle(page, name, first)).toBeFocused()
    await page.keyboard.press('Space')
    await expect(circle(page, name, first)).not.toBeChecked()
    await expect.poll(() => logs(page)).toEqual([])
  })
}

test('on a day that has not come yet no check can be ticked, and it says why', async ({ page }) => {
  await openDay(page, { empty: true })
  for (const { name, titles } of CARDS) await add(page, name, ...titles)
  await day(page, /^Saturday, 11/).click()
  await expect(habitsRing(page)).toContainText('0 of 8 done')
  // Every message that comes from now on, because the old one still stands there at the next click.
  await message(page).evaluate((place) => {
    const said: (string | null)[] = []
    new MutationObserver((all) => said.push(...all.flatMap(({ addedNodes }) => [...addedNodes].map((node) => node.textContent)))).observe(place, { childList: true })
    Object.assign(window, { said })
  })
  const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said.splice(0))
  for (const { name, titles } of CARDS) {
    await circle(page, name, titles[0]).click()
    await expect.poll(said).toEqual(['That day has not come yet.'])
    await circle(page, name, titles[1]).press('Space')
    await expect.poll(said).toEqual(['That day has not come yet.'])
    for (const title of titles) await expect(circle(page, name, title)).not.toBeChecked()
  }
  await expect(habitsRing(page)).toContainText('0 of 8 done')
  expect(await logs(page)).toEqual([])

  // Today they are open, and wait for a real tick.
  await day(page, /^Friday, 10/).click()
  await circle(page, 'Sleep', 'No late coffee').click()
  await expect(habitsRing(page)).toContainText('1 of 8 done')
})

test('a past day can be filled in, and today does not change', async ({ page }) => {
  await openDay(page, { empty: true })
  await day(page, /^Wednesday, 8/).click()
  for (const { name, titles } of CARDS) {
    await add(page, name, titles[0])
    await circle(page, name, titles[0]).click()
    await expect(circle(page, name, titles[0])).toBeChecked()
  }
  await expect(habitsRing(page)).toContainText('4 of 4 done')
  await expect.poll(async () => (await logs(page)).map((log) => log.day)).toEqual(Array(4).fill('2027-09-08'))
  await day(page, /^Friday, 10/).click()
  await expect(habitsRing(page)).toContainText('0 of 4 done')
  for (const { name, titles } of CARDS) await expect(circle(page, name, titles[0])).not.toBeChecked()
})

for (const { counts, name, says, target, after } of [
  { counts: 'Sleep', name: 'Sleep', says: '0 min of 7 h', target: { role: 'slider', name: 'Sleep' }, after: '7 h of 7 h' },
  { counts: 'Steps', name: 'Move my body', says: '0 of 8000 steps', target: { role: 'textbox', name: 'Steps' }, after: '500 of 8000 steps' },
] as const) {
  test(`a habit that counts ${counts.toLowerCase()} lights the card where it is logged, and the keys stand on the right place`, async ({ page }) => {
    await openDay(page, { empty: true })
    await addCounting(page, 'My goal', counts)
    await expect(line(page, 'Habits', 'My goal')).toContainText(says)
    const lit = page.locator(`[data-card="${CARDS.find((one) => one.name === name)!.key}"][data-lit]`)
    const place = card(page, name).getByRole(target.role, { name: target.name, exact: true })

    for (const go of [() => circle(page, 'Habits', 'My goal').click(), () => circle(page, 'Habits', 'My goal').press('Space')]) {
      await go()
      await expect(lit).toBeInViewport({ ratio: 0.9 })
      await expect(place).toBeFocused()
      await still(page)
    }
    // Nobody can say how much it was, so nothing is made up.
    await expect(circle(page, 'Habits', 'My goal')).not.toBeChecked()
    expect(await logs(page)).toEqual([])

    await page.keyboard.press('ArrowUp')
    await expect.poll(async () => (await logs(page)).length).toBe(1)
    await expect(line(page, 'Habits', 'My goal')).toContainText(after)
  })
}

test('a habit that counts water is ticked with what is still missing, and the card shows it too', async ({ page }) => {
  await openDay(page, { empty: true })
  await card(page, 'Habits').getByRole('button', { name: 'Add Drink enough water' }).click()
  await card(page, 'Food and water').getByRole('button', { name: '+ glass', exact: true }).click()
  await expect(line(page, 'Habits', 'Drink enough water')).toContainText('0.25 of 1.5 L')
  await circle(page, 'Habits', 'Drink enough water').click()
  await expect(line(page, 'Habits', 'Drink enough water')).toContainText('1.5 of 1.5 L')
  await expect(card(page, 'Food and water').getByRole('img', { name: '6 glasses', exact: true })).toBeVisible()
  await expect(habitsRing(page)).toContainText('1 of 1 done')
  await expect.poll(async () => (await logs(page)).map(({ value }) => value)).toEqual([250, 1250])
})

test('while Enter is held it is one press: for a drink, a suggestion and a check', async ({ page }) => {
  await openDay(page, { empty: true })
  const hold = async () => {
    // The first one is the press, all others are the key that repeats.
    for (let i = 0; i < 6; i++) await page.keyboard.down('Enter')
    await page.keyboard.up('Enter')
  }
  const drunk = (glasses: string) => card(page, 'Food and water').getByRole('img', { name: glasses, exact: true })
  await card(page, 'Food and water').getByRole('button', { name: '+ glass', exact: true }).focus()
  await hold()
  await expect(drunk('1 glass')).toBeVisible()
  await card(page, 'Food and water').getByRole('button', { name: '+ bottle', exact: true }).focus()
  await hold()
  await expect(drunk('3 glasses')).toBeVisible()
  await hold()
  await expect(drunk('5 glasses')).toBeVisible()
  await expect.poll(async () => (await logs(page)).map(({ value }) => value)).toEqual([250, 500, 500])

  // The second press would take it back.
  const vegetables = card(page, 'Food and water').getByRole('button', { name: 'Add Vegetables' })
  await vegetables.focus()
  await hold()
  await expect(vegetables).toHaveAttribute('aria-pressed', 'true')
  await circle(page, 'Food and water', 'Vegetables').focus()
  await hold()
  await expect(circle(page, 'Food and water', 'Vegetables')).toBeChecked()
  await expect.poll(async () => (await logs(page)).length).toBe(4)
})
