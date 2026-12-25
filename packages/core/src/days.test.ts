import { describe, expect, test } from 'vitest'
import { addItem, logMetric, removeLog } from './actions.ts'
import { undo } from './changes.ts'
import { byDay, changeDay, dayRowOf } from './days.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'

describe('the row of a day', () => {
  test('is made when something of the day is written down for the first time', () => {
    const world = startedWorld()
    expect(dayRowOf(world.rows, TODAY)).toBeUndefined()
    const { rows } = after(world, changeDay(world, TODAY, { good_thing: 'Sun' }))
    expect(dayRowOf(rows, TODAY)).toMatchObject({ day: TODAY, good_thing: 'Sun', top3: [], score: null })
    expect(dayRowOf(rows, YESTERDAY)).toBeUndefined()
  })

  test('is the same one on every device, and what the other one wrote stays', () => {
    const world = startedWorld()
    const one = changeDay(world, TODAY, { good_thing: 'Sun' })
    const other = changeDay(world, TODAY, { morning_skipped: true })
    const { rows } = after(after(world, one), other)
    expect(rows.days.size).toBe(1)
    expect(dayRowOf(rows, TODAY)).toMatchObject({ good_thing: 'Sun', morning_skipped: true })
  })

  test('is not made for nothing', () => {
    const world = startedWorld()
    expect(changeDay(world, TODAY, { good_thing: '' })).toEqual([])
    const there = after(world, changeDay(world, TODAY, { good_thing: 'Sun' }))
    expect(changeDay(there, TODAY, { good_thing: 'Sun' })).toEqual([])
  })

  test('goes back with Undo, also when it was new', () => {
    const world = startedWorld()
    const step = changeDay(world, TODAY, { good_thing: 'Sun' })
    const there = after(world, step)
    expect(dayRowOf(after(there, undo(there, step)).rows, TODAY)?.good_thing).toBe('')
  })
})

describe('rows by their day', () => {
  test('are only the ones that are still there, and that have a day', () => {
    let world = startedWorld()
    world = after(world, addItem(world, { title: 'Gym', day: TODAY }))
    world = after(world, addItem(world, { title: 'Quick' }))
    for (const day of [TODAY, TODAY, YESTERDAY]) world = after(world, logMetric(world, { metric: 'water_ml', value: 250, day }))
    const [first] = world.rows.logs.keys()
    world = after(world, removeLog(world, { id: first! }))
    expect([...byDay(world.rows.items)].map(([day, items]) => [day, items.length])).toEqual([[TODAY, 1]])
    expect([...byDay(world.rows.logs)].map(([day, logs]) => [day, logs.length])).toEqual([
      [TODAY, 1],
      [YESTERDAY, 1],
    ])
  })

  test('are worked out once for each state of a table', () => {
    const world = startedWorld()
    expect(byDay(world.rows.logs)).toBe(byDay(world.rows.logs))
    const next = after(world, logMetric(world, { metric: 'water_ml', value: 250 }))
    expect(byDay(next.rows.logs).get(TODAY)).toHaveLength(1)
  })
})
