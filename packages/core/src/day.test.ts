import { describe, expect, test } from 'vitest'
import { addItem, changeItem, finishItem, removeItem, snoozeItem, type ItemFields } from './actions.ts'
import { add, undo, type World } from './changes.ts'
import { groupOf, linesOf, nextUp, quickTasksOf } from './day.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

/** A world on Wednesday, 10 March 2027 with these lines on that day, at the time given as "14:20". */
const planned = (clock: string, ...lines: (ItemFields & { title: string })[]): World => {
  let world = startedWorld({ now: `2027-03-10T${clock}:00.000Z` })
  for (const line of lines) world = after(world, addItem(world, { day: TODAY, ...line }))
  return world
}
const idOf = (world: World, title: string) => [...world.rows.items.values()].find((item) => item.title === title)!.id
const finish = (world: World, title: string) => after(world, finishItem(world, { id: idOf(world, title) }))

describe('the lines of a day', () => {
  test('are read from morning to anytime, then afternoon and evening', () => {
    const { rows } = planned(
      '09:00',
      { title: 'Late film', start_min: h(1) },
      { title: 'Evening close', start_min: h(22, 30) },
      { title: 'Read' },
      { title: 'Gym', start_min: h(14) },
      { title: 'Call', start_min: h(18) },
      { title: 'Deep work', start_min: h(9) },
      { title: 'Stretch' },
      { title: 'Morning start', start_min: h(7) },
    )
    expect(linesOf(rows, TODAY).map((line) => [groupOf(rows, line), line.title])).toEqual([
      ['morning', 'Morning start'],
      ['morning', 'Deep work'],
      ['anytime', 'Read'],
      ['anytime', 'Stretch'],
      ['afternoon', 'Gym'],
      ['evening', 'Call'],
      ['evening', 'Evening close'],
      ['evening', 'Late film'],
    ])
  })

  test('at the same time stay in the order in which they were added', () => {
    const { rows } = planned('09:00', { title: 'Tea', start_min: h(9) }, { title: 'Bread', start_min: h(9) })
    expect(linesOf(rows, TODAY).map(({ title }) => title)).toEqual(['Tea', 'Bread'])
  })

  test('leave out what is removed or dropped, a small step, on another day or a quick task', () => {
    let world = planned(
      '09:00',
      { title: 'Gym' },
      { title: 'Gone' },
      { title: 'Small step', parent_id: 'some-task' },
      { title: 'Tomorrow', day: '2027-03-11' },
      { title: 'Buy milk', day: null },
    )
    world = after(world, removeItem(world, { id: idOf(world, 'Gone') }))
    world = after(world, [add(world, 'items', { title: 'Dropped', day: TODAY, status: 'dropped' })])
    expect(linesOf(world.rows, TODAY).map(({ title }) => title)).toEqual(['Gym'])
  })
})

const next = (world: World) => {
  const { is, item } = nextUp(world)
  return [is, item?.title]
}

describe('next up', () => {
  const gym = { title: 'Gym', start_min: h(14), length_min: 60 }
  const read = { title: 'Read' }

  test('is what runs right now', () => {
    expect(next(planned('14:00', read, gym))).toEqual(['now', 'Gym'])
    expect(next(planned('14:59', read, gym))).toEqual(['now', 'Gym'])
  })

  test('counts half an hour for a line without a length', () => {
    const call = { title: 'Call', start_min: h(14) }
    expect(next(planned('14:29', call))).toEqual(['now', 'Call'])
    expect(next(planned('14:30', call))).toEqual(['missed', 'Call'])
  })

  test('is the one that began last when two run at the same time', () => {
    expect(next(planned('14:20', gym, { title: 'Call', start_min: h(14, 15) }))).toEqual(['now', 'Call'])
  })

  test('is the next one with a time, then the first without one', () => {
    const dinner = { title: 'Dinner', start_min: h(19) }
    const world = planned('15:00', read, { title: 'Stretch' }, dinner, gym)
    expect(next(world)).toEqual(['next', 'Dinner'])
    expect(next(finish(world, 'Dinner'))).toEqual(['anytime', 'Read'])
  })

  test('is the latest one that was missed when nothing else is left', () => {
    expect(next(planned('15:00', gym, { title: 'Breakfast', start_min: h(8) }))).toEqual(['missed', 'Gym'])
  })

  test('says when all is done, and when there is nothing at all', () => {
    expect(next(finish(planned('15:00', gym), 'Gym'))).toEqual(['done', undefined])
    expect(next(planned('15:00', { title: 'Tomorrow', day: '2027-03-11' }))).toEqual(['empty', undefined])
  })

  test('at half past midnight still belongs to the day before', () => {
    const world = { ...planned('15:00', gym, { title: 'Late film', start_min: h(1) }), now: new Date('2027-03-11T00:30:00Z') }
    expect(next(world)).toEqual(['next', 'Late film'])
  })
})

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
