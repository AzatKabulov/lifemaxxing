import { expect, test } from 'vitest'
import { addItem, finishItem, logMetric, noteError, removeItem, type ItemFields } from './actions.ts'
import { set, undo, type Change, type World } from './changes.ts'
import { finishCheckIn, placeLeftovers, saveGoodThing, setBigThings } from './checkins.ts'
import { exportName, exportOf, type ExportedTable } from './exporting.ts'
import { saveFeeling } from './feelings.ts'
import { countRounds, startFocus } from './focus.ts'
import { setGoal } from './goals.ts'
import { addHabit, removeHabit, tickHabit } from './habit-actions.ts'
import { addProject, addStep, removeProject } from './projects.ts'
import { BLANK } from './rows.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'

const plan = (world: World, title: string, fields: ItemFields = {}) => after(world, addItem(world, { title, day: TODAY, ...fields }))
const find = (world: World, title: string) => [...world.rows.items.values()].find((item) => item.title === title)!
const doing = (world: World, ...acts: ((now: World) => Change[])[]) => {
  let now = world
  for (const act of acts) now = after(now, act(now))
  return now
}
const titles = (world: World) => exportOf(world).tables.items.map(({ title }) => title)

/** A day with a bit of everything in it. */
const fullDay = () => {
  const world = plan(plan(startedWorld(), 'Read', { day: YESTERDAY, start_min: 600 }), 'Gym', { start_min: 0, length_min: 60 })
  return doing(
    world,
    (now) => finishItem(now, { id: find(now, 'Gym').id }),
    (now) => placeLeftovers(now, [{ id: find(now, 'Read').id, day: YESTERDAY, to: { day: TODAY } }]),
    (now) => setBigThings(now, { day: TODAY, ids: [find(now, 'Gym').id] }),
    (now) => logMetric(now, { metric: 'sleep_min', value: 450, meta: { from: 1410, to: 420 } }),
    (now) => saveFeeling(now, { metric: 'mood', which: 'morning', day: TODAY, value: 4 }),
    (now) => saveGoodThing(now, { day: TODAY, text: 'Sun' }),
    (now) => finishCheckIn(now, { which: 'evening', day: TODAY }),
  )
}

test('has everything that is there, and nothing is lost on the way', () => {
  const world = fullDay()
  const { tables } = exportOf(world)
  for (const [name, rows] of Object.entries(tables)) {
    const table = name as ExportedTable
    const filled = rows.map((row) => Object.assign({}, BLANK[table], { user_id: world.userId }, row))
    const there = [...world.rows[table].values()]
    expect(filled).toHaveLength(there.length)
    expect(filled).toEqual(expect.arrayContaining(there))
  }
  expect(tables.items).toHaveLength(2)
  expect(tables.days).toMatchObject([{ day: TODAY, good_thing: 'Sun', score: expect.any(Number) }])
  expect(tables.item_days).toMatchObject([{ day: YESTERDAY, status: 'skipped', moved_to: TODAY }])
})

test('says what it is, and can be read as it is', () => {
  const file = exportOf(fullDay())
  expect(file).toMatchObject({ app: 'Lifemaxxing', version: 1, made_at: '2027-03-10T09:00:00.000Z', help: expect.stringContaining('midnight') })
  expect(JSON.parse(JSON.stringify(file))).toEqual(file)
})

test('leaves out what says nothing: the owner, the server, error notes and everything empty', () => {
  const world = doing(fullDay(), (now) => noteError(now, { message: 'Oh no', stack: '', place: '/', version: '1' }))
  const text = JSON.stringify(Object.values(exportOf(world).tables).flat())
  expect(exportOf(world).tables).not.toHaveProperty('client_errors')
  for (const word of [world.userId, 'user_id', 'updated_at', 'deleted_at', 'Oh no', 'null', '""', '[]', '{}']) {
    expect(text).not.toContain(word)
  }
})

test('but midnight, zero and "no" say something', () => {
  const { tables } = exportOf(doing(fullDay(), (now) => logMetric(now, { metric: 'steps', value: 0 })))
  expect(tables.items.find(({ title }) => title === 'Gym')).toMatchObject({ start_min: 0 })
  expect(tables.logs.map(({ value }) => value)).toContain(0)
  expect(tables.profiles).toMatchObject([{ less_motion: false }])
})

