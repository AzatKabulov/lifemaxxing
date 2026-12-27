import { COLORS } from '@lifemaxxing/core'
import { expect, type Page } from '@playwright/test'
import { cutOff } from './cards.ts'
import { weakText } from './contrast.ts'
import { check, message, openDay, sheet, undo, words } from './day.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, plugIn, unplug } from './twin.ts'

// The made-up day has 90 focus minutes already: "Deep work" of this morning.

test.use({ timezoneId: 'UTC' })

const card = (page: Page) => page.getByRole('region', { name: 'Focus timer' })
const button = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true })
const times = (page: Page, name: string) => card(page).getByRole('radio', { name, exact: true })
const ring = (page: Page) => card(page).getByRole('timer')
/** Friday's clock goes to another time and stands still there. */
const clock = (page: Page, at: string, day = 10) => page.clock.setFixedTime(new Date(`2027-09-${day}T${at}Z`))
/** From here on the clock runs. */
const runFrom = (page: Page, at: string) => page.clock.setSystemTime(new Date(`2027-09-10T${at}Z`))
/** What the server has of the rounds that were counted. */
const counted = async (page: Page) =>
  ((await onTwin(page, 'logs')) as unknown as { deleted_at: string | null; source: string; value: number; day: string }[]).filter(
    ({ deleted_at, source }) => !deleted_at && source === 'timer',
  )
const minutes = async (page: Page) => (await counted(page)).map(({ value }) => value)
const rounds = async (page: Page) => (await onTwin(page, 'focus_sessions')) as unknown as { stopped_at: string | null }[]
const START = 'Start a focus round'
/** With the button in the sheet of a line. */
const focusOn = async (page: Page, title: string) => {
  await words(page, title).click()
  await sheet(page).getByRole('button', { name: START }).click()
  await expect(sheet(page)).toHaveCount(0)
}

test('a round starts, waits, goes on and is stopped, and Undo takes it back', async ({ page }) => {
  await openDay(page)
  await expect(ring(page)).toHaveAccessibleName('25:00, 90 min today')
  await button(page, 'Start').click()
  await expect(ring(page)).toHaveAccessibleName('25:00 left, round 1 today')
  await expect(card(page)).toContainText('Until 13:35')
  await expect(page).toHaveTitle('Focus until 13:35')

  await clock(page, '13:17:30')
  await expect(ring(page)).toHaveAccessibleName('17:30 left, round 1 today')
  await button(page, 'Pause').click()
  await clock(page, '15:00:00')
  await expect(ring(page)).toHaveAccessibleName('17:30 left, paused')
  await expect(page).toHaveTitle('Focus paused')
  await button(page, 'Go on').click()
  await expect(card(page)).toContainText('Until 15:17')

  await clock(page, '15:05:00')
  await expect(ring(page)).toHaveAccessibleName('12:30 left, round 1 today')
  await button(page, 'Stop').click()
  await expect(message(page)).toContainText('12 focus minutes')
  await expect(ring(page)).toHaveAccessibleName('25:00, 102 min today')
  await expect(page).toHaveTitle('Lifemaxxing')
  await undo(page)
  await expect(ring(page)).toHaveAccessibleName('12:30 left, round 1 today')
  await button(page, 'Stop').click()
  await expect.poll(() => minutes(page)).toEqual([12])
})

test('a round that ends while the laptop is closed is counted once, with the right minutes', { tag: '@safari' }, async ({ page, context }) => {
  await openDay(page)
  await times(page, 'Deep 50/10').click()
  await button(page, 'Start').click()
  await expect(ring(page)).toHaveAccessibleName('50:00 left, round 1 today')
  await clock(page, '13:20:00')
  await page.reload()
  await expect(ring(page)).toHaveAccessibleName('40:00 left, round 1 today')
  await expect.poll(() => rounds(page)).toHaveLength(1)
  await page.close()

  const later = await context.newPage()
  await openDay(later, { at: '20:00' })
  await expect(message(later)).toContainText('50 focus minutes')
  await expect(ring(later)).toHaveAccessibleName('50:00, 140 min today')
  await expect.poll(() => minutes(later)).toEqual([50])
  await later.reload()
  await expect(ring(later)).toHaveAccessibleName('50:00, 140 min today')
  await expect(message(later)).toBeEmpty()

  // Also on a laptop that knows nothing of it but what the server has.
  await forgetCopy(later)
  await later.reload()
  await expect(ring(later)).toHaveAccessibleName('50:00, 140 min today')
  expect(await minutes(later)).toEqual([50])
})

