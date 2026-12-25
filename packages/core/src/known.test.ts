import { describe, expect, test } from 'vitest'
import { addItem, changeItem, finishItem, removeItem, type ItemFields } from './actions.ts'
import type { World } from './changes.ts'
import { addTask, suggestionsOf, usualOf } from './known.ts'
import { findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'
import { addDays } from './time.ts'

const TODAY = '2027-03-10'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

/** The same world a little later. */
const later = (world: World, ms: number): World => ({ ...world, now: new Date(world.now.getTime() + ms) })

/** Wednesday, 09:00, and these things were done this many days ago. */
const didBefore = (...things: [daysAgo: number, title: string, start_min?: number][]) => {
  let world = startedWorld()
  for (const [daysAgo, title, start_min] of things) {
    world = later(world, 1)
    world = after(world, addItem(world, { title, day: addDays(TODAY, -daysAgo), ...(start_min !== undefined && { start_min }) }))
    world = after(world, finishItem(world, { id: [...world.rows.items.keys()].at(-1)! }))
  }
  return world
}
const plan = (world: World, fields: ItemFields & { title: string }) => after(world, addItem(world, { day: TODAY, ...fields }))
const suggested = (world: World, day = TODAY) =>
  suggestionsOf(world, day).map(({ title, start_min }) => (typeof start_min === 'number' ? [title, start_min] : title))

describe('suggestions', () => {
  test('are four usual things as long as nothing is known', () => {
    expect(suggested(startedWorld())).toEqual(['Gym', 'Deep work', 'Read 20 pages', 'Walk'])
    const { metrics } = startedWorld().rows
    expect(suggestionsOf(startedWorld(), TODAY).map((one) => [one.length_min, metrics.get(one.metric_id!)?.key, one.amount])).toEqual([
      [60, 'workout_min', null],
      [90, 'focus_min', null],
      [null, 'pages', 20],
      [30, 'workout_min', null],
    ])
  })

  test('are what was done most often in the last four weeks, with its usual time', () => {
    const world = didBefore([9, 'Yoga', h(18)], [8, 'Piano'], [7, 'Yoga', h(18)], [6, 'Yoga', h(17)], [5, 'Piano'], [4, 'Call the bank'])
    expect(suggested(world)).toEqual([['Yoga', h(18)], 'Piano', 'Gym', 'Deep work'])
  })

  test('take the later one when two times are even, and the title as it was written last', () => {
    expect(suggested(didBefore([2, 'yoga', h(18)], [1, 'Yoga', h(17)]))[0]).toEqual(['Yoga', h(17)])
  })

  test('are never there twice', () => {
    expect(suggested(didBefore([2, 'Gym', h(18)], [1, 'Gym', h(18)]))).toEqual([['Gym', h(18)], 'Deep work', 'Read 20 pages', 'Walk'])
  })

  test('forget what is older, removed, or planned but not done', () => {
    let world = didBefore([28, 'Yoga'], [28, 'Yoga'], [29, 'Yoga'], [2, 'Tennis'], [1, 'Tennis'])
    for (const { id, title } of world.rows.items.values()) if (title === 'Tennis') world = after(world, removeItem(world, { id }))
    world = plan(plan(world, { title: 'Piano', day: '2027-03-08' }), { title: 'Piano', day: '2027-03-09' })
    expect(suggested(world)).toEqual(['Gym', 'Deep work', 'Read 20 pages', 'Walk'])
  })

  test('leave out what is on the list of that day already', () => {
    const world = plan(plan(startedWorld(), { title: 'gym' }), { title: 'Walk', day: '2027-03-11' })
    expect(suggested(world)).toEqual(['Deep work', 'Read 20 pages', 'Walk'])
    expect(suggested(world, '2027-03-11')).toEqual(['Gym', 'Deep work', 'Read 20 pages'])
  })

  test('have no time when it is over for today', () => {
    const world = didBefore([2, 'Yoga', h(7)], [1, 'Yoga', h(7)])
    expect(suggested(world)[0]).toBe('Yoga')
    expect(suggested(world, '2027-03-11')[0]).toEqual(['Yoga', h(7)])
  })
})

describe('what is usual', () => {
  test('is like the last time, whatever was changed by hand', () => {
    const world = didBefore([2, 'Piano'], [1, 'Piano'])
    const last = [...world.rows.items.keys()].at(-1)!
    const metric_id = findMetric(world.rows, 'focus_min')!.id
    const changed = after(world, changeItem(world, { id: last, length_min: 40, metric_id }))
    expect(usualOf(changed.rows, 'PIANO')).toMatchObject({ length_min: 40, metric_id })
    // Rows can come from the server in any order.
    const items = new Map([...changed.rows.items].toReversed())
    expect(usualOf({ ...changed.rows, items }, 'Piano')).toMatchObject({ length_min: 40, metric_id })
  })

  test('comes from its words when the last time says nothing', () => {
    const world = plan(startedWorld(), { title: 'Gym' })
    expect(usualOf(world.rows, 'Gym').length_min).toBe(60)
  })
})

test('a quick task has only words, but it counts like any other line', () => {
  const world = startedWorld()
  const [task] = after(world, addTask(world, { title: 'Meditate' })).rows.items.values()
  expect(task).toMatchObject({ day: null, start_min: null, length_min: 10, metric_id: findMetric(world.rows, 'calm_min')!.id })
})
