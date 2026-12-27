import { expect, test } from 'vitest'
import { logMetric } from './actions.ts'
import { add, type Change, type World } from './changes.ts'
import { addHabit } from './habit-actions.ts'
import { daysToSeal, sealDays } from './sealing.ts'
import { findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'
import { addDays } from './time.ts'

const TODAY = '2027-03-10'
const DAYS = 730

/** Two years with 18 habits, 6 glasses and 10 lines on every day. */
function twoYears(): World {
  let world = startedWorld()
  for (let i = 0; i < 18; i++) world = after(world, addHabit(world, { name: `Habit ${i}`, start_day: addDays(TODAY, -DAYS) }))
  const water = findMetric(world.rows, 'water_ml')!.id
  const changes: Change[] = []
  for (let back = 1; back <= DAYS; back++) {
    const day = addDays(TODAY, -back)
    for (let i = 0; i < 6; i++) changes.push(add(world, 'logs', { metric_id: water, day, value: 250 }))
    for (const { metric_id } of world.rows.habits.values()) changes.push(add(world, 'logs', { metric_id, day, value: 1 }))
    for (let i = 0; i < 10; i++) changes.push(add(world, 'items', { title: `Line ${i}`, day, status: 'done' }))
  }
  return after(world, changes)
}

test('two years of days are sealed in small steps, and after a click it takes under 100 ms to see that nothing is left', () => {
  let world = twoYears()
  let steps = 0
  for (let changes = sealDays(world); changes.length > 0; changes = sealDays(world)) {
    world = after(world, changes)
    steps++
  }
  expect(world.rows.days.size).toBe(DAYS)
  expect(steps).toBeGreaterThan(20)
  // The best of a few, because a busy laptop is slow at times.
  const looks = Array.from({ length: 5 }, () => {
    world = after(world, logMetric(world, { metric: 'water_ml', value: 250 }))
    const start = Date.now()
    expect(daysToSeal(world)).toEqual([])
    return Date.now() - start
  })
  expect(Math.min(...looks)).toBeLessThan(100)
}, 20_000)