test('at night the laptop is closed: the round belongs to the day on which it began', async ({ page }) => {
  await openDay(page, { at: '20:00' })
  await button(page, 'Start').click()
  await expect.poll(() => rounds(page)).toHaveLength(1)
  await clock(page, '09:00:00', 11)
  await page.reload()
  await expect.poll(async () => (await counted(page)).map(({ day, value }) => [day, value])).toEqual([['2027-09-10', 25]])
})

test('the end is seen on the second, then comes the break, and the next round only starts by hand', async ({ page }) => {
  test.setTimeout(40_000)
  await openDay(page)
  await button(page, 'Start').click()
  await expect.poll(() => rounds(page)).toHaveLength(1)
  await runFrom(page, '13:34:55')
  await page.reload()
  await expect(ring(page)).toHaveAccessibleName(/^00:0\d left, round 1 today$/)
  await expect(ring(page)).toHaveAccessibleName(/^0[45]:\d\d left, break$/, { timeout: 10_000 })
  await expect(message(page)).toContainText('25 focus minutes')
  await expect(card(page)).toContainText('Break until 13:40')
  await expect(page).toHaveTitle('Break until 13:40')
  await expect.poll(() => minutes(page)).toEqual([25])

  await runFrom(page, '13:39:56')
  await page.reload()
  await expect(message(page)).toContainText('The break is over.', { timeout: 10_000 })
  await expect(button(page, 'Start')).toBeVisible()
  await expect(ring(page)).toHaveAccessibleName('25:00, 115 min today')
})

test('a second tab shows the same round and can stop it, and it still counts once', async ({ page, context }) => {
  await openDay(page)
  const other = await context.newPage()
  await openDay(other)
  const tabs = [page, other]
  await button(page, 'Start').click()
  await expect(ring(other)).toHaveAccessibleName('25:00 left, round 1 today')
  await button(other, 'Pause').click()
  await expect(ring(page)).toHaveAccessibleName('25:00 left, paused')
  await button(page, 'Go on').click()
  await expect(button(other, 'Pause')).toBeVisible()

  for (const tab of tabs) await clock(tab, '13:36:00')
  for (const tab of tabs) await expect(ring(tab)).toHaveAccessibleName('04:00 left, break')
  await Promise.all(tabs.map((tab) => tab.evaluate(() => dispatchEvent(new Event('focus')))))
  await expect.poll(() => minutes(page)).toEqual([25])
  await button(other, 'End break').click()
  for (const tab of tabs) await expect(ring(tab)).toHaveAccessibleName('25:00, 115 min today')
  await expect.poll(async () => (await rounds(page))[0]!.stopped_at).not.toBeNull()
  expect(await minutes(page)).toEqual([25])
})

test('without a connection it counts too, and the server hears of it later', async ({ page }) => {
  await openDay(page)
  await unplug(page)
  await button(page, 'Start').click()
  await expect(button(page, 'Pause')).toBeVisible()
  await clock(page, '14:30:00')
  await page.reload()
  await expect(ring(page)).toHaveAccessibleName('25:00, 115 min today', { timeout: 10_000 })
  expect(await minutes(page)).toEqual([])
  await plugIn(page)
  await expect.poll(() => minutes(page), { timeout: 10_000 }).toEqual([25])
})