test('has nothing in it that was removed, and no link to it', () => {
  const world = plan(plan(fullDay(), 'Secret'), 'Step', { parent_id: 'x' })
  const nested = plan(world, 'Small step', { parent_id: find(world, 'Secret').id })
  const removed = doing(
    nested,
    (now) => setBigThings(now, { day: TODAY, ids: [find(now, 'Gym').id, find(now, 'Secret').id] }),
    (now) => removeItem(now, { id: find(now, 'Secret').id }),
    (now) => removeItem(now, { id: find(now, 'Read').id }),
  )
  expect(titles(removed)).toEqual(['Gym'])
  const { tables } = exportOf(removed)
  expect(tables.days[0]?.top3).toEqual([find(removed, 'Gym').id])
  expect(tables.item_days).toEqual([])
})

test('what was logged stays when the line around it is removed, and the help says so', () => {
  const world = plan(startedWorld(), 'Big wash')
  const minutes = [...world.rows.metrics.values()].find(({ key }) => key === 'calm_min')!.id
  const removed = doing(
    plan(world, 'Read on', { parent_id: find(world, 'Big wash').id, metric_id: minutes, length_min: 20 }),
    (now) => finishItem(now, { id: find(now, 'Read on').id }),
    (now) => removeItem(now, { id: find(now, 'Big wash').id }),
  )
  const { help, tables } = exportOf(removed)
  expect(tables.items).toEqual([])
  expect(tables.logs).toMatchObject([{ value: 20, source_id: find(removed, 'Read on').id }])
  expect(help).toContain('source_id of a log can point to a line that was removed')
})

test('a finished step of a removed project stays, without its project', () => {
  let world = doing(startedWorld(), (now) => addProject(now, { name: 'House' }))
  const project_id = [...world.rows.projects.keys()][0]!
  world = doing(
    world,
    (now) => addStep(now, { project_id, title: 'Paint' }),
    (now) => finishItem(now, { id: find(now, 'Paint').id }),
    (now) => removeProject(now, { id: project_id }),
  )
  const { tables } = exportOf(world)
  expect(tables.projects).toEqual([])
  expect(tables.items).toHaveLength(1)
  expect(tables.items[0]).not.toHaveProperty('project_id')
})

const habitOf = (world: World) => [...world.rows.habits.values()].find(({ name }) => name === 'Gym')!.id

test('a line whose habit was removed stays, without its habit', () => {
  const world = doing(startedWorld(), (now) => addHabit(now, { name: 'Gym' }), (now) => addItem(now, { title: 'Gym', day: TODAY, habit_id: habitOf(now) }))
  expect(exportOf(world).tables.items).toMatchObject([{ title: 'Gym', habit_id: habitOf(world) }])
  const { tables } = exportOf(doing(world, (now) => removeHabit(now, { id: habitOf(now) })))
  expect(tables.habits).toEqual([])
  expect(tables.items).toHaveLength(1)
  expect(tables.items[0]).not.toHaveProperty('habit_id')
})

test('a habit that was removed takes its tick with it, and one that has ended keeps everything', () => {
  const gym = doing(startedWorld(), (now) => addHabit(now, { name: 'Gym' }), (now) => tickHabit(now, { id: habitOf(now), done: true }))
  expect(exportOf(gym).tables.logs).toHaveLength(1)
  // It began today, so it is gone as if it had never been there.
  const removed = doing(gym, (now) => removeHabit(now, { id: habitOf(now) }))
  expect(JSON.stringify(exportOf(removed).tables)).not.toContain(habitOf(gym))
  expect(JSON.stringify(exportOf(removed).tables)).not.toContain('Gym')
  expect(exportOf(removed).tables.logs).toEqual([])

  const old = doing(startedWorld(), (now) => addHabit(now, { name: 'Gym', day: YESTERDAY }), (now) => tickHabit(now, { id: habitOf(now), day: YESTERDAY, done: true }))
  const { tables } = exportOf(doing(old, (now) => removeHabit(now, { id: habitOf(now) })))
  expect(tables.habits).toMatchObject([{ name: 'Gym', end_day: TODAY }])
  const metric = tables.metrics.find(({ name }) => name === 'Gym')
  expect(metric).toBeDefined()
  expect(tables.logs).toMatchObject([{ day: YESTERDAY, value: 1, metric_id: metric!.id }])
})

