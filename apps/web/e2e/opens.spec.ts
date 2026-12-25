import { expect } from '@playwright/test'
import { test } from './test.ts'

test('the site opens without a single error', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Anytime' })).toBeVisible()
  expect(errors).toEqual([])
})
