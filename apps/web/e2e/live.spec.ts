import { expect, type Page } from '@playwright/test'
import { openDatabase, type TestDatabase } from '../../../supabase/tests/database.ts'
import { restOf } from '../../../supabase/tests/rest.ts'
import { LOGIN } from './port.ts'
import { test } from './test.ts'
import { forgetCopy } from './twin.ts'

// The copy of the site that has a login, with the real client. Behind it are the real tables and access rules.
// Only the login itself is made up, and the way in between: nothing here ever talks to Supabase.
test.use({ baseURL: LOGIN })

const OWNER = '00000000-0000-4000-8000-000000000001'
const KEY = 'made-up-for-the-owner'
const HOUR = 3600

/** Puts a login into the browser that still counts for this many seconds, like the library keeps it. */
const signIn = (page: Page, seconds: number) =>
  page.evaluate(
    ([user, key, ends]) => {
      const login = {
        access_token: key,
        refresh_token: 'made-up-too',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + ends,
        user: { id: user, aud: 'authenticated', email: 'owner@example.com', app_metadata: {}, user_metadata: {}, created_at: '' },
      }
      localStorage.setItem('login', JSON.stringify(login))
    },
    [OWNER, KEY, seconds] as const,
  )

/** The owner is signed in, and their tables are empty. */
async function openPlanner(page: Page): Promise<TestDatabase> {
  const db = await openDatabase()
  await db.admin('insert into auth.users (id, email) values ($1, $2)', [OWNER, 'owner@example.com'])
  const answers = { owner: restOf(db, { sub: OWNER }), stranger: restOf(db, 'logged out') }
  await page.route('**/pretend/auth/v1/logout**', (route) => route.fulfill({ status: 204 }))
  await page.route('**/pretend/rest/v1/**', async (route) => {
    const request = route.request()
    const headers = await request.allHeaders()
    const who = headers.authorization === `Bearer ${KEY}` ? 'owner' : 'stranger'
    const answer = await answers[who](request.url(), { method: request.method(), headers, body: request.postData() })
    await route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: await answer.text() })
  })
  // Any small file of the site: the browser only has to know the address before the login can be put there.
  await page.goto('/robots.txt')
  await signIn(page, HOUR)
  await page.goto('/me')
  return db
}

const color = (page: Page, name: string) => page.getByRole('radio', { name })
const shows = (page: Page, key: string) => expect(page.locator('html')).toHaveAttribute('data-color', key)
const saved = (db: TestDatabase, key: string) =>
  expect.poll(() => db.admin('select color from public.profiles')).toEqual([{ color: key }])
/** The first visit writes several tables, one after the other. The cards are the last ones. */
const begun = (db: TestDatabase) => expect.poll(() => db.admin('select key from public.cards')).not.toEqual([])
const pullThePlug = (page: Page) => page.route('**/pretend/**', (route) => route.abort())
const loginPage = (page: Page) => page.getByRole('heading', { name: 'Welcome back' })

test('the first visit fills the real tables, and another laptop finds everything there', async ({ page }) => {
  const db = await openPlanner(page)
  await begun(db)
  await saved(db, 'phthalo')
  expect(await db.admin('select count(*)::int as count from public.areas')).toEqual([{ count: 8 }])
  await color(page, 'Gold').click()
  await saved(db, 'gold')
  expect(await db.admin('select message from public.client_errors')).toEqual([])

  await forgetCopy(page)
  await page.reload()
  await shows(page, 'gold')
  expect(await db.admin('select count(*)::int as count from public.areas')).toEqual([{ count: 8 }])
})

test('without a connection the planner opens at once, even when the login is from yesterday', async ({ page }) => {
  const db = await openPlanner(page)
  await color(page, 'Gold').click()
  await saved(db, 'gold')
  await pullThePlug(page)
  await signIn(page, -20 * HOUR)
  await page.evaluate(() => localStorage.removeItem('look'))
  await page.goto('/')
  await expect(page.getByText('Nothing planned yet.')).toBeVisible()
  await shows(page, 'gold')
})

test('the link from the email signs in, and leaves a clean address', { tag: '@safari' }, async ({ page }) => {
  await openPlanner(page)
  await page.evaluate(() => localStorage.removeItem('login'))
  await page.route('**/pretend/auth/v1/user**', (route) => {
    const isOwner = route.request().headers().authorization === `Bearer ${KEY}`
    const user = { id: OWNER, aud: 'authenticated', email: 'owner@example.com', app_metadata: {}, user_metadata: {}, created_at: '' }
    return route.fulfill(isOwner ? { json: user } : { status: 401, json: { code: 401, msg: 'no' } })
  })
  await page.goto(`/#access_token=${KEY}&refresh_token=made-up-too&expires_in=${HOUR}&token_type=bearer&type=magiclink`)
  await expect(page.getByRole('region', { name: 'Rings' })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`^${LOGIN}/#?$`))
  // The next visit still knows who it is.
  await page.reload()
  await expect(page.getByRole('region', { name: 'Rings' })).toBeVisible()
})

test('signing out leaves nothing on the laptop', async ({ page }) => {
  const db = await openPlanner(page)
  await color(page, 'Gold').click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(loginPage(page)).toBeVisible()
  await saved(db, 'gold')
  const left = await page.evaluate(async (name) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const opening = indexedDB.open(name)
      opening.addEventListener('success', () => resolve(opening.result))
    })
    const names = [...db.objectStoreNames]
    const all = db.transaction(names)
    const kept = names.map(
      (store) =>
        new Promise((resolve) => {
          const reading = all.objectStore(store).getAllKeys()
          reading.addEventListener('success', () => resolve([store, reading.result]))
        }),
    )
    return { login: localStorage.getItem('login'), ...Object.fromEntries((await Promise.all(kept)) as [string, IDBValidKey[]][]) }
  }, `lifemaxxxing-${OWNER}`)
  // "shape" is the list of all columns, the same for everybody.
  expect(left).toEqual({ login: null, rows: [], queue: [], aside: [], facts: ['shape'] })
})

test('it asks before signing out loses something', async ({ page }) => {
  const db = await openPlanner(page)
  await begun(db)
  await page.clock.install()
  await pullThePlug(page)
  await color(page, 'Gold').click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.clock.runFor(3000)
  const question = page.getByRole('dialog', { name: 'Not everything is saved yet' })
  await expect(question).toContainText('One change is only on this laptop')
  await question.getByRole('button', { name: 'Stay signed in' }).click()
  await expect(question).toHaveCount(0)
  await shows(page, 'gold')

  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.clock.runFor(3000)
  await question.getByRole('button', { name: 'Sign out and lose it' }).click()
  await expect(loginPage(page)).toBeVisible()
  expect(await db.admin('select color from public.profiles')).toEqual([{ color: 'phthalo' }])
})
