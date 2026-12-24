import { expect, test } from '@playwright/test'

test('the site opens without a single error', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Lifemaxxing' })).toBeVisible()
  expect(errors).toEqual([])
})
