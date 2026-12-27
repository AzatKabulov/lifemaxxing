import { expect } from '@playwright/test'
import { check, openDay } from './day.ts'
import { LOGIN } from './port.ts'
import { test } from './test.ts'

test.use({ timezoneId: 'UTC' })

test('the site opens without a single error', { tag: '@safari' }, async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Anytime' })).toBeVisible()
  expect(errors).toEqual([])
})

// A translator puts every text into an element of its own. React then changes the old ones, which nobody sees any more, or
// it fails. Everything on the page would also be sent to a translation service, and the planner is private.
test('a browser that translates pages leaves this one alone', async ({ page }) => {
  await openDay(page)
  await page.evaluate(() => {
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const all: Text[] = []
    while (texts.nextNode()) all.push(texts.currentNode as Text)
    for (const text of all) {
      if (!text.parentElement!.translate) continue
      const translated = document.createElement('font')
      translated.textContent = text.data
      text.replaceWith(translated)
    }
  })
  await check(page, 'Gym').click()
  await expect(page.getByRole('region', { name: 'Rings' })).toContainText('4 of 7 done')

  await page.goto(LOGIN)
  await expect(page.locator('html')).toHaveJSProperty('translate', false)
})