test('own times are added, changed and removed, and Undo brings them back', async ({ page }) => {
  await openDay(page)
  await button(page, '+ Your own').click()
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill('Piano')
  await sheet(page).getByRole('textbox', { name: 'Focus' }).fill('1h10')
  await sheet(page).getByRole('textbox', { name: 'Break' }).fill('0')
  await sheet(page).getByRole('button', { name: 'Add' }).click()
  await expect(message(page)).toContainText('Piano 70 added')
  await expect(times(page, 'Piano 70')).toBeChecked()
  await expect(ring(page)).toHaveAccessibleName('70:00, 90 min today')

  await button(page, 'Change Piano 70').click()
  await sheet(page).getByRole('button', { name: 'Focus, shorter' }).click()
  await sheet(page).getByRole('button', { name: 'Break, longer' }).click()
  await page.keyboard.press('Escape')
  await expect(times(page, 'Piano 65/1')).toBeChecked()
  await page.reload()
  await expect(times(page, 'Piano 65/1')).toBeVisible()

  await times(page, 'Classic 25/5').click()
  await button(page, 'Change Classic 25/5').click()
  await sheet(page).getByRole('button', { name: 'Remove' }).click()
  await expect(times(page, 'Classic 25/5')).toHaveCount(0)
  await expect(times(page, 'Deep 50/10')).toBeChecked()
  await page.reload()
  await expect(times(page, 'Deep 50/10')).toBeVisible()
  await expect(times(page, 'Classic 25/5')).toHaveCount(0)

  await button(page, 'Change Deep 50/10').click()
  await sheet(page).getByRole('button', { name: 'Remove' }).click()
  await expect(times(page, 'Deep 50/10')).toHaveCount(0)
  await undo(page)
  await expect(times(page, 'Deep 50/10')).toBeVisible()
})

test('what is not a length is not taken, and the times that stand there can be added as they are', async ({ page }) => {
  await openDay(page)
  await button(page, '+ Your own').click()
  await sheet(page).getByRole('textbox', { name: 'Focus' }).fill('forever')
  await page.keyboard.press('Enter')
  await expect(sheet(page)).toContainText('That is not a length')
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await expect(card(page).getByRole('radio')).toHaveCount(4)
  await button(page, '+ Your own').click()
  await sheet(page).getByRole('button', { name: 'Add' }).click()
  await expect(times(page, '45/15')).toBeChecked()
  await expect(card(page).getByRole('radio')).toHaveCount(5)
})

test('without any times there is still a round', async ({ page }) => {
  await openDay(page)
  for (const left of [3, 2, 1, 0]) {
    await card(page).getByRole('button', { name: /^Change/ }).click()
    await sheet(page).getByRole('button', { name: 'Remove' }).click()
    await expect(card(page).getByRole('radio')).toHaveCount(left)
  }
  await button(page, 'Start').click()
  await expect(ring(page)).toHaveAccessibleName('25:00 left, round 1 today')
})

test('any line starts a round, and the card says what it is for', async ({ page }) => {
  await openDay(page)
  await focusOn(page, 'Call Mum')
  await expect(message(page)).toContainText('Call Mum: focus until 13:35')
  await expect(card(page)).toContainText('Call Mum')
  await clock(page, '13:18:00')
  await expect(ring(page)).toHaveAccessibleName('17:00 left, round 1 today')

  // Another one takes its place, and the minutes up to now are kept.
  await focusOn(page, 'Gym')
  await expect(message(page)).toContainText('Gym: focus until 13:43')
  await expect.poll(() => minutes(page)).toEqual([8])
  await undo(page)
  await expect(card(page)).toContainText('Call Mum')
  await expect(ring(page)).toHaveAccessibleName('17:00 left, round 1 today')

  // It is done, so there is nothing to focus on.
  await page.getByRole('button', { name: 'Done (3)' }).click()
  await words(page, 'Deep work').click()
  await expect(sheet(page).getByRole('button', { name: 'Remove' })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: START })).toHaveCount(0)
})

