import { expect, type Page } from '@playwright/test'
import { LOGIN } from './port.ts'
import { test } from './test.ts'

// The site is built with the address of a login service that does not exist. The answers are made up here.
test.use({ baseURL: LOGIN })

const answer = (page: Page, status: number, body: object) =>
  page.route('**/auth/v1/otp**', (route) => route.fulfill({ status, json: body }))

const askForLink = async (page: Page) => {
  await page.goto('/')
  await page.getByLabel('Your email').fill('owner@example.com')
  await page.getByRole('button', { name: 'Send me the link' }).click()
}

test('the owner asks for a link and is told to look at their email', { tag: '@safari' }, async ({ page }) => {
  let asked: Record<string, unknown> = {}
  await page.route('**/auth/v1/otp**', (route) => {
    asked = route.request().postDataJSON()
    return route.fulfill({ status: 200, json: {} })
  })
  await askForLink(page)
  await expect(page.getByRole('status')).toContainText('Sent to owner@example.com')
  await expect(page.getByRole('button', { name: /Send again in \d+ s/ })).toBeDisabled()
  expect(asked.email).toBe('owner@example.com')
})

test('a stranger reads that the planner is private', async ({ page }) => {
  await answer(page, 400, { code: 400, error_code: 'email_address_not_authorized', msg: 'Email address not authorized' })
  await askForLink(page)
  await expect(page.getByRole('status')).toContainText('This planner is private')
})

test('a second account is refused with the same words', async ({ page }) => {
  await answer(page, 500, { code: 500, error_code: 'unexpected_failure', msg: 'Database error saving new user' })
  await askForLink(page)
  await expect(page.getByRole('status')).toContainText('This planner is private')
})

test('an old link explains itself and leaves a clean address', async ({ page }) => {
  await page.goto('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')
  await expect(page.getByRole('status')).toContainText('already used or is too old')
  await expect(page).toHaveURL(`${LOGIN}/`)
})

test('nothing of the planner shows before signing in', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Day list' })).toHaveCount(0)
})
