import type { Profile, Rows } from '@lifemaxxxing/core'
import { expect, test as plain, type Page } from '@playwright/test'
import { still } from './still.ts'
import { test } from './test.ts'
import { forgetCopy, onTwin, plugIn, startEmpty, unplug } from './twin.ts'

// The first visit has something to save, so the tests can wait until that has arrived.
test.beforeEach(({ page }) => startEmpty(page))

const color = (page: Page, name: string) => page.getByRole('radio', { name })
const shows = (page: Page, key: string) => expect(page.locator('html')).toHaveAttribute('data-color', key)
const profile = async (page: Page) => (await onTwin(page, 'profiles'))[0] as Profile
const mistakes = async (page: Page) => (await onTwin(page, 'client_errors')) as Rows['client_errors'][]

test('color, sounds and less motion belong to the owner, not to the laptop', async ({ page }) => {
  await page.goto('/me')
  await color(page, 'Midnight blue').click()
  await page.getByRole('switch', { name: 'Sounds' }).click()
  await page.getByRole('switch', { name: 'Less motion' }).click()
  await expect.poll(() => profile(page)).toMatchObject({ color: 'midnight', sound: false, less_motion: true })

  await forgetCopy(page)
  await page.reload()
  await shows(page, 'midnight')
  await expect(page.getByRole('switch', { name: 'Sounds' })).not.toBeChecked()
  await expect(page.getByRole('switch', { name: 'Less motion' })).toBeChecked()
})

test('a second tab follows at once', { tag: '@safari' }, async ({ page, context }) => {
  await page.goto('/me')
  const other = await context.newPage()
  await other.goto('/me')
  await shows(other, 'phthalo')
  await color(page, 'Gold').click()
  await shows(other, 'gold')
  await other.getByRole('switch', { name: 'Sounds' }).click()
  await expect(page.getByRole('switch', { name: 'Sounds' })).not.toBeChecked()
  await shows(page, 'gold')
})

test('without a connection it says so after a while, and saves by itself later', async ({ page, context }) => {
  // The narrowest laptop: when the words come, there is still room for them, and nothing moves.
  await page.setViewportSize({ width: 1280, height: 750 })
  await page.goto('/me')
  await expect.poll(() => profile(page)).toMatchObject({ color: 'phthalo' })
  const late = page.getByText('Not saved yet')
  await page.clock.install()
  await context.setOffline(true)
  await color(page, 'Violet').click()
  await shows(page, 'violet')
  await expect(late).toHaveCount(0)
  const card = page.getByRole('region', { name: 'You', exact: true })
  const places = async () => [await card.boundingBox(), await color(page, 'Violet').boundingBox()]
  await still(page)
  const before = await places()
  await page.clock.runFor(10_000)
  await expect(late).toBeVisible()
  expect(await places()).toEqual(before)
  expect(await profile(page)).toMatchObject({ color: 'phthalo' })

  await context.setOffline(false)
  await expect(late).toHaveCount(0)
  expect(await profile(page)).toMatchObject({ color: 'violet' })
})

test('what was done without a connection survives a reload', { tag: '@safari' }, async ({ page }) => {
  await page.goto('/me')
  await expect.poll(() => profile(page)).toMatchObject({ color: 'phthalo' })
  await unplug(page)
  await color(page, 'Dark red').click()
  await page.getByRole('switch', { name: 'Sounds' }).click()
  await page.reload()
  await shows(page, 'red')
  await expect(page.getByRole('switch', { name: 'Sounds' })).not.toBeChecked()
  expect(await profile(page)).toMatchObject({ color: 'phthalo', sound: true })
  await plugIn(page)
  await expect.poll(() => profile(page)).toMatchObject({ color: 'red', sound: false })
  // Being without a connection is normal, not a mistake of the page.
  expect(await mistakes(page)).toEqual([])
})

test('"not saved yet" only shows when something really waits', async ({ page }) => {
  await page.goto('/me')
  await expect.poll(() => profile(page)).toMatchObject({ color: 'phthalo' })
  await unplug(page)
  await page.reload()
  // Long enough to look for news three times: at once, after 1 second and after 2 more.
  await page.waitForTimeout(3300)
  const late = page.getByText('Not saved yet')
  await expect(late).toHaveCount(0)
  await color(page, 'Gold').click()
  await expect(late).toBeVisible({ timeout: 700 })
})

