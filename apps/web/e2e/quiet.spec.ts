import { COLORS } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'
import { weakText } from './contrast.ts'
import { check, dayList, message, openDay, sheet, undo, words } from './day.ts'
import { clickFast, likeSafari, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin } from './twin.ts'

test.use({ timezoneId: 'UTC' })

const calm = (page: Page) => page.getByRole('region', { name: 'Calm mind' })
const projects = (page: Page) => page.getByRole('region', { name: 'My projects' })
const project = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const quotes = (page: Page) => page.getByRole('region', { name: 'Quote' })
const rings = (page: Page) => page.getByRole('region', { name: 'Rings' })
const score = (page: Page) => page.getByRole('img', { name: /^Day score/ })
const pill = (page: Page, name: string) => sheet(page).getByRole('radio', { name, exact: true })
/** What the server has, without what was taken back. */
const saved = async (page: Page, table: 'logs' | 'items' | 'projects') =>
  ((await onTwin(page, table)) as { deleted_at: string | null; source?: string; value?: number; name?: string; title?: string }[]).filter(
    (row) => !row.deleted_at,
  )
const timed = async (page: Page) => (await saved(page, 'logs')).filter(({ source }) => source === 'timer').map(({ value }) => value)

/** Loads the page again when this browser has forgotten everything, so what is there comes from the server. */
async function comeBack(page: Page) {
  await forgetCopy(page)
  await page.reload()
  await rings(page).waitFor()
}

/** Adds a project with its steps, only with the keys. */
async function addProject(page: Page, name: string, ...steps: string[]) {
  await projects(page).getByRole('button', { name: 'New project' }).first().click()
  await expect(sheet(page).getByRole('textbox', { name: 'Name' })).toBeFocused()
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
  await expect(sheet(page)).toHaveCount(0)
  await project(page, name).getByRole('button', { name: `step for ${name}` }).click()
  for (const step of steps) {
    await page.keyboard.type(step)
    await page.keyboard.press('Enter')
  }
  await page.keyboard.press('Escape')
}
/** Counts what a tick is celebrated with: the "+1", and the touch that its sound begins with. */
async function countCheers(page: Page) {
  await page.evaluate(() => {
    const cheers = { pops: 0, sounds: 0 }
    new MutationObserver((all) => {
      for (const { addedNodes } of all) for (const node of addedNodes) if ((node as Element).className === 'effect-pop') cheers.pops += 1
    }).observe(document.body, { childList: true, subtree: true })
    AudioContext.prototype.createBufferSource = function count(this: AudioContext) {
      cheers.sounds += 1
      return new AudioBufferSourceNode(this)
    }
    Object.assign(window, { cheers })
  })
  return () => page.evaluate(() => (window as unknown as { cheers: { pops: number; sounds: number } }).cheers)
}
const steps = (page: Page, name: string) => project(page, name).locator('li:not([inert]) .line-title')

/** The clock goes on here: steps stand in the order in which they were added. */
async function openToday(page: Page) {
  await openDay(page)
  await page.clock.setSystemTime(new Date('2027-09-10T13:10:00Z'))
}

