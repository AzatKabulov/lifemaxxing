import { describe, expect, test } from 'vitest'
import { logMetric } from './actions.ts'
import { undo, type Change, type World } from './changes.ts'
import { setGoal, setMetric } from './goals.ts'
import { amountOn, targetOn } from './logged.ts'
import type { MetricKey } from './start.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'
const TOMORROW = '2027-03-11'

const goals = (world: World, key: MetricKey = 'water_ml') =>
  [YESTERDAY, TODAY, TOMORROW].map((day) => targetOn(world.rows, key, day)?.value)
const later = (world: World, minutes: number): World => ({ ...world, now: new Date(world.now.getTime() + minutes * 60_000) })
const step = (world: World, changes: Change[]) => {
  const next = after(world, changes)
  return { next, back: after(next, undo(next, changes)) }
}

describe('a new goal', () => {
  test('counts from today on and leaves the past alone', () => {
    const world = startedWorld()
    const { next, back } = step(world, setGoal(world, { metric: 'water_ml', value: 2000 }))
    expect(goals(next)).toEqual([1500, 2000, 2000])
    expect(goals(back)).toEqual([1500, 1500, 1500])
  })

  test('changed twice on one day is one row, and Undo goes back one step', () => {
    const world = startedWorld()
    const first = after(world, setGoal(world, { metric: 'water_ml', value: 2000 }))
    const { next, back } = step(first, setGoal(first, { metric: 'water_ml', value: 2500 }))
    expect(next.rows.metric_targets.size).toBe(first.rows.metric_targets.size)
    expect(goals(next)).toEqual([1500, 2500, 2500])
    expect(goals(back)).toEqual([1500, 2000, 2000])
  })

  test('for a day before does not reach over a newer one', () => {
    const world = startedWorld()
    const first = after(world, setGoal(world, { metric: 'water_ml', value: 2000 }))
    const next = after(first, setGoal(first, { metric: 'water_ml', value: 1000, day: YESTERDAY }))
    expect(goals(next)).toEqual([1000, 2000, 2000])
  })

  test('can be a range, and a range always runs upwards', () => {
    const world = startedWorld()
    const night = (value: number, value_to: number) =>
      targetOn(after(world, setGoal(world, { metric: 'sleep_min', value, value_to })).rows, 'sleep_min', TODAY)
    expect(night(450, 510)).toMatchObject({ value: 450, value_to: 510 })
    expect(night(510, 450)).toMatchObject({ value: 450, value_to: 510 })
    expect(night(420, 600)).toMatchObject({ value: 420, value_to: 600 })
  })

  test('is the first one for something that had none', () => {
    const world = startedWorld()
    expect(goals(after(world, setGoal(world, { metric: 'calm_min', value: 10 })), 'calm_min')).toEqual([undefined, 10, 10])
  })

  test('that was the first one is gone after Undo, and can come again', () => {
    const world = startedWorld()
    const { next, back } = step(world, setGoal(world, { metric: 'calm_min', value: 10 }))
    expect(goals(next, 'calm_min')).toEqual([undefined, 10, 10])
    expect(goals(back, 'calm_min')).toEqual([undefined, undefined, undefined])
    const again = step(back, setGoal(back, { metric: 'calm_min', value: 15 }))
    expect(goals(again.next, 'calm_min')).toEqual([undefined, 15, 15])
    expect(goals(again.back, 'calm_min')).toEqual([undefined, undefined, undefined])
    expect(again.next.rows.metric_targets.size).toBe(next.rows.metric_targets.size)
  })

  test('that says the same, or nothing sensible, changes nothing', () => {
    const world = startedWorld()
    for (const value of [1500, 0, -5, Number.NaN, 9_999_999]) expect(setGoal(world, { metric: 'water_ml', value })).toEqual([])
    for (const value_to of [0, Number.NaN]) expect(setGoal(world, { metric: 'sleep_min', value: 450, value_to })).toEqual([])
    expect(setGoal(world, { metric: 'sleep_min', value: 420, value_to: 540 })).toEqual([])
  })

  test('made on two laptops on the same day is one row', () => {
    const world = startedWorld()
    const ids = [world, later(world, 60)].map((one) => setGoal(one, { metric: 'steps', value: 9000 }).map((change) => (change.op === 'add' ? change.row.id : change.id)))
    expect(ids[0]).toEqual(ids[1])
  })
})

describe('one number for a day', () => {
  test('is added the first time and changed after that', () => {
    const world = startedWorld()
    const first = after(world, setMetric(world, { metric: 'steps', value: 4000 }))
    const next = after(first, setMetric(later(first, 10), { metric: 'steps', value: 6000 }))
    expect(next.rows.logs.size).toBe(1)
    expect(amountOn(next.rows, 'steps', TODAY)).toBe(6000)
  })

  test('changes the one that counts, when there are several', () => {
    const world = startedWorld()
    const first = after(world, logMetric(world, { metric: 'steps', value: 4000 }))
    const second = after(first, logMetric(later(first, 10), { metric: 'steps', value: 5000 }))
    const { next, back } = step(later(second, 20), setMetric(later(second, 20), { metric: 'steps', value: 6000 }))
    expect([...next.rows.logs.values()].map(({ value }) => value)).toEqual([4000, 6000])
    expect(amountOn(back.rows, 'steps', TODAY)).toBe(5000)
  })

  test('keeps the times of a night until new ones are given', () => {
    const world = startedWorld()
    const times = { from: 1410, to: 420 }
    const night = after(world, setMetric(world, { metric: 'sleep_min', value: 450, meta: times }))
    const longer = after(night, setMetric(night, { metric: 'sleep_min', value: 480 }))
    const [log] = longer.rows.logs.values()
    expect(log).toMatchObject({ value: 480, meta: times })
    const moved = after(longer, setMetric(longer, { metric: 'sleep_min', value: 480, meta: { from: 1380, to: 420 } }))
    expect([...moved.rows.logs.values()][0]).toMatchObject({ value: 480, meta: { from: 1380, to: 420 } })
  })

  test('that is the same as before, or no number, changes nothing', () => {
    const world = startedWorld()
    const first = after(world, setMetric(world, { metric: 'steps', value: 4000 }))
    for (const value of [4000, Number.NaN, 9_999_999]) expect(setMetric(first, { metric: 'steps', value })).toEqual([])
  })

  test('belongs to the day it was given for', () => {
    const world = startedWorld()
    const next = after(world, setMetric(world, { metric: 'steps', value: 4000, day: YESTERDAY }))
    expect([amountOn(next.rows, 'steps', YESTERDAY), amountOn(next.rows, 'steps', TODAY)]).toEqual([4000, null])
  })
})
