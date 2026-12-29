import 'fake-indexeddb/auto'
import {
  addBigThing,
  addDays,
  addItem,
  beginCheckIn,
  bigThingsOf,
  dayRowOf,
  dayScoreOf,
  daysToSeal,
  exportOf,
  feelingOf,
  finishCheckIn,
  finishItem,
  leftoversOf,
  linesOf,
  logMetric,
  placeLeftovers,
  removeItem,
  saveFeeling,
  saveGoodThing,
  sealDays,
  setBigThings,
  standOf,
  TABLES,
  type Change,
  type LeftoverPlace,
  type World,
} from '@lifemaxxxing/core'
import { supabaseServer, type Server } from '@lifemaxxxing/data'
import { DAY, dice, find, makeLaptop, plain, settled, type Laptop } from '@lifemaxxxing/data/testing'
import { createClient } from '@supabase/supabase-js'
import { afterEach, beforeAll, expect, test } from 'vitest'
import { openDatabase } from './database.ts'
import { restOf } from './rest.ts'

// Both check-ins through the store, the real client, the real tables and access rules, like whole-way.test.ts.

const BEFORE = addDays(DAY, -1)

let laptop: Laptop
let server: Server
let refused: string[] = []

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

test('a day from the morning to the evening, with Undo in between', async () => {
  const store = await visit()
  const world = (): World => ({ rows: store.read().rows!, now: new Date(laptop.time), timezone: 'UTC', userId: laptop.userId, newId: () => 'none' })
  const at = (clock: string) => (laptop.time = Date.parse(`${DAY}T${clock}:00Z`))
  const morning = { which: 'morning', day: DAY } as const
  const evening = { which: 'evening', day: DAY } as const

  for (const title of ['Read', 'Gym', 'Done']) store.act((now) => addItem(now, { title, day: BEFORE, start_min: title === 'Gym' ? 840 : null }))
  store.act((now) => finishItem(now, { id: find(store, 'Done').id }))
  store.act(sealDays)
  const score = dayScoreOf(world(), BEFORE)
  // One of three lines, and no water.
  expect(score).toBe(17)

  store.act((now) => beginCheckIn(now, morning))
  store.act((now) => saveFeeling(now, { ...morning, metric: 'mood', value: 2 }))
  const answers = leftoversOf(world(), morning).map(({ id, title }) => ({ id, day: BEFORE, to: title === 'Gym' ? { day: DAY } : ('later' as const) }))
  expect(answers).toHaveLength(2)
  store.act((now) => placeLeftovers(now, answers), 'Leftovers')
  expect(store.undo()).toBe('Leftovers')
  expect(leftoversOf(world(), morning)).toHaveLength(2)
  store.act((now) => placeLeftovers(now, answers))
  store.act((now) => setBigThings(now, { day: DAY, ids: [find(store, 'Gym').id] }))
  store.act((now) => addBigThing(now, { day: DAY, text: 'report 10:00' }))
  store.act((now) => finishCheckIn(now, morning))
  expect(standOf(world(), 'morning')).toBe('done')

  at('21:30')
  store.act((now) => finishItem(now, { id: find(store, 'Gym').id }))
  store.act((now) => saveFeeling(now, { ...evening, metric: 'mood', value: 5 }))
  store.act((now) => saveGoodThing(now, { day: DAY, text: 'Sun 👩‍🚀' }))
  store.act((now) => finishCheckIn(now, evening), 'Evening')
  store.undo()
  expect(standOf(world(), 'evening')).toBe('opens')
  store.act((now) => finishCheckIn(now, evening))
  await settled(store)
  expect(refused).toEqual([])
  expect(await loadedAnew()).toEqual(plain(store.read().rows))

  // Somebody else's laptop, or this one after everything on it was deleted, says the same.
  laptop.closeAll()
  const { rows } = (await visit()).read()
  expect(['morning', 'evening'].map((which) => feelingOf(rows!, { which: which as 'morning', day: DAY, metric: 'mood' }))).toEqual([2, 5])
  expect(bigThingsOf(rows!, DAY).map(({ title }) => title)).toEqual(['Gym', 'Report'])
  expect(dayRowOf(rows!, DAY)).toMatchObject({ good_thing: 'Sun 👩‍🚀', score: 25, facts: { v: 1, felt: { morning_mood: 2, evening_mood: 5 } } })
  expect(dayScoreOf({ ...world(), rows: rows! }, BEFORE)).toBe(score)
  // What the database gives back is still what was sealed. Otherwise the days would be sealed again at every visit.
  expect(daysToSeal({ ...world(), rows: rows! })).toEqual([])
  expect(exportOf({ ...world(), rows: rows! }).tables.days).toHaveLength(2)
})

test('two laptops that begin the same day lose nothing', async () => {
  const store = await visit()
  const day = addDays(DAY, 20)
  laptop.time = Date.parse(`${day}T09:00:00Z`)
  const before: World = { rows: store.read().rows!, now: new Date(laptop.time), timezone: 'UTC', userId: laptop.userId, newId: () => crypto.randomUUID() }
  store.act((now) => saveGoodThing(now, { day, text: 'Sun' }))
  await settled(store)
  // The other one has not heard of that yet.
  await server.save([...beginCheckIn(before, { which: 'morning', day }), ...saveFeeling(before, { which: 'morning', day, metric: 'energy', value: 3 })])
  const rows = Object.values((await loadedAnew()).days!) as { day: string }[]
  expect(rows.filter((row) => row.day === day)).toMatchObject([{ good_thing: 'Sun', morning_skipped: true }])
})

/** One of these, picked by chance. */
function something(world: World, roll: (sides: number) => number): Change[] {
  const pick = <Kind>(from: readonly Kind[]): Kind => from[roll(from.length)]!
  const day = addDays(DAY, 20 - roll(4))
  const which = pick(['morning', 'evening'] as const)
  const lines = [...linesOf(world.rows, day).map(({ id }) => id), 'gone']
  const text = pick(['Sun', '', '\u0000 zero', '\uD83D', 'x'.repeat(3000), "Robert'); drop --"])
  const actions: (() => Change[])[] = [
    () => addItem(world, { title: `Line ${roll(100)}`, day, start_min: pick([null, roll(1440)]) }),
    () => finishItem(world, { id: pick(lines) }),
    () => removeItem(world, { id: pick(lines) }),
    () => logMetric(world, { metric: 'water_ml', value: 250, day }),
    () => beginCheckIn(world, { which, day }),
    () => finishCheckIn(world, { which, day }),
    () => saveFeeling(world, { which, day, metric: pick(['mood', 'energy']), value: pick([null, 1, 2, 3, 4, 5, 9]) }),
    () => saveGoodThing(world, { day, text }),
    () => placeLeftovers(world, lines.map((id) => ({ id, day, to: pick<LeftoverPlace>([{ day: addDays(day, 1) }, 'later', 'drop']) }))),
    () => setBigThings(world, { day, ids: [pick(lines), pick([...world.rows.items.keys(), 'gone'])] }),
    () => addBigThing(world, { day, text }),
    () => sealDays(world),
  ]
  return pick(actions)()
}

test.each([1, 2, 3, 4])('whatever is done in the check-ins, all of it arrives (%i)', async (start) => {
  const roll = dice(start)
  laptop.time = Date.parse(`${addDays(DAY, 20)}T21:30:00Z`)
  const store = await visit()
  for (let i = 0; i < 80; i++) {
    if (roll(8) === 0) store.undo()
    else store.act((world) => something(world, roll))
  }
  await settled(store)
  expect(refused).toEqual([])
  expect(await loadedAnew()).toEqual(plain(store.read().rows))
})