test.describe('my projects', () => {
  test('a ticked step changes the card, the list, the ring and the score, and Undo takes all of it back', async ({ page }) => {
    await openToday(page)
    await addProject(page, 'Kitchen', 'Measure', 'Pick a color', 'Buy the paint', 'First coat')
    await expect(steps(page, 'Kitchen')).toHaveText(['Measure', 'Pick a color', 'Buy the paint'])
    await expect(project(page, 'Kitchen')).toContainText('0 of 4')
    await expect(rings(page)).toContainText('3 of 7 done')
    const before = await score(page).getAttribute('aria-label')

    await check(page, 'Measure').click()
    await expect(page.locator('.effect-pop')).toHaveText('+1')
    await expect(project(page, 'Kitchen')).toContainText('1 of 4')
    await expect(rings(page)).toContainText('4 of 8 done')
    await expect(steps(page, 'Kitchen')).toHaveText(['Pick a color', 'Buy the paint', 'First coat'])
    await expect(page.getByRole('button', { name: 'Done (4)' })).toBeVisible()
    expect(await score(page).getAttribute('aria-label')).not.toBe(before)

    await page.keyboard.press('Control+z')
    await expect(message(page)).toContainText('Undone: Measure done')
    await expect(steps(page, 'Kitchen')).toHaveText(['Measure', 'Pick a color', 'Buy the paint'])
    await expect(rings(page)).toContainText('3 of 7 done')
    await expect(score(page)).toHaveAttribute('aria-label', before!)

    await check(page, 'Measure').click()
    await expect(rings(page)).toContainText('4 of 8 done')
    await expect.poll(async () => (await saved(page, 'items')).filter(({ title }) => title === 'Measure')).toHaveLength(1)
    await comeBack(page)
    await expect(project(page, 'Kitchen')).toContainText('1 of 4')
    await expect(rings(page)).toContainText('4 of 8 done')
  })

  test('a second quick click takes the tick back, and the step has no day again', async ({ page }) => {
    await openToday(page)
    await addProject(page, 'Kitchen', 'Measure', 'Pick a color')
    const place = await spot(check(page, 'Measure'))
    await clickFast(page, [place, place], 120)
    await expect(project(page, 'Kitchen')).toContainText('0 of 2')
    await expect(rings(page)).toContainText('3 of 7 done')
    expect((await dayList(page)).Anytime).toEqual(['any Read 20 pages'])
    await expect(steps(page, 'Kitchen')).toHaveText(['Measure', 'Pick a color'])
  })

  test('a step gets a day in the sheet of a line, and is in the list and still in its project', async ({ page }) => {
    await openToday(page)
    await addProject(page, 'Kitchen', 'Measure', 'Pick a color')
    await project(page, 'Kitchen').getByRole('button', { name: 'Measure' }).click()
    await pill(page, 'Fixed').click()
    await sheet(page).getByRole('textbox', { name: 'Time' }).fill('17:30')
    await page.keyboard.press('Enter')
    await expect(words(page, 'Measure')).toBeVisible()
    await expect(project(page, 'Kitchen')).toContainText('today 17:30')
    await expect(rings(page)).toContainText('3 of 8 done')

    // The same tick, whichever is clicked.
    await page.getByRole('region', { name: 'Day list' }).getByRole('checkbox', { name: 'Measure' }).click()
    await expect(project(page, 'Kitchen')).toContainText('1 of 2')
    await expect(steps(page, 'Kitchen')).toHaveText(['Pick a color'])
    await page.keyboard.press('Control+z')
    await words(page, 'Measure').click()
    await pill(page, 'No day').click()
    await page.keyboard.press('Escape')
    await expect(message(page)).toContainText('Measure waits in its project now')
    await expect(rings(page)).toContainText('3 of 7 done')
    await expect(page.getByRole('region', { name: 'Quick tasks' })).not.toContainText('Measure')
    await expect(steps(page, 'Kitchen')).toHaveText(['Measure', 'Pick a color'])
  })

  test('removing a project takes its open steps along, and Undo brings back all of it', async ({ page }) => {
    await openToday(page)
    await addProject(page, 'Kitchen', 'Measure', 'Pick a color')
    await check(page, 'Measure').click()
    await expect(rings(page)).toContainText('4 of 8 done')
    await projects(page).getByRole('button', { name: /^Kitchen/ }).click()
    await sheet(page).getByRole('button', { name: 'Remove' }).click()
    await expect(message(page)).toContainText('Kitchen removed')
    await expect(project(page, 'Kitchen')).toHaveCount(0)
    await expect(projects(page).getByRole('button', { name: 'New project' }).first()).toBeFocused()
    // What was done was done.
    await expect(rings(page)).toContainText('4 of 8 done')
    await undo(page)
    await expect(project(page, 'Kitchen')).toContainText('1 of 2')
    await expect(steps(page, 'Kitchen')).toHaveText(['Pick a color'])

    await projects(page).getByRole('button', { name: /^Kitchen/ }).click()
    await sheet(page).getByRole('button', { name: 'Remove' }).click()
    // The two of the made-up day stay.
    const others = ['Learn the guitar', 'Tidy the flat']
    await expect.poll(async () => (await saved(page, 'projects')).map(({ name }) => name)).toEqual(others)
    await comeBack(page)
    for (const name of others) await expect(project(page, name)).toBeVisible()
    await expect(project(page, 'Kitchen')).toHaveCount(0)
    await expect(rings(page)).toContainText('4 of 8 done')

    for (const name of others) {
      await projects(page).getByRole('button', { name: new RegExp(`^${name}`) }).click()
      await sheet(page).getByRole('button', { name: 'Remove' }).click()
      await expect(project(page, name)).toHaveCount(0)
    }
    await expect(projects(page)).toContainText('gets easy in small steps')
    await expect.poll(() => saved(page, 'projects')).toEqual([])
  })

  test('a paused one is folded away, and can begin again', async ({ page }) => {
    await openToday(page)
    await addProject(page, 'Kitchen', 'Measure')
    await projects(page).getByRole('button', { name: /^Kitchen/ }).click()
    await pill(page, 'Paused').click()
    await pill(page, 'Hammer').click()
    await page.keyboard.press('Escape')
    await expect(message(page)).toContainText('Kitchen is paused now')
    await expect(project(page, 'Kitchen')).toHaveCount(0)
    await projects(page).getByRole('button', { name: 'Paused or done (1)' }).click()
    await projects(page).getByRole('button', { name: /^Kitchen/ }).click()
    await expect(pill(page, 'Hammer')).toBeChecked()
    await pill(page, 'Active').click()
    await page.keyboard.press('Escape')
    await expect(steps(page, 'Kitchen')).toHaveText(['Measure'])
    await expect(projects(page).getByRole('button', { name: /^Paused or done/ })).toHaveCount(0)
  })

  test('a click on "+" adds a step, and the field goes on waiting for the next one, in Safari too', async ({ page }) => {
    await likeSafari(page)
    await openToday(page)
    await addProject(page, 'Kitchen')
    await project(page, 'Kitchen').getByRole('button', { name: 'step for Kitchen' }).click()
    const add = project(page, 'Kitchen').getByRole('button', { name: 'Add this step' })
    // Nothing is typed yet, so there is nothing to add.
    await add.click()
    await page.keyboard.type('Measure')
    await add.click()
    await page.keyboard.type('Pick a color')
    await page.keyboard.press('Enter')
    await expect(steps(page, 'Kitchen')).toHaveText(['Measure', 'Pick a color'])
  })

  test('works with the keys only, and they never get lost', async ({ page }) => {
    await openToday(page)
    await addProject(page, 'Kitchen', 'Measure', 'Pick a color', 'Buy the paint')
    await expect(project(page, 'Kitchen').getByRole('button', { name: 'step for Kitchen' })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(check(page, 'Buy the paint')).toBeFocused()
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await expect(check(page, 'Measure')).toBeFocused()
    await page.keyboard.press('Space')
    await expect(check(page, 'Pick a color')).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await expect(sheet(page)).toContainText('Pick a color')
    await page.keyboard.press('Escape')
    await check(page, 'Pick a color').press('Space')
    await expect(check(page, 'Buy the paint')).toBeFocused()
    await page.keyboard.press('Space')
    await expect(project(page, 'Kitchen')).toContainText('Every step is done.')
    await expect(project(page, 'Kitchen').getByRole('button', { name: 'step for Kitchen' })).toBeFocused()
  })

  test('without a name nothing is added, and a new one is there once when the laptop is closed over its sheet', async ({ page }) => {
    await openToday(page)
    const plus = projects(page).getByRole('button', { name: 'New project' }).first()
    await plus.click()
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toHaveCount(0)
    await expect(message(page)).toBeEmpty()
    await plus.click()
    await page.keyboard.type('Kitchen')
    await hide(page, true)
    await expect(project(page, 'Kitchen')).toHaveCount(1)
    await hide(page, false)
    await page.keyboard.type(' and hall')
    await page.keyboard.press('Escape')
    await expect(project(page, 'Kitchen and hall')).toHaveCount(1)
    await expect(project(page, 'Kitchen')).toHaveCount(0)
  })

  test('on a past day a step was done there, and on a future one it can not be ticked', async ({ page }) => {
    await openToday(page)
    await addProject(page, 'Kitchen', 'Measure', 'Pick a color')
    await page.getByRole('radio', { name: /^Saturday, 11/ }).click()
    const cheers = await countCheers(page)
    await check(page, 'Measure').click()
    await expect(message(page)).toContainText('That day has not come yet.')
    await expect(project(page, 'Kitchen')).toContainText('0 of 2')
    // Nothing was done, so nothing is celebrated.
    expect(await cheers()).toEqual({ pops: 0, sounds: 0 })
    await page.getByRole('radio', { name: /^Thursday, 9/ }).click()
    await check(page, 'Measure').first().click()
    await expect(project(page, 'Kitchen')).toContainText('1 of 2')
    expect(await cheers()).toEqual({ pops: 1, sounds: 1 })
    await expect.poll(async () => (await dayList(page)).Done).toContain('any Measure *')
    await page.getByRole('button', { name: 'Back to today' }).click()
    await expect(rings(page)).toContainText('3 of 7 done')
  })
})

/** The tab is hidden, or looked at again. A test can't really do that, so the page is told so. */
const hide = (page: Page, isHidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    document.dispatchEvent(new Event('visibilitychange'))
  }, isHidden)

