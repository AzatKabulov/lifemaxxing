import { describe, expect, test } from 'vitest'
import { addItem, changeItem, finishItem, snoozeItem, type ItemFields } from './actions.ts'
import { add, undo, type World } from './changes.ts'
import { quickTasksOf } from './day.ts'
import { linesOf } from './lines.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'

/** A world on Wednesday, 10 March 2027 with these lines on that day, at the time given as "14:20". */
const planned = (clock: string, ...lines: (ItemFields & { title: string })[]): World => {
  let world = startedWorld({ now: `2027-03-10T${clock}:00.000Z` })
  for (const line of lines) world = after(world, addItem(world, { day: TODAY, ...line }))
  return world
}
const idOf = (world: World, title: string) => [...world.rows.items.values()].find((item) => item.title === title)!.id
const finish = (world: World, title: string) => after(world, finishItem(world, { id: idOf(world, title) }))

const tasks = (world: World, today = TODAY) => quickTasksOf(world.rows, today).map(({ title }) => title)

describe('quick tasks', () => {
  test('are open, without a day and without a project, the oldest first', () => {
    let world = planned(
      '09:00',
      { title: 'Buy milk', day: null },
      { title: 'Gym' },
      { title: 'Paint the door', day: null, project_id: 'some-project' },
      { title: 'Small step', day: null, parent_id: 'some-task' },
      { title: 'Call the bank', day: null },
      { title: 'Water the plants', day: null },
    )
    world = finish(world, 'Water the plants')
    expect(tasks(world)).toEqual(['Buy milk', 'Call the bank'])
  })

  test('take over what is left of a project that was removed, so nothing gets lost', () => {
    let world = startedWorld()
    const project = add(world, 'projects', { id: 'my-project', name: 'Paint' })
    world = after(world, [project, ...addItem(world, { title: 'Paint the door', project_id: 'my-project' })])
    expect(tasks(world)).toEqual([])
    expect(tasks(after(world, undo(world, [project])))).toEqual(['Paint the door'])
  })

  test('come back tomorrow after "later"', () => {
    const world = planned('09:00', { title: 'Buy milk', day: null })
    const later = after(world, snoozeItem(world, { id: idOf(world, 'Buy milk') }))
    expect(tasks(later)).toEqual([])
    expect(tasks(later, '2027-03-11')).toEqual(['Buy milk'])
  })

  test('move to the list of a day when they get one', () => {
    const world = planned('09:00', { title: 'Buy milk', day: null })
    const moved = after(world, changeItem(world, { id: idOf(world, 'Buy milk'), day: TODAY }))
    expect(tasks(moved)).toEqual([])
    expect(linesOf(moved.rows, TODAY)).toHaveLength(1)
  })
})
