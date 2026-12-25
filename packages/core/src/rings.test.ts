import { describe, expect, test } from 'vitest'
import { addItem, finishItem, logMetric, removeLog, type NewLog } from './actions.ts'
import { add, type World } from './changes.ts'
import { amountOn, ringsOf, scoreOf, targetOn } from './rings.ts'
import { findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'

const at = (world: World, clock: string): World => ({ ...world, now: new Date(`2027-03-10T${clock}:00.000Z`) })
const count = (world: World, ...logs: NewLog[]) => logs.reduce((now, log) => after(now, logMetric(now, log)), world)
const water = (glasses: number): NewLog => ({ metric: 'water_ml', value: glasses * 250 })

/** A day with this many lines, of which the first ones are done. */
const planned = (lines: number, done: number): World => {
  let world = startedWorld()
  for (let i = 0; i < lines; i++) world = after(world, addItem(world, { title: `Line ${i}`, day: TODAY }))
  for (const id of [...world.rows.items.keys()].slice(0, done)) world = after(world, finishItem(world, { id }))
  return world
}

describe('how much there was on a day', () => {
  test('is added up for water', () => {
    expect(amountOn(count(startedWorld(), water(1), water(2)).rows, 'water_ml', TODAY)).toBe(750)
  })

  test('is the last one that was entered for steps, whatever time it was for', () => {
    const early = count(at(startedWorld(), '10:00'), { metric: 'steps', value: 4000, day: YESTERDAY })
    const late = count(at(early, '20:00'), { metric: 'steps', value: 3500, day: YESTERDAY })
    expect(amountOn(late.rows, 'steps', YESTERDAY)).toBe(3500)
  })

  test('leaves out other days and what was taken away', () => {
    const world = count(startedWorld(), water(1), { ...water(4), day: YESTERDAY })
    const [first] = world.rows.logs.keys()
    expect(amountOn(world.rows, 'water_ml', TODAY)).toBe(250)
    expect(amountOn(after(world, removeLog(world, { id: first! })).rows, 'water_ml', TODAY)).toBeNull()
  })

  test('is unknown without any log, which is not the same as zero', () => {
    expect(amountOn(startedWorld().rows, 'steps', TODAY)).toBeNull()
  })
})

test('a goal counts from its day on, so a new one never changes the past', () => {
  const world = startedWorld()
  const metric_id = findMetric(world.rows, 'water_ml')!.id
  const { rows } = after(world, [
    add(world, 'metric_targets', { metric_id, from_day: '2027-03-12', value: 3000 }),
    add(world, 'metric_targets', { metric_id, from_day: TODAY, value: 2000 }),
  ])
  expect([YESTERDAY, TODAY, '2027-03-11', '2027-03-12'].map((day) => targetOn(rows, 'water_ml', day)?.value)).toEqual([1500, 2000, 2000, 3000])
  expect(targetOn(rows, 'sleep_min', TODAY)).toMatchObject({ value: 420, value_to: 540 })
  expect(targetOn(rows, 'mood', TODAY)).toBeUndefined()
})

describe('the rings', () => {
  test('show how much of the plan and of the water is done', () => {
    expect(ringsOf(count(planned(4, 1), water(3)).rows, TODAY)).toEqual([
      { key: 'plan', have: 1, of: 4, part: 0.25 },
      { key: 'water', have: 3, of: 6, part: 0.5 },
    ])
  })

  test('leave out the plan as long as nothing is planned', () => {
    expect(ringsOf(startedWorld().rows, TODAY)).toEqual([{ key: 'water', have: 0, of: 6, part: 0 }])
  })

  test('are full at most, but the words tell the truth', () => {
    expect(ringsOf(count(startedWorld(), water(9)).rows, TODAY)).toEqual([{ key: 'water', have: 9, of: 6, part: 1 }])
  })

  test('count parts of a glass too', () => {
    const { rows } = count(startedWorld(), { metric: 'water_ml', value: 330 })
    expect(ringsOf(rows, TODAY)).toEqual([{ key: 'water', have: 1.3, of: 6, part: 0.22 }])
  })
})

describe('the score of a day', () => {
  test('is the average of the rings that show', () => {
    expect(scoreOf(count(planned(2, 1), water(2)).rows, TODAY)).toBe(42)
    expect(scoreOf(count(planned(2, 2), water(6)).rows, TODAY)).toBe(100)
    expect(scoreOf(count(startedWorld(), water(3)).rows, TODAY)).toBe(50)
  })

  test('is unknown until something was logged or done', () => {
    expect(scoreOf(startedWorld().rows, TODAY)).toBeNull()
    expect(scoreOf(planned(3, 0).rows, TODAY)).toBeNull()
    expect(scoreOf(planned(3, 1).rows, TODAY)).toBe(17)
    expect(scoreOf(count(planned(3, 0), { metric: 'mood', value: 4 }).rows, TODAY)).toBe(0)
  })

  test('has nothing to do with other days', () => {
    expect(scoreOf(count(startedWorld(), { ...water(6), day: YESTERDAY }).rows, TODAY)).toBeNull()
  })
})