/** The clock of the page stands still, and only goes on when the test says so. */
async function openCalm(page: Page) {
  await openDay(page)
  await page.clock.setSystemTime(new Date('2027-09-10T13:10:00Z'))
  await page.clock.pauseAt(new Date('2027-09-10T13:10:30Z'))
}
const start = (page: Page) => calm(page).getByRole('button', { name: 'Start' })
const stop = (page: Page) => calm(page).getByRole('button', { name: 'Stop' })
/** How big the circle is drawn: 0 to 1. */
const full = (page: Page) => calm(page).locator('.breath').evaluate((circle) => Number((circle as HTMLElement).style.getPropertyValue('--full')))

test.describe('calm mind', () => {
  test('the circle grows for 4 seconds and shrinks for 6, and the words say so', async ({ page }) => {
    await openCalm(page)
    await calm(page).scrollIntoViewIfNeeded()
    await start(page).click()
    await expect(calm(page)).toContainText('Breathe in')
    await expect(calm(page)).toContainText('Minute 1 of 3')
    await page.clock.runFor(2000)
    await expect.poll(() => full(page)).toBeCloseTo(0.5, 1)
    await page.clock.runFor(2000)
    await expect(calm(page)).toContainText('Breathe out')
    await expect.poll(() => full(page)).toBeCloseTo(1, 1)
    await page.clock.runFor(5900)
    await expect(calm(page)).toContainText('Breathe out')
    await page.clock.runFor(200)
    await expect(calm(page)).toContainText('Breathe in')
    await expect.poll(() => full(page)).toBeCloseTo(0, 1)
  })

  test('one minute changes the card, is one log, and Undo takes it back', async ({ page }) => {
    await openCalm(page)
    await calm(page).getByRole('radio', { name: '1 min' }).click()
    await start(page).click()
    await page.clock.runFor(59_000)
    await expect(calm(page)).not.toContainText('min today')
    await page.clock.runFor(1100)
    await expect(calm(page)).toContainText('1 min today')
    await expect(calm(page)).toContainText('Well done')
    await expect(start(page)).toBeFocused()
    await page.keyboard.press('Control+z')
    await page.clock.runFor(100)
    await expect(message(page)).toContainText('Undone: 1 calm minute')
    await expect(calm(page)).not.toContainText('min today')
  })

  test('stopped early, the whole minutes count, as one step and still after a reload', async ({ page }) => {
    await openCalm(page)
    await calm(page).getByRole('radio', { name: '5 min' }).click()
    await start(page).click()
    await page.clock.runFor(150_000)
    await expect(calm(page)).toContainText('Minute 3 of 5')
    await stop(page).click()
    await expect(calm(page)).toContainText('2 min today')
    await page.keyboard.press('Control+z')
    await expect(calm(page)).not.toContainText('min today')
    await start(page).click()
    await page.clock.runFor(61_000)
    await stop(page).click()
    await expect(calm(page)).toContainText('1 min today')
    await expect.poll(() => timed(page)).toEqual([1])
    await page.clock.resume()
    await comeBack(page)
    await expect(calm(page)).toContainText('1 min today')
  })

  test('a hidden tab waits, and goes on from the same place', async ({ page }) => {
    await openCalm(page)
    await start(page).click()
    await page.clock.runFor(70_000)
    await hide(page, true)
    await expect.poll(() => timed(page)).toEqual([1])
    await page.clock.runFor(600_000)
    expect(await timed(page)).toEqual([1])
    await hide(page, false)
    await expect(calm(page)).toContainText('Minute 2 of 3')
    await page.clock.runFor(49_000)
    await expect(calm(page)).toContainText('1 min today')
    await page.clock.runFor(2000)
    await expect(calm(page)).toContainText('2 min today')
    await expect.poll(() => timed(page)).toEqual([2])
  })

  test('closing the page loses no whole minute', async ({ page }) => {
    await openCalm(page)
    await start(page).click()
    await page.clock.runFor(125_000)
    await page.clock.resume()
    await page.reload()
    await expect(calm(page)).toContainText('2 min today')
    await expect(start(page)).toBeVisible()
    await expect.poll(() => timed(page)).toEqual([2])
  })

  test('a double click only starts it, and the keys start and stop it', async ({ page }) => {
    await openCalm(page)
    await start(page).dblclick()
    await expect(stop(page)).toBeVisible()
    await page.keyboard.press('Space')
    await expect(start(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(stop(page)).toBeFocused()
  })

  test('another day only shows its minutes', async ({ page }) => {
    await openDay(page)
    await page.getByRole('radio', { name: /^Wednesday, 8/ }).click()
    await expect(calm(page).getByRole('img', { name: '10 minutes' })).toBeVisible()
    await expect(start(page)).toHaveCount(0)
    await page.getByRole('radio', { name: /^Thursday, 9/ }).click()
    await expect(calm(page)).toContainText('No calm minutes on this day.')
    await page.getByRole('radio', { name: /^Saturday, 11/ }).click()
    await expect(calm(page)).toContainText('That day has not come yet.')
  })

  test('with less motion nothing grows, and a ring fills up instead', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openCalm(page)
    await calm(page).scrollIntoViewIfNeeded()
    await start(page).click()
    await expect(calm(page).locator('.breath > i')).toHaveCount(0)
    const left = () => calm(page).locator('.breath-ring').evaluate((ring) => Number.parseFloat(getComputedStyle(ring).strokeDashoffset))
    await expect.poll(left).toBeCloseTo(1, 1)
    await page.clock.runFor(4000)
    await expect.poll(left).toBeCloseTo(0, 1)
  })
})

const line = (page: Page) => quotes(page).locator('.quote')

test.describe('the quote', () => {
  test('stays the same all day, is another one tomorrow, and a button shows more', async ({ page }) => {
    await openDay(page)
    const first = await line(page).textContent()
    await page.reload()
    await expect(line(page)).toHaveText(first!)
    await quotes(page).getByRole('button', { name: 'Another quote' }).click()
    await expect(line(page)).not.toHaveText(first!)
    const second = await line(page).textContent()
    await page.getByRole('radio', { name: /^Saturday, 11/ }).click()
    await expect(line(page)).not.toHaveText(second!)
    await expect(line(page)).not.toHaveText(first!)
  })

  test('comes from the list of the owner, and an empty list brings back the first ten', async ({ page }) => {
    await openDay(page)
    const first = await line(page).textContent()
    const settings = quotes(page).getByRole('button', { name: 'Your quotes' })
    const list = sheet(page).getByRole('textbox', { name: 'One quote in each line' })
    await settings.press('Enter')
    await expect(list).toHaveValue(/^Start with five minutes\.\n/)
    await list.fill('My own line\n\n')
    await page.keyboard.press('Escape')
    await expect(message(page)).toContainText('Your quotes are changed')
    await expect(line(page)).toHaveText('My own line')
    await expect(settings).toBeFocused()
    await undo(page)
    await expect(line(page)).toHaveText(first!)

    await settings.click()
    await list.fill('My own line')
    await page.keyboard.press('Escape')
    await expect.poll(async () => JSON.stringify(await onTwin(page, 'cards'))).toContain('My own line')
    await comeBack(page)
    await expect(line(page)).toHaveText('My own line')
    await settings.click()
    await list.fill(' ')
    await page.keyboard.press('Escape')
    await expect(line(page)).toHaveText(first!)
  })
})

test.describe('all words of the three cards can be read', () => {
  // Contrast is measured behind every word, pixel by pixel. That takes a busy computer a while.
  test.describe.configure({ timeout: 40_000 })

  for (const { key: color, name } of COLORS) {
    test(`in ${name}`, async ({ page }) => {
      await page.addInitScript((look) => localStorage.setItem('look', JSON.stringify(look)), { color, sound: false })
      await openToday(page)
      await addProject(page, 'Kitchen', 'Measure', 'Pick a color')
      await check(page, 'Measure').click()
      await expect(steps(page, 'Kitchen')).toHaveText(['Pick a color'])
      await expect(message(page)).toBeEmpty({ timeout: 15_000 })
      for (const card of [calm, projects, quotes]) {
        await card(page).scrollIntoViewIfNeeded()
        await still(page)
        expect(await weakText(page, card(page))).toEqual([])
      }
      await projects(page).getByRole('button', { name: /^Kitchen/ }).click()
      await still(page)
      expect(await weakText(page, sheet(page))).toEqual([])
      await page.keyboard.press('Escape')
      await expect(sheet(page)).toHaveCount(0)

      await quotes(page).getByRole('button', { name: 'Your quotes' }).click()
      await still(page)
      expect(await weakText(page, sheet(page))).toEqual([])
      await page.keyboard.press('Escape')
      await expect(sheet(page)).toHaveCount(0)

      // The circle is at its biggest and brightest behind the words when it turns around.
      await calm(page).scrollIntoViewIfNeeded()
      await page.clock.pauseAt(new Date('2027-09-10T13:20:00Z'))
      await start(page).click()
      await page.clock.runFor(3900)
      await expect.poll(() => full(page)).toBeGreaterThan(0.95)
      expect(await weakText(page, calm(page))).toEqual([])
      // It really was this color, all the time.
      await expect(page.locator('html')).toHaveAttribute('data-color', color)
    })
  }
})
