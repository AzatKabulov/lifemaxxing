import type { Log } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'
import { check, dayList, field, message, openDay, sheet, suggestion, words } from './day.ts'
import { clickFast, spot } from './hand.ts'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, plugIn, unplug } from './twin.ts'

// The preview once swallowed fast clicks during a move. These tests click with a real mouse, as fast as a hand can.

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first()
const quick = (page: Page) => page.getByRole('region', { name: 'Quick tasks' })

test('7 different controls within a second, and all 7 count', async ({ page }) => {
  await page.goto('/parts')
  await still(page)
  const spots = [
    await spot(button(page, 'Start')),
    await spot(page.getByRole('radio', { name: 'Long 90/20' })),
    await spot(page.getByRole('slider', { name: 'Sleep' }), 0.93, 0.8),
    await spot(button(page, 'More pages')),
    await spot(page.getByRole('radio', { name: 'Dark red' })),
    await spot(button(page, 'Message with Undo')),
    await spot(page.getByRole('checkbox', { name: 'Deep work' })),
  ]

  await clickFast(page, spots, 120)

  await expect(page.getByText('1 presses')).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Long 90/20' })).toBeChecked()
  await expect(page.getByRole('slider', { name: 'Sleep' })).not.toHaveAttribute('aria-valuenow', '450')
  await expect(page.getByRole('img', { name: '10 pages' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-color', 'red')
  await expect(page.getByText('Gym moved to 18:00')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Done (2)' })).toBeVisible()
})

test.describe('on the Today page', () => {
  test.use({ timezoneId: 'UTC' })

  test('7 different clicks within a second all count', { tag: '@safari' }, async ({ page }) => {
    await openDay(page)
    await still(page)
    const spots = [
      // First, because new lines push the cards below the list down. A quick task that is done is a line of the day too.
      await spot(quick(page).getByRole('button', { name: /^Done/ })),
      await spot(check(page, 'Read 20 pages')),
      await spot(check(page, 'Gym')),
      await spot(check(page, 'Call Mum')),
      await spot(check(page, 'Evening close')),
      await spot(suggestion(page, 'Meditate')),
      await spot(suggestion(page, 'Plan tomorrow')),
    ]
    await clickFast(page, spots, 120)
    await expect(page.getByRole('button', { name: 'Done (8)' })).toBeVisible()
    expect(await dayList(page)).toEqual({ Anytime: ['any Meditate, 10 min'], Evening: ['21:00 Plan tomorrow, fixed, 10 min'] })
    await expect(page.getByRole('region', { name: 'Rings' })).toContainText('8 of 10 done')
    await expect(quick(page).locator('.quick-card:not([data-gone])')).toHaveCount(2)
  })

  test('7 clicks and a drag in between all count, also a click on the line that still flies', async ({ page }) => {
    await openDay(page)
    await still(page)
    const read = check(page, 'Read 20 pages')
    const [across] = await spot(read)
    const [morning, height] = await spot(page.getByText('All done'))
    const spots = [
      await spot(quick(page).getByRole('button', { name: /^Done/ })),
      await spot(check(page, 'Gym')),
      await spot(check(page, 'Call Mum')),
      await spot(check(page, 'Evening close')),
      { from: await spot(words(page, 'Read 20 pages'), 0.3), to: [morning + 200, height] as const },
      [across, height + 6] as const,
      await spot(suggestion(page, 'Meditate')),
      await spot(suggestion(page, 'Plan tomorrow')),
    ]
    await clickFast(page, spots, 100)
    await expect(quick(page).locator('.quick-card:not([data-gone])')).toHaveCount(2)
    await expect(page.getByRole('region', { name: 'Rings' })).toContainText('8 of 10 done')
    await page.getByRole('button', { name: 'Done (8)' }).click()
    const { Done, ...open } = await dayList(page)
    expect(open).toEqual({ Anytime: ['any Meditate, 10 min'], Evening: ['21:00 Plan tomorrow, fixed, 10 min'] })
    // It was dragged into the morning and ticked there.
    expect(Done).toContain('09:00 Read 20 pages *')
  })

  test('7 different cards within a second, and all 7 are still there after a reload', { tag: '@safari' }, async ({ page }) => {
    // So high that all cards are in the window at once. No hand can scroll that fast.
    await page.setViewportSize({ width: 1920, height: 2600 })
    await openDay(page)
    await still(page)
    const card = (name: string) => page.getByRole('region', { name, exact: true })
    const dial = page.getByRole('slider', { name: 'Sleep' })
    const logs = async () => ((await onTwin(page, 'logs')) as Log[]).filter((log) => log.day === '2027-09-10' && !log.deleted_at)
    const before = (await logs()).length
    await expect(dial).toHaveAttribute('aria-valuenow', '450')
    const spots = [
      await spot(card('Food and water').getByRole('button', { name: '+ glass', exact: true })),
      // 8 hours, half way up on the right side of the dial.
      await spot(dial, 435 / 580, 127 / 284),
      await spot(card('Sugar-free').getByRole('button', { name: 'I slipped today' })),
      await spot(card('Supplements').getByRole('checkbox', { name: 'Magnesium' })),
      await spot(card('Move my body').getByRole('button', { name: /^Run/ })),
      await spot(card('Reading').getByRole('button', { name: '+ 10 pages' })),
      await spot(card('People I love').getByRole('checkbox', { name: 'Message a friend' })),
    ]
    await clickFast(page, spots, 120)

    const allThere = async () => {
      await expect(card('Food and water').getByRole('img', { name: '5 glasses', exact: true })).toBeVisible()
      await expect(dial).toHaveAttribute('aria-valuenow', '480')
      await expect(card('Sugar-free').getByRole('img', { name: '0 days' })).toBeVisible()
      await expect(card('Supplements').getByRole('checkbox', { name: 'Magnesium' })).toBeChecked()
      await expect(card('Move my body')).toContainText('30 min workout')
      await expect(card('Reading').getByRole('img', { name: '10 pages' })).toBeVisible()
      await expect(card('People I love').getByRole('checkbox', { name: 'Message a friend' })).toBeChecked()
      // The run is a line that is done, and two of the clicks were habits: (4 of 8 + 5 of 6 + 7 of 9) / 3 = 70.
      await expect(page.getByRole('region', { name: 'Rings' }).getByRole('listitem')).toHaveText([
        'Plan4 of 8 done50%',
        'Water5 of 6 glasses83%',
        'Habits7 of 9 done78%',
      ])
      await expect(page.getByRole('img', { name: 'Day score 70 of 100' })).toBeVisible()
    }
    await allThere()
    // The night was there before and only got longer. Each of the others is one more.
    await expect.poll(async () => (await logs()).length).toBe(before + 6)
    await expect.poll(async () => (await logs()).filter(({ value }) => value === 480)).toHaveLength(1)
    await forgetCopy(page)
    await page.reload()
    await allThere()
  })

  test('from day to day as fast as you can click, the last one counts', async ({ page }) => {
    await openDay(page)
    await still(page)
    const days = page.getByRole('radiogroup', { name: 'Open day' }).getByRole('radio')
    const spots = []
    for (const at of [0, 6, 2, 5, 1, 3]) spots.push(await spot(days.nth(at)))
    await clickFast(page, spots, 90)
    await expect(page).toHaveURL('/?day=2027-09-09')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Yesterday')
    expect((await dayList(page)).Done).toHaveLength(4)
  })

  test('without any sound, as in Safari when it is locked down, every click works', async ({ page }) => {
    await page.addInitScript(() => {
      for (const name of ['AudioContext', 'requestIdleCallback']) Reflect.deleteProperty(window, name)
    })
    await openDay(page)
    // The sound gets ready a moment after the page is there. That may not end in an error either.
    await page.waitForTimeout(1700)
    const dial = page.getByRole('slider', { name: 'Sleep' })
    await dial.press('ArrowRight')
    await expect(dial).toHaveAttribute('aria-valuetext', '7 h 45 min, good')
    await check(page, 'Gym').click()
    await expect(page.getByRole('region', { name: 'Rings' })).toContainText('4 of 7 done')
  })
})

test('ten fast clicks on one button are ten', async ({ page }) => {
  await page.goto('/parts')
  await still(page)
  const [x, y] = await spot(button(page, 'Save'))
  await clickFast(page, Array.from({ length: 10 }, () => [x, y] as const), 80)
  await expect(page.getByText('10 presses')).toBeVisible()
})

test('a new page can be clicked from its first frame', async ({ page }) => {
  await page.goto('/me')
  const sounds = page.getByRole('switch', { name: 'Sounds' })
  await expect(sounds).toBeChecked()
  await still(page)
  const target = await spot(sounds)
  const today = await spot(page.getByRole('link', { name: 'Today' }))
  const me = await spot(page.getByRole('link', { name: 'Me', exact: true }))

  await page.mouse.click(...today)
  await expect(page.getByRole('heading', { name: 'Anytime' })).toBeAttached()
  await page.mouse.click(...me)
  // The very first frame in which the switch is under the mouse. Everything still moves and fades then.
  await page.waitForFunction(([x, y]) => document.elementFromPoint(x, y)?.role === 'switch', target)
  await page.mouse.click(...target)
  await expect(sounds).not.toBeChecked()
})

test('the last of many menu clicks wins, and nothing is left behind', async ({ page }) => {
  await page.goto('/')
  await still(page)
  const names = ['My week', 'Notes', 'Goals', 'Me', 'Coaches', 'Tasks']
  const spots = []
  for (const name of names) spots.push(await spot(page.getByRole('link', { name, exact: true })))
  await clickFast(page, spots, 90)
  await expect(page).toHaveURL('/tasks')
  await expect(page.getByRole('main')).toHaveCount(1)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tasks')
})

test('a page that is left while it is still being filled goes away too', async ({ page }) => {
  await page.goto('/me')
  await unplug(page)
  await forgetCopy(page)
  await page.goto('/')
  await expect(page.getByLabel('Loading')).toBeVisible()
  // Slow motion, so that the rows arrive while the page is on its way out.
  const film = await page.context().newCDPSession(page)
  await film.send('Animation.enable')
  await film.send('Animation.setPlaybackRate', { playbackRate: 0.05 })
  await page.getByRole('link', { name: 'My week' }).click()
  await plugIn(page)
  await expect(page.getByRole('heading', { name: 'Anytime' })).toBeAttached()
  await film.send('Animation.setPlaybackRate', { playbackRate: 1 })
  await expect(page.getByRole('main')).toHaveCount(1)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('My week')
})

test('a second click takes a tick back before the line folds away', async ({ page }) => {
  await page.goto('/parts')
  await still(page)
  const gym = page.getByRole('checkbox', { name: 'Gym' })
  const [x, y] = await spot(gym)
  await clickFast(page, [[x, y], [x, y]], 120)
  await page.waitForTimeout(600)
  await expect(gym).not.toBeChecked()
  await expect(page.getByRole('button', { name: 'Done (1)' })).toBeVisible()
})

test('Undo in a message works at once, and the page under it too', async ({ page }) => {
  await page.goto('/parts')
  await still(page)
  await page.getByRole('button', { name: 'Message with Undo' }).click()
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('status')).toContainText('Back at 14:00')
  const [x, y] = await spot(button(page, 'Start'))
  await page.mouse.click(x, y)
  await expect(page.getByText('1 presses')).toBeVisible()
})

test.describe('with a finger on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'UTC' })

  test('an old message does not lie over the buttons of a sheet', async ({ page }) => {
    await openDay(page)
    await still(page)
    await field(page).fill('buy bread')
    await page.keyboard.press('Enter')
    await expect(message(page).getByRole('button', { name: 'Undo' })).toBeVisible()
    await words(page, 'Call Mum').tap()
    await expect(sheet(page)).toBeVisible()
    await still(page)
    for (const name of ['Remove', 'OK']) {
      const wrong = await sheet(page)
        .getByRole('button', { name, exact: true })
        .evaluate((one) => {
          const { left, top, width, height } = one.getBoundingClientRect()
          const places = [0.1, 0.3, 0.5, 0.7, 0.9].map((part) => document.elementFromPoint(left + width * part, top + height / 2))
          return places.filter((hit) => !one.contains(hit)).length
        })
      expect(wrong, `places on "${name}" that hit something else`).toBe(0)
    }
  })
})

test('the page can be clicked while a side sheet still fades away', async ({ page }) => {
  await page.goto('/parts')
  await still(page)
  const [x, y] = await spot(button(page, 'Start'))
  // Not with Playwright's own click: that may scroll the page, and then "Start" is somewhere else.
  await page.mouse.click(...(await spot(button(page, 'Side sheet'))))
  await expect(page.getByRole('dialog', { name: 'Gym' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.click(x, y)
  await expect(page.getByText('1 presses')).toBeVisible()
})

test('holding + counts on, faster and faster, and stops when it is let go', async ({ page }) => {
  await page.goto('/parts')
  await still(page)
  const [x, y] = await spot(button(page, 'More pages'))
  await page.mouse.move(x, y)
  await page.mouse.down()
  const count = async () => Number.parseInt((await page.getByRole('img', { name: /pages$/ }).getAttribute('aria-label')) ?? '', 10)
  await expect.poll(count).toBeGreaterThan(9 + 8)
  await page.mouse.up()
  const reached = await count()
  await page.waitForTimeout(300)
  expect(await count()).toBe(reached)
})

test('the dial follows the mouse in steps of 15 minutes', async ({ page }) => {
  await page.goto('/parts')
  await still(page)
  const dial = page.getByRole('slider', { name: 'Sleep' })
  const from = await spot(dial, 0.675, 0.17)
  await page.mouse.move(...from)
  await page.mouse.down()
  const seen = new Set<number>()
  for (let i = 0; i <= 20; i += 1) {
    await page.mouse.move(...(await spot(dial, 0.675 + i * 0.01, 0.17 + i * 0.024)))
    seen.add(Number(await dial.getAttribute('aria-valuenow')))
  }
  await page.mouse.up()
  expect(seen.size).toBeGreaterThan(4)
  for (const minutes of seen) expect(minutes % 15).toBe(0)
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('')
})
