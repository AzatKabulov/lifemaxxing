import { add, addDays, addHabit, apply, findMetric, METRICS, NO_ROWS, type Change, type Row, type Table, type World } from '@lifemaxxxing/core'
import { expect, type Page } from '@playwright/test'
import { openDay } from './day.ts'
import { test } from './test.ts'
import { onTwin, unplug } from './twin.ts'

// Two years from now the planner is full. A tick has to show just as fast as on the first day.
test.use({ timezoneId: 'UTC' })

const TODAY = '2027-09-10'
const DAYS = 730
const START = addDays(TODAY, -DAYS)
/** The computers of GitHub are much slower than the laptop. */
const LIMIT = process.env.CI ? 250 : 100

const HABITS: Parameters<typeof addHabit>[1][] = [
  ...['Make the bed', 'Stretch', 'Tidy up', 'Walk', 'Journal', 'Floss'].map((name) => ({ name })),
  ...['Vitamin D', 'Omega-3', 'Magnesium', 'Zinc', 'Iron'].map((name) => ({ name, card: 'supplements' as const, at_min: 7 * 60 + 30 })),
  { name: 'Vegetables', card: 'food' },
  { name: 'Read', counts: 'pages' },
  { name: 'Drink enough water', counts: 'water_ml' },
  { name: 'Sleep enough', counts: 'sleep_min' },
  { name: 'Meditate', counts: 'calm_min' },
  { name: 'Sugar-free', kind: 'quit' },
  { name: 'Smoke-free', kind: 'quit' },
]
const AMOUNTS = { water_ml: [500, 500, 500], pages: [12, 8], sleep_min: [450], workout_min: [40], calm_min: [10], steps: [9000] } as const

/** What was logged on every day of two years, on top of what the made-up server has. */
function twoYears(rows: { table: Table; row: Row }[]): Change[] {
  let next = 0
  const started = rows.map(({ table, row }) => ({ op: 'add', table, row }) as Change)
  const world: World = {
    rows: apply(NO_ROWS, started),
    now: new Date(`${TODAY}T13:00:00Z`),
    timezone: 'UTC',
    userId: '00000000-0000-4000-8000-000000000001',
    newId: () => `00000000-0000-4000-9000-${String((next += 1)).padStart(12, '0')}`,
  }
  const all: Change[] = []
  for (const habit of HABITS) {
    const changes = addHabit(world, { ...habit, start_day: START })
    all.push(...changes)
    world.rows = apply(world.rows, changes)
  }
  for (let i = 0; i <= DAYS; i++) {
    const day = addDays(START, i)
    for (const [key, values] of Object.entries(AMOUNTS)) {
      const metric_id = findMetric(world.rows, key as keyof typeof AMOUNTS)!.id
      for (const value of i < DAYS ? values : []) all.push(add(world, 'logs', { metric_id, day, value }))
    }
    for (const title of ['Gym', 'Deep work', 'Call Mum']) all.push(add(world, 'items', { title, day, status: i < DAYS ? 'done' : 'open' }))
    for (const { metric_id, kind } of world.rows.habits.values()) {
      const isOwn = world.rows.metrics.get(metric_id)?.adds === 'check'
      if (isOwn && i < DAYS && (kind === 'build' || i % 50 === 0)) all.push(add(world, 'logs', { metric_id, day, value: 1 }))
    }
  }
  return all
}

/** Puts rows into the copy of this browser. The made-up server could not keep so many. */
const putIntoCopy = (page: Page, rows: { table: Table; row: Row }[]) =>
  page.evaluate(async (found) => {
    const { name } = (await indexedDB.databases())[0]!
    const db = await new Promise<IDBDatabase>((resolve) => {
      const opening = indexedDB.open(name!)
      opening.addEventListener('success', () => resolve(opening.result))
    })
    const all = db.transaction('rows', 'readwrite')
    for (const one of found) all.objectStore('rows').put(one, [one.table, one.row.id])
    await new Promise((resolve) => all.addEventListener('complete', resolve))
    db.close()
  }, rows)

/** Clicks, and says how long it took until the picture with the change was drawn. */
const timeOf = (page: Page, card: string, name: string) =>
  page
    .getByRole('region', { name: card, exact: true })
    .getByRole('checkbox', { name })
    .first()
    .evaluate(async (circle: HTMLElement) => {
      const before = circle.getAttribute('aria-checked')
      const start = performance.now()
      circle.click()
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)))
      return circle.getAttribute('aria-checked') === before ? Number.POSITIVE_INFINITY : Math.round(performance.now() - start)
    })

test('with two years of days and 18 habits, a tick shows within 100 ms', async ({ page }) => {
  test.setTimeout(60_000)
  await openDay(page, { empty: true })
  // The first rows go to the made-up server one after the other, and a slow computer needs a moment for them.
  await expect.poll(async () => (await onTwin(page, 'metrics')).length).toBe(Object.keys(METRICS).length)
  const started = await page.evaluate(() => {
    const { rows } = JSON.parse(localStorage.getItem('twin')!) as { rows: Record<string, unknown[]> }
    return Object.entries(rows).flatMap(([table, all]) => all.map((row) => ({ table, row })))
  })
  const changes = twoYears(started as { table: Table; row: Row }[])
  await unplug(page)
  await putIntoCopy(page, changes.flatMap((change) => (change.op === 'add' ? [{ table: change.table, row: change.row }] : [])))
  await page.reload()
  const habits = page.getByRole('region', { name: 'Habits', exact: true })
  await expect(habits.getByRole('checkbox', { name: 'Make the bed' })).toBeVisible()

  const times: number[] = []
  for (const [card, name] of [
    ['Habits', 'Make the bed'],
    ['Supplements', 'Zinc'],
    ['Food and water', 'Vegetables'],
    ['Habits', 'Walk'],
    ['Supplements', 'Iron'],
    ['Habits', 'Journal'],
    ['Habits', 'Floss'],
  ] as const) {
    times.push(await timeOf(page, card, name))
    // What comes after the tick is not part of it.
    await page.waitForTimeout(400)
  }
  test.info().annotations.push({ type: 'ticks', description: `${changes.length} rows, ${times.join(' ')} ms` })
  // The one in the middle: the very first tick after opening takes a little longer.
  expect(times.toSorted((a, b) => a - b)[3]).toBeLessThan(LIMIT)
})