test('when the browser can keep nothing itself, it asks before the page is closed too early', async ({ page }) => {
  await page.addInitScript(() => {
    indexedDB.open = () => {
      throw new DOMException('Not allowed here', 'SecurityError')
    }
  })
  await page.goto('/me')
  await color(page, 'Gold').click()
  await expect.poll(() => profile(page)).toMatchObject({ color: 'gold' })
  expect(await mistakes(page)).toMatchObject([{ message: 'SecurityError: Not allowed here' }])

  let asked = 0
  page.on('dialog', (dialog) => {
    asked += 1
    void dialog.accept()
  })
  await page.reload()
  await expect(color(page, 'Gold')).toBeChecked()
  expect(asked).toBe(0)
  await unplug(page)
  await color(page, 'Violet').click()
  await page.reload()
  expect(asked).toBe(1)
})

test('the very first start without a server says so, and goes on when it is there', async ({ page }) => {
  await page.clock.install()
  await page.addInitScript(() => localStorage.setItem('twin-off', ''))
  // A color can be picked before anything was loaded. It counts, whatever the server says later.
  await page.goto('/me')
  await color(page, 'Burnt orange').click()
  await page.getByRole('link', { name: 'Today', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 }).last()).toContainText(/day, \d+ /)
  const again = page.getByRole('button', { name: 'Try again' })
  await expect(page.getByLabel('Loading')).toBeVisible()
  await expect(again).toHaveCount(0)
  await page.clock.runFor(6000)
  await again.click()
  await expect(page.getByLabel('Loading')).toBeVisible()
  await page.clock.runFor(6000)
  await expect(page.getByText('Check your internet')).toBeVisible()

  // From here on nothing in the page happens by itself, so it is the click that brings the planner.
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000)
  await page.evaluate(() => localStorage.removeItem('twin-off'))
  await again.click()
  await expect(page.getByText('Nothing planned yet.')).toBeVisible()
  await shows(page, 'orange')
  await expect.poll(() => profile(page)).toMatchObject({ color: 'orange' })
})

test('a color that was picked while everything was still loading wins over the old one', async ({ page }) => {
  await page.goto('/me')
  await color(page, 'Gold').click()
  await expect.poll(() => profile(page)).toMatchObject({ color: 'gold' })
  await unplug(page)
  await forgetCopy(page)
  await page.reload()
  await shows(page, 'phthalo')
  await page.getByRole('switch', { name: 'Sounds' }).click()
  await plugIn(page)
  await shows(page, 'gold')
  await expect.poll(() => profile(page)).toMatchObject({ color: 'gold', sound: false })
  await expect(page.getByRole('switch', { name: 'Sounds' })).not.toBeChecked()
})

test('a change that the server refuses is taken back, with one simple sentence', { tag: '@safari' }, async ({ page }) => {
  await page.goto('/me')
  await expect.poll(() => profile(page)).toMatchObject({ color: 'phthalo' })
  await page.evaluate(() => {
    const twin = JSON.parse(localStorage.getItem('twin')!)
    localStorage.setItem('twin', JSON.stringify({ ...twin, rows: { ...twin.rows, profiles: [] } }))
  })
  await color(page, 'Gold').click()
  await expect(page.getByRole('status')).toContainText("couldn't be saved")
  await shows(page, 'phthalo')
  await expect.poll(() => mistakes(page)).toMatchObject([
    { message: 'Refused: profiles: this row is not there', stack: expect.stringContaining('"after":{"color":"gold"}'), place: '/me' },
  ])
})

// It throws errors on purpose, so it is not the `test` that fails then.
plain('mistakes of the page are written down, but never the same one twice', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    // Browsers report this one too, but it only says that something changed its size twice within one frame.
    const harmless = new Promise<void>((resolve) => {
      addEventListener('error', ({ message }) => message.startsWith('ResizeObserver loop') && resolve())
    })
    const box = document.body.appendChild(document.createElement('div'))
    new ResizeObserver(() => {
      if (box.offsetHeight < 50) box.style.height = `${box.offsetHeight + 10}px`
    }).observe(box)
    await harmless

    // oxlint-disable-next-line unicorn/consistent-function-scoping -- it runs in the page and can't come from outside
    const crash = () => {
      throw new Error('A made-up mistake')
    }
    for (let i = 0; i < 3; i += 1) setTimeout(crash)
    void Promise.reject(new TypeError('Another one'))
  })
  await expect.poll(async () => (await mistakes(page)).map(({ message }) => message).toSorted()).toEqual([
    'Error: A made-up mistake',
    'TypeError: Another one',
  ])
  const [mistake] = await mistakes(page)
  expect(mistake).toMatchObject({ place: '/', version: expect.stringMatching(/\w/) })
})
