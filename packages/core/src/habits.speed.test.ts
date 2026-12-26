import { expect, test } from 'vitest'
import { logMetric } from './actions.ts'
import { add, type Change, type World } from './changes.ts'
import { addHabit, type HabitFields } from './habit-actions.ts'
import { habitOn, habitsOf, quitOn } from './habits.ts'
import { linesOf } from './lines.ts'
import { ringsOf, scoreOf } from './rings.ts'
import { findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'
import { addDays } from './time.ts'

const TODAY = '2027-03-10'
const DAYS = 730
const START = addDays(TODAY, -DAYS)

/** 20 habits that were kept every day for two years. That is the most there is to look at. */
function twoYears(): World {
  const HABITS: HabitFields[] = [
    ...Array.from({ length: 6 }, () => ({})),
    ...Array.from({ length: 5 }, () => ({ card: 'supplements' as const, at_min: 7 * 60 + 30 })),
    { weekdays: [1, 2, 3, 4, 5] },
    { times_per_week: 3 },
    { times_per_week: 5, counts: 'workout_min' },
    { counts: 'pages' },
    { counts: 'water_ml' },
    { counts: 'sleep_min' },
    { counts: 'calm_min' },
  ]
  let world = startedWorld()
  for (const [i, fields] of HABITS.entries()) world = after(world, addHabit(world, { ...fields, name: `Habit ${i}`, start_day: START }))
  for (const name of ['Sugar-free', 'Smoke-free']) world = after(world, addHabit(world, { name, kind: 'quit', start_day: START }))

  const amounts = { water_ml: [500, 500, 500, 250], pages: [12, 8], sleep_min: [450], workout_min: [40], calm_min: [10], steps: [9000] } as const
  const changes: Change[] = []
  for (let i = 0; i <= DAYS; i++) {
    const day = addDays(START, i)
    for (const [key, values] of Object.entries(amounts)) {
      const metric_id = findMetric(world.rows, key as keyof typeof amounts)!.id
      for (const value of values) changes.push(add(world, 'logs', { metric_id, day, value }))
    }
    for (const title of ['Gym', 'Deep work', 'Call mum']) changes.push(add(world, 'items', { title, day, status: i < DAYS ? 'done' : 'open' }))
    for (const { metric_id, kind } of world.rows.habits.values()) {
      const isOwn = world.rows.metrics.get(metric_id)?.adds === 'check'
      if (isOwn && (kind === 'build' || i % 50 === 0)) changes.push(add(world, 'logs', { metric_id, day, value: 1 }))
    }
    if (i % 30 === 0) changes.push(add(world, 'metric_targets', { metric_id: findMetric(world.rows, 'pages')!.id, from_day: day, value: 20 }))
  }
  return after(world, changes)
}

test('two years and 20 habits: everything one page needs is there within 100 ms after a new log', () => {
  let world = twoYears()
  const page = () => {
    world = after(world, logMetric(world, { metric: 'water_ml', value: 250 }))
    const { rows } = world
    const start = Date.now()
    const habits = habitsOf(rows, TODAY)
    const lines = habits.filter(({ kind }) => kind === 'build').map((habit) => habitOn(rows, habit, TODAY, TODAY))
    const quits = habits.filter(({ kind }) => kind === 'quit').map((habit) => quitOn(rows, habit, TODAY))
    const [rings, score] = [ringsOf(rows, TODAY), scoreOf(rows, TODAY)]
    const list = linesOf(rows, TODAY)
    return { ms: Date.now() - start, lines, quits, rings, score, list }
  }
  const first = page()
  const every = DAYS + 1
  const [workdays, threeTimes, fiveTimes] = [523, 105, 104]
  expect(first.lines.map(({ streak }) => streak)).toEqual([
    ...Array.from({ length: 11 }, () => every),
    workdays,
    threeTimes,
    fiveTimes,
    ...Array.from({ length: 4 }, () => every),
  ])
  expect(first.quits.map(({ days, best }) => [days, best])).toEqual([
    [30, 49],
    [30, 49],
  ])
  expect(first.rings.at(-1)).toMatchObject({ key: 'habits', have: 18, of: 18 })
  expect(first.list.map(({ title, status }) => [title, status])).toEqual([
    [Array.from({ length: 5 }, (_, i) => `Habit ${i + 6}`).join(', '), 'done'],
    ...['Gym', 'Deep work', 'Call mum'].map((title) => [title, 'open']),
  ])
  expect(first.score).toBe(75)
  // The best of a few, because a busy laptop is slow at times. A page with a slow way takes far longer every time.
  expect(Math.min(...Array.from({ length: 5 }, () => page().ms))).toBeLessThan(100)
})