test('a line that repeats keeps its name in the round, also after a reload', async ({ page }) => {
  await openDay(page)
  await page.getByRole('textbox', { name: 'Tell me your day' }).fill('Piano every day')
  await page.keyboard.press('Enter')
  await expect(words(page, 'Piano')).toHaveCount(1)
  // For all of them there is no round, only for one day.
  await words(page, 'Piano').click()
  await sheet(page).getByRole('radio', { name: 'From here on' }).click()
  await expect(sheet(page).getByRole('button', { name: START })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await focusOn(page, 'Piano')
  await expect(message(page)).toContainText('Piano: focus until 13:35')
  await expect(words(page, 'Piano')).toHaveCount(1)
  await clock(page, '13:41:00')
  await page.reload()
  await expect(message(page)).toContainText('Piano: 25 focus minutes')
  await expect(button(page, 'What is it for? Piano')).toBeVisible()
})

test('a task on the page Tasks starts one, with what was just typed there', async ({ page }) => {
  await openDay(page)
  await page.goto('/tasks')
  await page.getByRole('list', { name: 'Inbox' }).getByRole('button', { name: 'Buy milk' }).click()
  await sheet(page).getByRole('textbox', { name: 'What' }).fill('Buy oat milk')
  await sheet(page).getByRole('button', { name: START }).click()
  await expect(message(page)).toContainText('Buy oat milk: focus until 13:35')
  await expect(page).toHaveTitle('Focus until 13:35')
  await page.goto('/')
  await expect(ring(page)).toHaveAccessibleName('25:00 left, round 1 today')
  await expect(card(page)).toContainText('Buy oat milk')
})

test('Ctrl+K starts one from any page', async ({ page }) => {
  await openDay(page)
  await page.goto('/me')
  await page.getByRole('button', { name: 'Find or add' }).waitFor()
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Find or add' }).fill('focus')
  await expect(page.getByRole('option', { selected: true })).toHaveText(START)
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('Focus until 13:35')
  await expect(page).toHaveURL('/me')
  await expect(page).toHaveTitle('Focus until 13:35')
  await undo(page)
  await expect(page).toHaveTitle('Lifemaxxing')
})

test('the times that are picked on the card count for every start: from a line, on Tasks and with Ctrl+K', async ({ page }) => {
  await openDay(page)
  await times(page, 'Long 90/20').click()
  await focusOn(page, 'Call Mum')
  await expect(message(page)).toContainText('Call Mum: focus until 14:40')
  await expect(ring(page)).toHaveAccessibleName('90:00 left, round 1 today')
  await undo(page)
  await expect(times(page, 'Long 90/20')).toBeChecked()

  await page.getByRole('link', { name: 'Tasks' }).click()
  await page.getByRole('list', { name: 'Inbox' }).getByRole('button', { name: 'Buy milk' }).click()
  await sheet(page).getByRole('button', { name: START }).click()
  await expect(message(page)).toContainText('Buy milk: focus until 14:40')
  await undo(page)

  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Find or add' }).fill('focus')
  await page.keyboard.press('Enter')
  await expect(message(page)).toContainText('Focus until 14:40')
})

test('the card picks a task too, and goes on with it after the break', async ({ page }) => {
  await openDay(page)
  await button(page, 'What is it for? Just focus').click()
  await sheet(page).getByRole('radio', { name: 'Buy milk' }).click()
  await sheet(page).getByRole('button', { name: 'OK' }).click()
  await button(page, 'Start').click()
  await clock(page, '13:37:00')
  await expect(ring(page)).toHaveAccessibleName('03:00 left, break')
  await button(page, 'Next round').click()
  await expect(card(page)).toContainText('Until 14:02')
  await expect(card(page)).toContainText('Buy milk')
  await expect(ring(page)).toHaveAccessibleName('25:00 left, round 2 today')
  await button(page, 'Stop').click()
  await expect(button(page, 'What is it for? Buy milk')).toBeVisible()
})

test('a round for a line and its tick together count its length once', async ({ page }) => {
  await openDay(page)
  await page.getByRole('button', { name: 'Done (3)' }).click()
  await check(page, 'Deep work').click()
  await expect(ring(page)).toHaveAccessibleName('25:00, ready')
  // For a moment the line is still on its way.
  await expect(words(page, 'Deep work')).toHaveCount(1)
  await focusOn(page, 'Deep work')
  await clock(page, '13:41:00')
  await page.reload()
  await expect(ring(page)).toHaveAccessibleName('25:00, 25 min today')
  await check(page, 'Deep work').click()
  await expect(ring(page)).toHaveAccessibleName('25:00, 90 min today')
})

test('with the keys alone, and the keys never get lost', async ({ page }) => {
  await openDay(page)
  await button(page, 'Start').focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Pause')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Stop')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Start')).toBeFocused()
  await expect(message(page)).toContainText('Focus stopped, nothing counted')
  await page.keyboard.press('Control+z')
  await expect(button(page, 'Pause')).toBeVisible()
})

