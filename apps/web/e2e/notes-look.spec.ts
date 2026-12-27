import { COLORS } from '@lifemaxxing/core'
import { expect } from '@playwright/test'
import { weakText } from './contrast.ts'
import { openDay } from './day.ts'
import { button, openNotes, row, search, text, title } from './notes.ts'
import { still } from './still.ts'
import { test } from './test.ts'

test.use({ timezoneId: 'UTC' })

test.describe('contrast', () => {
  test.describe.configure({ timeout: 40_000 })
  for (const { key: color, name } of COLORS) {
    test(`all words of the notes can be read in ${name}`, async ({ page }) => {
      await openNotes(page, { color })
      await expect(page.locator('html')).toHaveAttribute('data-color', color)
      await row(page, 'Weekend').click()
      await search(page).fill('the')
      await expect(page.locator('.note-row mark').first()).toBeVisible()
      await still(page)
      expect(await weakText(page)).toEqual([])
      await button(page, 'New note').click()
      await expect(title(page)).toHaveValue('')
      await still(page)
      expect(await weakText(page)).toEqual([])
    })
  }
})

test('the page is as high as the window, and only the text scrolls', async ({ page }) => {
  await openNotes(page)
  await row(page, 'Weekend').click()
  await text(page).locator('p').last().click()
  for (let i = 0; i < 40; i++) await page.keyboard.press('Enter')
  await page.keyboard.type('The end')
  const sizes = await page.evaluate(() => {
    const main = document.querySelector('main')!
    const rest = document.querySelector('.note-scroll')!
    return { page: main.scrollHeight - main.clientHeight, text: rest.scrollHeight > rest.clientHeight }
  })
  expect(sizes).toEqual({ page: 0, text: true })
  await expect(text(page).getByText('The end')).toBeInViewport()
  await expect(title(page)).toBeInViewport()
})

for (const width of [390, 940]) {
  test(`in a window of ${width} px there is either the list or the note`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await openNotes(page)
    await expect(text(page)).toHaveCount(0)
    await row(page, 'Weekend').click()
    await expect(text(page)).toBeVisible()
    await expect(search(page)).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.getByRole('link', { name: 'All notes' }).click()
    await expect(row(page, 'Weekend')).toBeVisible()
    await expect(text(page)).toHaveCount(0)
  })
}

test('a day without notes shows nothing about them', async ({ page }) => {
  await openDay(page)
  await expect(page.getByRole('list', { name: 'Notes of this day' })).toHaveCount(0)
})
