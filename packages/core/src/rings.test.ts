import { describe, expect, test } from 'vitest'
import { addItem, finishItem, logMetric, type NewLog } from './actions.ts'
import type { World } from './changes.ts'
import { ringsOf, scoreOf } from './rings.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'

const count = (world: World, ...logs: NewLog[]) => logs.reduce((now, log) => after(now, logMetric(now, log)), world)
const water = (glasses: number): NewLog => ({ metric: 'water_ml', value: glasses * 250 })

/** A day with this many lines, of which the first ones are done. */
const planned = (lines: number, done: number): World => {
  let world = startedWorld()
  for (let i = 0; i < lines; i++) world = after(world, addItem(world, { title: `Line ${i}`, day: TODAY }))
  for (const id of [...world.rows.items.keys()].slice(0, done)) world = after(world, finishItem(world, { id }))
  return world
}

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