test('a double click starts one round and does not pause it', async ({ page }) => {
  await openDay(page)
  await button(page, 'Start').dblclick()
  await expect(button(page, 'Pause')).toBeVisible()
  await expect.poll(() => rounds(page)).toHaveLength(1)
  await expect(ring(page)).toHaveAccessibleName('25:00 left, round 1 today')
})

test('nothing jumps when a round starts, waits and ends', async ({ page }) => {
  await openDay(page)
  await card(page).scrollIntoViewIfNeeded()
  await still(page)
  const places = async () => {
    const [whole, first] = await Promise.all([card(page).boundingBox(), card(page).locator('.focus-buttons button').first().boundingBox()])
    return [whole!.y, whole!.height, first!.x, first!.y]
  }
  const before = await places()
  for (const name of ['Start', 'Pause', 'Stop']) {
    await button(page, name).click()
    await still(page)
    expect(await places(), `after ${name}`).toEqual(before)
  }
})

test('other days show what there was', async ({ page }) => {
  await openDay(page)
  await page.getByRole('radio', { name: /9 September/ }).first().click()
  await expect(card(page).getByRole('img', { name: '90 minutes' })).toBeVisible()
  await expect(button(page, 'Start')).toHaveCount(0)
  await page.getByRole('radio', { name: /11 September/ }).first().click()
  await expect(card(page).getByRole('timer')).toHaveCount(0)
  await expect(card(page)).not.toContainText('focus minutes')
})

test('nothing sticks out of the card on any width, also with long words', async ({ page }) => {
  test.setTimeout(40_000)
  await openDay(page)
  await button(page, '+ Your own').click()
  await sheet(page).getByRole('textbox', { name: 'Name' }).fill('Learning a very long new piece of music')
  await sheet(page).getByRole('textbox', { name: 'Focus' }).fill('600')
  await sheet(page).getByRole('button', { name: 'Add' }).click()
  await expect(times(page, 'Learning a very long new piece of music 600/15')).toBeChecked()
  for (const runs of [false, true]) {
    if (runs) await button(page, 'Start').click()
    for (const width of [1920, 1440, 1100, 900, 700, 390]) {
      await page.setViewportSize({ width, height: 900 })
      const out = (await cutOff(page)).filter((what) => what.startsWith('focus'))
      expect(out, `at ${width}`).toEqual([])
    }
  }
})

test.describe('all words of the card can be read', () => {
  // Contrast is measured behind every word, pixel by pixel. That takes a busy computer a while.
  test.describe.configure({ timeout: 40_000 })
  for (const { key: color, name } of COLORS) {
    test(`in ${name}`, async ({ page }) => {
      await page.addInitScript((look) => localStorage.setItem('look', JSON.stringify(look)), { color, sound: false })
      await openDay(page)
      const isClear = async () => {
        await card(page).scrollIntoViewIfNeeded()
        await still(page)
        expect(await weakText(page, card(page))).toEqual([])
      }
      await isClear()
      await button(page, '+ Your own').click()
      await still(page)
      expect(await weakText(page, sheet(page))).toEqual([])
      await page.keyboard.press('Escape')
      await expect(sheet(page)).toHaveCount(0)
      await button(page, 'Start').click()
      await isClear()
      await button(page, 'Pause').click()
      await isClear()
      await button(page, 'Go on').click()
      await clock(page, '13:36:00')
      await expect(ring(page)).toHaveAccessibleName('04:00 left, break')
      await isClear()
    })
  }
})
