import 'fake-indexeddb/auto'
import {
  addDays,
  addHabit,
  addProject,
  addStep,
  addTask,
  changeHabit,
  changeItem,
  changeProfile,
  changeProject,
  finishItem,
  finishStep,
  GROUPS,
  habitOn,
  linesOf,
  logMetric,
  METRICS,
  moveItem,
  noteError,
  profileOf,
  projectsOf,
  quitOn,
  removeHabit,
  removeItem,
  removeLog,
  removeProject,
  reopenItem,
  restingProjectsOf,
  ringsOf,
  rowId,
  setGoal,
  slip,
  snoozeItem,
  TABLES,
  tickHabit,
  tickLine,
  understand,
  type Change,
  type HabitFields,
  type MetricKey,
  type Tables,
  type World,
} from '@lifemaxxxing/core'
import { supabaseServer, type Server } from '@lifemaxxxing/data'
import { DAY, dice, find, itemsOf, makeLaptop, plain, settled, type Laptop } from '@lifemaxxxing/data/testing'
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

test('habits, ticks and a slip', async () => {
  const store = await visit()
  const add = (habit: Parameters<typeof addHabit>[1]) => {
    const step = store.act((world) => addHabit(world, habit), habit.name)
    return step!.changes.map((change) => (change.op === 'add' && change.table === 'habits' ? change.row.id : '')).join('')
  }
  const before = addDays(DAY, -34)
  const pill = add({ name: 'Vitamin D', card: 'supplements', dose: '1000 IU', at_min: 450, look: { shape: 'softgel', color: 'yellow' }, start_day: before })
  const calm = add({ name: 'Meditate', counts: 'calm_min', times_per_week: 3 })
  const read = add({ name: 'Read', weekdays: [1, 3, 5], start_day: before })
  const sugar = add({ name: 'Sugar-free', kind: 'quit', start_day: before })
  store.act((world) => tickHabit(world, { id: pill, done: true }))
  store.act((world) => tickHabit(world, { id: calm, done: true }))
  store.act((world) => tickHabit(world, { id: read, day: addDays(DAY, -2), done: true }))
  store.act((world) => changeHabit(world, { id: read, counts: 'pages', weekdays: null }))
  store.act((world) => setGoal(world, { metric: 'calm_min', value: 5 }))
  store.undo()
  store.act((world) => slip(world, { id: sugar, day: addDays(DAY, -12), slipped: true }))
  store.act((world) => slip(world, { id: sugar, slipped: true }), 'Slipped')
  expect(store.undo()).toBe('Slipped')
  store.act((world) => removeHabit(world, { id: calm }), 'Meditate removed')
  expect(store.undo()).toBe('Meditate removed')
  await settled(store)
  expect(refused).toEqual([])
  expect(await loadedAnew()).toEqual(plain(store.read().rows))

  laptop.closeAll()
  const rows = (await visit()).read().rows!
  const on = (id: string) => habitOn(rows, rows.habits.get(id)!, DAY, DAY)
  expect(on(pill)).toMatchObject({ done: true, streak: 1 })
  expect(on(calm)).toMatchObject({ done: true, have: 10, of: 10, week: { have: 1, of: 3 } })
  expect(on(read)).toMatchObject({ done: false, of: 20, own: false, streak: 1 })
  expect(quitOn(rows, rows.habits.get(sugar)!, DAY)).toMatchObject({ days: 12, best: 21, slipped: false })
  expect(ringsOf(rows, DAY).at(-1)).toMatchObject({ key: 'habits', have: 2, of: 3 })
})

test('projects and their steps', async () => {
  const store = await visit()
  const start = (name: string, ...steps: string[]) => {
    const step = store.act((world) => addProject(world, { name, icon: 'hammer' }), name)
    const id = step!.changes.map((change) => (change.op === 'add' ? rowId(change) : '')).join('')
    for (const title of steps) store.act((world) => addStep(world, { project_id: id, title }))
    return id
  }
  const shed = start('Build a shed', 'Draw it', 'Buy the wood', 'Paint it')
  const boat = start('Sell the boat', 'Take pictures')
  const attic = start('Clear the attic', 'Carry the boxes down')
  store.act((world) => finishStep(world, { id: find(store, 'Draw it').id, day: DAY }))
  store.act((world) => changeItem(world, { id: find(store, 'Buy the wood').id, day: addDays(DAY, 1) }))
  store.act((world) => changeProject(world, { id: boat, status: 'paused' }))
  store.act((world) => removeProject(world, { id: shed }), 'Shed removed')
  expect(store.undo()).toBe('Shed removed')
  store.act((world) => removeProject(world, { id: attic }), 'Attic removed')
  await settled(store)
  expect(refused).toEqual([])
  expect(await loadedAnew()).toEqual(plain(store.read().rows))

  laptop.closeAll()
  const rows = (await visit()).read().rows!
  const said = projectsOf(rows).map(({ project, done, next }) => [project.name, done, next.map(({ title, day }) => `${title} ${day}`)])
  expect(said).toEqual([['Build a shed', 1, [`Buy the wood ${addDays(DAY, 1)}`, 'Paint it null']]])
  expect(restingProjectsOf(rows).map(({ project }) => project.name)).toEqual(['Sell the boat'])
})

