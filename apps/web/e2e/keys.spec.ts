import { expect, type Page } from '@playwright/test'
import { openDay, sheet, words } from './day.ts'
import { still } from './still.ts'
import { test } from './test.ts'

/** The first one is the press, all others are the key that repeats. */
async function holdEnter(page: Page) {
  for (let i = 0; i < 6; i++) await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
}

test('pages open with the keyboard, and the new page gets the keys', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Today' })).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Today' })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/week')
  // The page is loaded first, and until then the old one stays.
  await expect(page.getByRole('heading', { name: 'My week' })).toBeVisible()
  await expect(page.getByRole('main')).toHaveCount(1)
  await expect(page.getByRole('main')).toBeFocused()
})

test('pills, colors and the dial move with the arrow keys', async ({ page }) => {
  await page.goto('/parts')

  await page.getByRole('radio', { name: 'Classic 25/5' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Deep 50/10' })).toBeFocused()
  await expect(page.getByRole('radio', { name: 'Deep 50/10' })).toBeChecked()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('radio', { name: 'Quick 10/2' })).toBeChecked()

  await page.getByRole('radio', { name: 'Phthalo green' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('html')).toHaveAttribute('data-color', 'midnight')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-color', 'midnight')

  const dial = page.getByRole('slider', { name: 'Sleep' })
  await dial.focus()
  await page.keyboard.press('ArrowRight')
  await expect(dial).toHaveAttribute('aria-valuetext', '7 h 45 min, good')
  await page.keyboard.press('PageDown')
  await expect(dial).toHaveAttribute('aria-valuetext', '6 h 45 min, fair')
  await page.keyboard.press('Home')
  await expect(dial).toHaveAttribute('aria-valuenow', '0')
})

test('a dialog keeps the keys inside, closes with Esc and gives them back', async ({ page }) => {
  await page.goto('/parts')
  const opener = page.getByRole('button', { name: 'Side sheet' })
  await opener.focus()
  await page.keyboard.press('Enter')
  const sheet = page.getByRole('dialog', { name: 'Gym' })
  await expect(sheet).toBeFocused()
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab')
    const outside = await page.evaluate(() => {
      const now = document.activeElement
      return now !== document.body && !document.querySelector('[role="dialog"]')?.contains(now)
    })
    expect(outside).toBe(false)
  }
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test.describe('on Today', () => {
  test.use({ timezoneId: 'UTC' })

  test('a sheet that opens again while the last one still fades gives the keys back to its own line', async ({ page }) => {
    await openDay(page)
    await still(page)
    const [first, second] = [words(page, 'Gym'), words(page, 'Call Mum')]
    await first.focus()
    await page.keyboard.press('Enter')
    await expect(sheet(page)).toBeVisible()
    await page.keyboard.press('Escape')
    await second.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'Call Mum' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(sheet(page)).toHaveCount(0)
    await expect(second).toBeFocused()
  })

  for (const [card, name] of [
    ['Habits', 'New habit'],
    ['People I love', 'Your own'],
  ] as const) {
    test(`a held Enter on "${name}" only opens the sheet`, async ({ page }) => {
      await openDay(page, { empty: true })
      const opener = page.getByRole('region', { name: card, exact: true }).getByRole('button', { name })
      await opener.focus()
      await holdEnter(page)
      await expect(sheet(page)).toBeVisible()
      await page.waitForTimeout(300)
      await expect(sheet(page)).toBeVisible()
      // The next press is meant for the sheet. Held as well, it closes it and doesn't open it again.
      await page.keyboard.type('Dance')
      await holdEnter(page)
      await expect(sheet(page)).toHaveCount(0)
      await expect(page.getByRole('region', { name: card, exact: true }).getByRole('checkbox', { name: 'Dance' })).toBeVisible()
    })
  }

  test('in a long field a held Enter makes new lines', async ({ page }) => {
    await openDay(page)
    await page.getByRole('region', { name: 'Quote' }).getByRole('button', { name: 'Your quotes' }).click()
    const list = sheet(page).getByRole('textbox')
    await list.fill('')
    await holdEnter(page)
    await expect(list).toHaveValue('\n'.repeat(6))
  })
})

test('a line ticks with the space key', async ({ page }) => {
  await page.goto('/parts')
  await page.getByRole('checkbox', { name: 'Gym' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Done (2)' })).toBeVisible()
  await page.getByRole('button', { name: 'Done (2)' }).click()
  await expect(page.getByRole('checkbox', { name: 'Gym' })).toBeChecked()
})
