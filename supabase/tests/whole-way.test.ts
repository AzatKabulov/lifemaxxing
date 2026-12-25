import 'fake-indexeddb/auto'
import {
  addDays,
  addTask,
  changeItem,
  changeProfile,
  finishItem,
  GROUPS,
  logMetric,
  METRICS,
  moveItem,
  noteError,
  profileOf,
  removeItem,
  removeLog,
  reopenItem,
  ringsOf,
  snoozeItem,
  TABLES,
  understand,
  type Change,
  type MetricKey,
  type World,
} from '@lifemaxxing/core'
import { supabaseServer, type Server } from '@lifemaxxing/data'
import { DAY, dice, find, itemsOf, makeLaptop, plain, settled, type Laptop } from '@lifemaxxing/data/testing'
import { createClient } from '@supabase/supabase-js'
import { afterEach, beforeAll, expect, test } from 'vitest'
import { openDatabase } from './database.ts'
import { restOf } from './rest.ts'

// The whole way at once: typed lines and clicks, the store, the real client, the real tables and access rules.
// In the end, a new laptop has to load exactly what the screen has shown, and the database never said no.

let laptop: Laptop
let server: Server
let refused: string[] = []

// All tests belong to the same planner, because a database has only one.
beforeAll(async () => {
  laptop = makeLaptop()
  const db = await openDatabase()
  await db.admin('insert into auth.users (id, email) values ($1, $2)', [laptop.userId, 'owner@example.com'])
  server = supabaseServer(
    createClient('http://made-up.test', 'a-made-up-public-value', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: restOf(db, { sub: laptop.userId }) },
    }),
  )
}, 30_000)

afterEach(() => {
  laptop.closeAll()
  refused = []
})

const visit = () =>
  settled(laptop.open({ server, onRefused: ({ changes }, { message }) => refused.push(`${message} ${JSON.stringify(changes)}`) }))

/** What a new laptop would load. */
async function loadedAnew() {
  const rows: Record<string, Record<string, object>> = Object.fromEntries(TABLES.map((table) => [table, {}]))
  for (const { table, row } of await server.load({})) rows[table]![row.id] = { ...row, updated_at: '' }
  return rows
}

test('a made-up day', async () => {
  const store = await visit()
  const type = (text: string) => store.act((world) => understand(world, { text, day: DAY }).changes, text)
  type('gym 18:00 1h, read 20 min, call the bank 11:30')
  type('drank 2 glasses')
  type('gym done')
  type('move read to 9 pm')
  store.act((world) => addTask(world, { title: 'Buy new socks' }))
  store.act((world) => moveItem(world, { id: find(store, 'Call the bank').id, to: { day: '2027-03-11' } }))
  store.act((world) => changeProfile(world, { color: 'gold' }))
  store.act((world) => removeItem(world, { id: find(store, 'Read').id }), 'Read removed')
  expect(store.undo()).toBe('Read removed')
  await settled(store)
  expect(refused).toEqual([])
  expect(await loadedAnew()).toEqual(plain(store.read().rows))

  laptop.closeAll()
  const rows = (await visit()).read().rows!
  const said = itemsOf(rows).map(({ title, status, day, start_min }) => [title, status, day, start_min].join(', '))
  expect(said.toSorted()).toEqual([
    'Buy new socks, open, , ',
    `Call the bank, open, 2027-03-11, ${11 * 60 + 30}`,
    `Gym, done, ${DAY}, ${18 * 60}`,
    `Read, open, ${DAY}, ${21 * 60}`,
  ])
  expect(ringsOf(rows, DAY)).toMatchObject([
    { key: 'plan', have: 1, of: 2 },
    { key: 'water', have: 2 },
  ])
  expect(profileOf(rows)?.color).toBe('gold')
})

const TITLES = ['Gym', 'read 20 min', 'x'.repeat(500), '  a \n b\t ', '👩‍🚀'.repeat(90), '\uD83D', "Robert'); drop --", '0', '\u0000 zero']
const COLORS = ['violet', 'gold', 'red'] as const
const NUMBERS = [0, -5, 0.1 + 0.2, 7.25, 1_000_000, 123_456.789_012, 250]

/** One of these, picked by chance, with more or less sensible values. */
function something(world: World, roll: (sides: number) => number): Change[] {
  const pick = <Kind>(from: readonly Kind[]): Kind => from[roll(from.length)]!
  const id = pick([...world.rows.items.keys(), 'gone'])
  const day = addDays(DAY, roll(500) - 100)
  const numbers = () => pick([null, roll(1600) - 100, roll(1440) + 0.5])
  const actions: (() => Change[])[] = [
    () => understand(world, { text: `${pick(TITLES)} ${roll(24)}:${10 + roll(50)}, ${pick(TITLES)}`, day: pick([DAY, day]) }).changes,
    () => understand(world, { text: pick(['gym done', 'drank 3 glasses', 'slept 7.5h', 'move gym to 6 pm', 'read every day']), day: DAY }).changes,
    () => addTask(world, { title: pick(TITLES) }),
    () => finishItem(world, { id }),
    () => reopenItem(world, { id }),
    () => removeItem(world, { id }),
    () => snoozeItem(world, { id }),
    () =>
      changeItem(world, {
        id,
        title: pick(TITLES),
        day: pick([DAY, null, day]),
        length_min: numbers(),
        start_min: numbers(),
        timing: pick(['fixed', 'flexible', 'anytime']),
        window_from: numbers(),
        window_to: numbers(),
        metric_id: pick([null, ...world.rows.metrics.keys()]),
        area_id: pick([null, ...world.rows.areas.keys()]),
        amount: pick([null, ...NUMBERS]),
      }),
    () => moveItem(world, { id, to: pick([{ day }, { group: pick(GROUPS), before: null }]) }),
    () => logMetric(world, { metric: pick(Object.keys(METRICS) as MetricKey[]), value: pick(NUMBERS), day }),
    () => removeLog(world, { id: pick([...world.rows.logs.keys(), 'gone']) }),
    () => changeProfile(world, { color: pick(COLORS), sound: roll(2) === 0, less_motion: roll(2) === 0 }),
    () => noteError(world, { message: pick(TITLES), stack: pick(TITLES), place: '/', version: 'x'.repeat(99) }),
  ]
  return pick(actions)()
}

test.each([1, 2, 3, 4])('whatever is done, all of it arrives (%i)', async (start) => {
  const roll = dice(start)
  const store = await visit()
  for (let i = 0; i < 60; i++) {
    if (roll(12) === 0) store.undo()
    else store.act((world) => something(world, roll))
  }
  await settled(store)
  expect(refused).toEqual([])
  expect(await loadedAnew()).toEqual(plain(store.read().rows))
})