const yoga = (rows: Tables | null) => [...rows!.habits.values()].find(({ name }) => name === 'Yoga')!

test('a habit and the line with its name', async () => {
  const store = await visit()
  store.act((world) => understand(world, { text: 'yoga 2pm, yoga', day: DAY }).changes)
  store.act((world) => finishItem(world, { id: find(store, 'Yoga').id }))
  store.act((world) => addHabit(world, { name: 'Yoga', times_per_week: 3 }))
  store.act((world) => tickHabit(world, { id: yoga(world.rows).id, done: false }), 'Yoga not done')
  expect(store.undo()).toBe('Yoga not done')
  await settled(store)
  expect(refused).toEqual([])
  expect(await loadedAnew()).toEqual(plain(store.read().rows))

  laptop.closeAll()
  const { rows } = (await visit()).read()
  const habit = yoga(rows)
  expect(habitOn(rows!, habit, DAY, DAY)).toMatchObject({ done: true, week: { have: 1, of: 3 } })
  expect(itemsOf(rows).filter(({ title }) => title === 'Yoga').map(({ habit_id }) => habit_id)).toEqual([habit.id, habit.id])
})

const TITLES = ['Gym', 'read 20 min', 'x'.repeat(500), '  a \n b\t ', '👩‍🚀'.repeat(90), '\uD83D', "Robert'); drop --", '0', '\u0000 zero']
const COLORS = ['violet', 'gold', 'red'] as const
const NUMBERS = [0, -5, 0.1 + 0.2, 7.25, 1_000_000, 123_456.789_012, 250]

const DAYS_OF_A_WEEK = [null, [], [1, 3, 5], [7, 7, 9, 0.5], [1, 2, 3, 4, 5, 6, 7]] as HabitFields['weekdays'][]

/** One of these, picked by chance, with more or less sensible values. */
function something(world: World, roll: (sides: number) => number): Change[] {
  const pick = <Kind>(from: readonly Kind[]): Kind => from[roll(from.length)]!
  const id = pick([...world.rows.items.keys(), 'gone'])
  const project = pick([...world.rows.projects.keys(), 'gone'])
  const day = addDays(DAY, roll(500) - 100)
  const numbers = () => pick([null, roll(1600) - 100, roll(1440) + 0.5])
  const habit = pick([...world.rows.habits.keys(), 'gone'])
  const lately = addDays(DAY, 1 - roll(9))
  const said = (): HabitFields => ({
    name: pick(TITLES),
    icon: pick(TITLES),
    dose: pick([null, ...TITLES]),
    card: pick([null, 'food', 'supplements', 'people', 'calm']),
    area_id: pick([null, 'gone', ...world.rows.areas.keys()]),
    counts: pick([null, ...(Object.keys(METRICS) as MetricKey[])]),
    weekdays: pick(DAYS_OF_A_WEEK),
    times_per_week: pick([null, null, 3, 0.4, 99, Number.NaN]),
    at_min: numbers(),
    look: { shape: 'softgel', color: 'pink' },
    start_day: pick([lately, day, 'soon']),
  })
  const actions: (() => Change[])[] = [
    () => addHabit(world, { ...said(), name: pick(TITLES), kind: pick(['build', 'build', 'quit']), day: lately }),
    () => changeHabit(world, { id: habit, ...said(), day: lately }),
    () => removeHabit(world, { id: habit, day: lately }),
    () => tickHabit(world, { id: habit, day: lately, done: roll(3) > 0 }),
    () => {
      const lines = linesOf(world.rows, lately)
      return lines.length > 0 ? tickLine(world, { line: pick(lines), day: lately, done: roll(3) > 0 }) : []
    },
    () => slip(world, { id: habit, day: lately, slipped: roll(3) > 0 }),
    () => setGoal(world, { metric: pick(Object.keys(METRICS) as MetricKey[]), value: pick(NUMBERS), day: lately }),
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
        habit_id: pick([null, ...world.rows.habits.keys()]),
        amount: pick([null, ...NUMBERS]),
      }),
    () => moveItem(world, { id, to: pick([{ day }, { group: pick(GROUPS), before: null }]) }),
    () => addProject(world, { name: pick(TITLES), icon: pick(TITLES), area_id: pick([null, ...world.rows.areas.keys()]) }),
    () => changeProject(world, { id: project, name: pick(TITLES), status: pick(['active', 'paused', 'done']) }),
    () => addStep(world, { project_id: project, title: pick(TITLES) }),
    () => finishStep(world, { id, day }),
    () => removeProject(world, { id: project }),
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