test('rows that Undo has emptied say nothing either', () => {
  const world = plan(startedWorld(), 'Read', { day: YESTERDAY })
  const place = placeLeftovers(world, [{ id: find(world, 'Read').id, day: YESTERDAY, to: { day: TODAY } }])
  const good = saveGoodThing(world, { day: TODAY, text: 'Sun' })
  const goal = setGoal(world, { metric: 'focus_min', value: 20 })
  const all = after(world, [...place, ...good, ...goal])
  const goals = exportOf(world).tables.metric_targets
  expect(exportOf(all).tables.metric_targets).toHaveLength(goals.length + 1)
  const { tables } = exportOf(after(all, undo(all, [...place, ...good, ...goal])))
  expect(tables.metric_targets).toEqual(goals)
  expect(tables.days).toEqual([])
  expect(tables.item_days).toEqual([])
})

const glass = (now: World, hour: string, value: number) => logMetric({ ...now, now: new Date(`2027-03-10T${hour}:00.000Z`) }, { metric: 'water_ml', value })

test('is in the order of the days, and every device writes the same file', () => {
  const world = plan(plan(plan(startedWorld(), 'Late', { start_min: 1200 }), 'Early', { start_min: 480 }), 'Before', { day: YESTERDAY })
  expect(titles(world)).toEqual(['Before', 'Late', 'Early'])
  // What was logged stands in the order in which it happened, also when it was written down later.
  const night = doing(
    startedWorld(),
    (now) => glass(now, '06:00', 1),
    (now) => glass(now, '07:00', 3),
    (now) => glass(now, '08:00', 2),
    (now) => set('logs', [...now.rows.logs.values()].at(-1)!, { at: '2027-03-10T06:30:00.000Z' }),
  )
  expect(exportOf(night).tables.logs.map(({ value }) => value)).toEqual([1, 2, 3])
  const turned = {
    ...world,
    rows: {
      ...world.rows,
      items: new Map([...world.rows.items].toReversed().map(([id, row]) => [id, Object.fromEntries(Object.entries(row).toReversed()) as typeof row])),
    },
  }
  expect(JSON.stringify(exportOf(turned))).toBe(JSON.stringify(exportOf(world)))
})

test('the file is named after the day it was made on', () => {
  expect(exportName(startedWorld())).toBe('lifemaxxing-2027-03-10.json')
  expect(exportName(startedWorld({ now: '2027-03-10T02:00:00.000Z' }))).toBe('lifemaxxing-2027-03-09.json')
})

const round = (now: World, item_id: string | null) => startFocus(now, { work_min: 25, break_min: 5, item_id })
const anHourLater = (now: World) => ({ ...now, now: new Date(now.now.getTime() + 3_600_000) })

test('a round of focus is there, also without a line or when its line was removed', () => {
  let world = doing(startedWorld(), (now) => round(now, null))
  world = plan(anHourLater(world), 'Write')
  world = anHourLater(doing(world, (now) => round(now, find(now, 'Write').id)))
  world = doing(world, (now) => countRounds(now))
  const { tables } = exportOf(world)
  expect(tables.focus_presets).toHaveLength(4)
  expect(tables.focus_sessions).toHaveLength(2)
  expect(tables.focus_sessions[1]).toMatchObject({ item_id: find(world, 'Write').id, work_min: 25, ends_at: '2027-03-10T10:25:00.000Z' })
  expect(tables.logs.map(({ source_id }) => source_id)).toEqual(tables.focus_sessions.map(({ id }) => id))
  const without = exportOf(doing(world, (now) => removeItem(now, { id: find(now, 'Write').id }))).tables
  expect(without.focus_sessions).toHaveLength(2)
  expect(without.focus_sessions[1]).not.toHaveProperty('item_id')
})
