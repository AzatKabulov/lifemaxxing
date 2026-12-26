import { describe, expect, test } from 'vitest'
import { addItem, changeItem, finishItem, reopenItem, type ItemFields } from './actions.ts'
import { add, undo, type Change, type World } from './changes.ts'
import { quickTasksOf } from './day.ts'
import { linesOf } from './lines.ts'
import { addProject, addStep, changeProject, finishStep, projectsOf, removeProject, restingProjectsOf } from './projects.ts'
import { ringsOf } from './rings.ts'
import { findArea, findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'
const TOMORROW = '2027-03-11'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

const project = (world: World, name: string) => [...world.rows.projects.values()].find((one) => one.name === name)!
const item = (world: World, title: string) => [...world.rows.items.values()].find((one) => one.title === title)!
const later = (world: World, minutes = 1): World => ({ ...world, now: new Date(world.now.getTime() + minutes * 60_000) })

/** Wednesday, 09:00, with one project and these steps, one minute after the other. */
const withSteps = (...titles: string[]): World => {
  let world = startedWorld()
  world = after(world, addProject(world, { name: 'New kitchen' }))
  const { id } = project(world, 'New kitchen')
  for (const title of titles) world = after(later(world), addStep(later(world), { project_id: id, title }))
  return world
}
const finish = (world: World, title: string, day = TODAY) => after(world, finishStep(world, { id: item(world, title).id, day }))
const change = (world: World, title: string, fields: ItemFields) => after(world, changeItem(world, { id: item(world, title).id, ...fields }))
const kitchen = (world: World) => projectsOf(world.rows)[0]!
const lines = (world: World, day = TODAY) => linesOf(world.rows, day).map(({ title, status }) => `${title}${status === 'done' ? ' *' : ''}`)
const quick = (world: World) => quickTasksOf(world.rows, TODAY).map(({ title }) => title)

/** What a step did, and the world after it was taken back again. */
const andBack = (world: World, step: readonly Change[]) => {
  const next = after(world, step)
  return after(next, undo(next, step))
}

describe('a project', () => {
  test('begins active, after the others, and needs a name', () => {
    let world = withSteps()
    world = after(world, addProject(world, { name: '  Learn \n Spanish ', icon: 'book' }))
    expect(projectsOf(world.rows).map(({ project: { name, sort, status, icon } }) => [name, sort, status, icon])).toEqual([
      ['New kitchen', 1, 'active', ''],
      ['Learn Spanish', 2, 'active', 'book'],
    ])
    expect(addProject(world, { name: ' \n ' })).toEqual([])
  })

  test('never has a name or an icon that the database refuses', () => {
    const world = withSteps()
    const next = after(world, addProject(world, { name: 'x'.repeat(200), icon: 'y'.repeat(60) }))
    const { name, icon } = projectsOf(next.rows)[1]!.project
    expect([name.length, icon.length]).toEqual([120, 40])
    const { id } = project(world, 'New kitchen')
    expect(kitchen(after(world, changeProject(world, { id, name: 'z'.repeat(200) }))).project.name).toHaveLength(120)
  })

  test('comes in the order of the owner, and at the same place in the order in which it was added', () => {
    let world = withSteps()
    for (const name of ['One', 'Two']) world = after(later(world), addProject(later(world), { name }))
    world = after(world, [
      { op: 'set', table: 'projects', id: project(world, 'New kitchen').id, before: { sort: 1 }, after: { sort: 9 } },
      { op: 'set', table: 'projects', id: project(world, 'Two').id, before: { sort: 3 }, after: { sort: 2 } },
    ])
    expect(projectsOf(world.rows).map(({ project: { name } }) => name)).toEqual(['One', 'Two', 'New kitchen'])
  })

  test('can be changed, and an empty name keeps the old one', () => {
    const world = withSteps()
    const { id } = project(world, 'New kitchen')
    const area_id = findArea(world.rows, 'home')!.id
    const next = after(world, changeProject(world, { id, name: ' ', icon: 'house', area_id }))
    expect(kitchen(next).project).toMatchObject({ name: 'New kitchen', icon: 'house', area_id })
    expect(changeProject(world, { id, name: 'New kitchen' })).toEqual([])
    expect(andBack(world, changeProject(world, { id, name: 'Kitchen' })).rows.projects).toEqual(world.rows.projects)
  })

  test('that is paused or done leaves the card, can be found again, and keeps its steps', () => {
    let world = withSteps('Measure the wall')
    const { id } = project(world, 'New kitchen')
    for (const status of ['paused', 'done'] as const) {
      world = after(world, changeProject(world, { id, status }))
      expect(projectsOf(world.rows)).toEqual([])
      expect(restingProjectsOf(world.rows).map(({ project: { name }, steps }) => [name, steps.length])).toEqual([['New kitchen', 1]])
      expect(quick(world)).toEqual([])
    }
    world = after(world, changeProject(world, { id, status: 'active' }))
    expect(kitchen(world).next.map(({ title }) => title)).toEqual(['Measure the wall'])
    expect(restingProjectsOf(world.rows)).toEqual([])
  })

  test('that is gone can not be changed, removed or get a step', () => {
    const world = withSteps()
    const { id } = project(world, 'New kitchen')
    const gone = after(world, removeProject(world, { id }))
    for (const one of [id, 'never-there']) {
      expect(changeProject(gone, { id: one, name: 'New' })).toEqual([])
      expect(removeProject(gone, { id: one })).toEqual([])
      expect(addStep(gone, { project_id: one, title: 'New' })).toEqual([])
    }
    expect([...projectsOf(gone.rows), ...restingProjectsOf(gone.rows)]).toEqual([])
  })
})

describe('the steps of a project', () => {
  test('say how many are done, and the next three open ones', () => {
    let world = withSteps('One', 'Two', 'Three', 'Four', 'Five')
    expect(kitchen(world)).toMatchObject({ done: 0, next: [{ title: 'One' }, { title: 'Two' }, { title: 'Three' }] })
    world = finish(finish(world, 'Two'), 'Five')
    const { steps, done, next } = kitchen(world)
    expect([done, steps.length]).toEqual([2, 5])
    expect(next.map(({ title }) => title)).toEqual(['One', 'Three', 'Four'])
  })

  test('stay in their order when one of them gets a day', () => {
    let world = withSteps('One', 'Two', 'Three')
    for (const title of ['A', 'B', 'C', 'D']) world = after(world, addItem(world, { title, day: TOMORROW }))
    world = change(world, 'One', { day: TOMORROW })
    expect(item(world, 'One').sort).toBeGreaterThan(item(world, 'Three').sort)
    expect(kitchen(world).next.map(({ title }) => title)).toEqual(['One', 'Two', 'Three'])
  })

  test('stay in their order when they were added at the same moment', () => {
    let world = withSteps()
    const { id } = project(world, 'New kitchen')
    for (const title of ['One', 'Two', 'Three']) world = after(world, addStep(world, { project_id: id, title }))
    expect(kitchen(world).steps.map(({ title }) => title)).toEqual(['One', 'Two', 'Three'])
  })

  test('are only its own, and not what is removed, dropped or a small step of a step', () => {
    let world = withSteps('One')
    const { id } = project(world, 'New kitchen')
    world = after(world, addProject(world, { name: 'Other' }))
    world = after(world, addStep(world, { project_id: project(world, 'Other').id, title: 'Not mine' }))
    world = after(world, addItem(world, { title: 'Buy milk' }))
    world = after(world, addItem(world, { title: 'Small', project_id: id, parent_id: item(world, 'One').id }))
    world = after(world, [add(world, 'items', { title: 'Dropped', project_id: id, status: 'dropped' })])
    world = after(world, [add(world, 'items', { title: 'Gone', project_id: id, deleted_at: world.now.toISOString() })])
    expect(kitchen(world).steps.map(({ title }) => title)).toEqual(['One'])
    expect(projectsOf(world.rows)[1]!.steps.map(({ title }) => title)).toEqual(['Not mine'])
  })

  test('need a title, and know what they count as', () => {
    let world = withSteps()
    const { id } = project(world, 'New kitchen')
    expect(addStep(world, { project_id: id, title: '  ' })).toEqual([])
    world = after(world, addStep(world, { project_id: id, title: 'Deep work' }))
    expect(item(world, 'Deep work')).toMatchObject({
      project_id: id,
      day: null,
      length_min: 90,
      metric_id: findMetric(world.rows, 'focus_min')!.id,
      area_id: findArea(world.rows, 'work')!.id,
    })
  })

  test('belong to the life area of their project', () => {
    let world = withSteps()
    const { id } = project(world, 'New kitchen')
    const area_id = findArea(world.rows, 'home')!.id
    world = after(world, changeProject(world, { id, area_id }))
    world = after(world, addStep(world, { project_id: id, title: 'Deep work' }))
    expect(item(world, 'Deep work').area_id).toBe(area_id)
  })
})

describe('a step without a day', () => {
  test('is no quick task and no line', () => {
    const world = withSteps('Measure the wall')
    expect(quick(world)).toEqual([])
    expect(lines(world)).toEqual([])
    expect(ringsOf(world.rows, TODAY).map(({ key }) => key)).not.toContain('plan')
  })

  test('is a finished line of today once it is ticked, and still in its project', () => {
    const world = withSteps('Measure the wall', 'Order the doors')
    const next = finish(world, 'Measure the wall')
    expect(lines(next)).toEqual(['Measure the wall *'])
    expect(ringsOf(next.rows, TODAY)[0]).toMatchObject({ key: 'plan', have: 1, of: 1 })
    expect(kitchen(next)).toMatchObject({ done: 1, next: [{ title: 'Order the doors' }] })
    expect(kitchen(next).steps).toHaveLength(2)
  })

  test('is ticked on the day that is open, but never on one that has not come yet', () => {
    const world = withSteps('Measure the wall')
    const next = finish(world, 'Measure the wall', YESTERDAY)
    expect(lines(next, YESTERDAY)).toEqual(['Measure the wall *'])
    expect(lines(next)).toEqual([])
    expect(item(next, 'Measure the wall').done_at).toBe('2027-03-09T12:00:00.000Z')
    expect(finishStep(world, { id: item(world, 'Measure the wall').id, day: TOMORROW })).toEqual([])
  })

  test('counts what it counts, and Undo brings back everything', () => {
    const world = withSteps('Deep work')
    const step = finishStep(world, { id: item(world, 'Deep work').id, day: TODAY })
    const next = after(world, step)
    expect([...next.rows.logs.values()]).toMatchObject([{ day: TODAY, value: 90, source: 'item' }])
    const back = andBack(world, step)
    expect(back.rows.items).toEqual(world.rows.items)
    expect([...back.rows.logs.values()].filter((log) => !log.deleted_at)).toEqual([])
    expect(kitchen(back)).toMatchObject({ done: 0, next: [{ title: 'Deep work' }] })
  })
})

describe('a step with a day', () => {
  test('is a line of that day and still in its project', () => {
    const world = change(withSteps('Measure the wall'), 'Measure the wall', { day: TODAY, start_min: h(15) })
    expect(lines(world)).toEqual(['Measure the wall'])
    expect(kitchen(world).next).toHaveLength(1)
    const next = after(world, finishItem(world, { id: item(world, 'Measure the wall').id }))
    expect(lines(next)).toEqual(['Measure the wall *'])
    expect(kitchen(next)).toMatchObject({ done: 1, next: [] })
  })

  test('keeps its time when it is ticked on its own day', () => {
    const world = change(withSteps('Measure the wall'), 'Measure the wall', { day: TODAY, start_min: h(15) })
    expect(item(finish(world, 'Measure the wall'), 'Measure the wall')).toMatchObject({ day: TODAY, start_min: h(15), status: 'done' })
  })

  test('that is ticked on another day was done there, and its old time means nothing any more', () => {
    for (const day of [YESTERDAY, TOMORROW]) {
      const world = change(withSteps('Deep work'), 'Deep work', { day, start_min: h(15) })
      const step = finishStep(world, { id: item(world, 'Deep work').id, day: TODAY })
      const next = after(world, step)
      expect(item(next, 'Deep work')).toMatchObject({ day: TODAY, start_min: null, status: 'done', done_at: '2027-03-10T09:01:00.000Z' })
      expect([...next.rows.logs.values()]).toMatchObject([{ day: TODAY, value: 90 }])
      expect(lines(next, day)).toEqual([])
      expect(andBack(world, step).rows.items).toEqual(world.rows.items)
    }
  })

  test('that is done already, or gone, can not be ticked again', () => {
    const world = finish(withSteps('Measure the wall'), 'Measure the wall')
    const { id } = item(world, 'Measure the wall')
    expect(finishStep(world, { id, day: YESTERDAY })).toEqual([])
    expect(finishStep(world, { id: 'never-there', day: TODAY })).toEqual([])
  })

  test('that loses its day waits in its project again, and not with the quick tasks', () => {
    let world = change(withSteps('Measure the wall'), 'Measure the wall', { day: TODAY, start_min: h(15) })
    world = change(world, 'Measure the wall', { day: null })
    expect([lines(world), quick(world)]).toEqual([[], []])
    expect(kitchen(world).next).toMatchObject([{ title: 'Measure the wall', start_min: null }])
  })
})

/** One step is done, one is planned for today and one waits. Next to them there is a quick task and another project. */
const full = () => {
  let world = withSteps('Done today', 'With a day', 'Without a day')
  world = after(world, addProject(world, { name: 'Other' }))
  world = after(world, addStep(world, { project_id: project(world, 'Other').id, title: 'Not mine' }))
  world = after(world, addItem(world, { title: 'Buy milk' }))
  world = change(world, 'With a day', { day: TODAY, start_min: h(15) })
  return finish(world, 'Done today')
}

describe('removing a project', () => {
  test('takes its open steps along, and finished ones stay in their days', () => {
    const world = full()
    const next = after(world, removeProject(world, { id: project(world, 'New kitchen').id }))
    expect(projectsOf(next.rows)).toMatchObject([{ project: { name: 'Other' }, next: [{ title: 'Not mine' }] }])
    expect(lines(next)).toEqual(['Done today *'])
    expect(quick(next)).toEqual(['Buy milk'])
  })

  test('is one step, and Undo brings back all of it', () => {
    const world = full()
    expect(andBack(world, removeProject(world, { id: project(world, 'New kitchen').id })).rows).toEqual(world.rows)
  })

  test('does not bring back a step that was removed before', () => {
    let world = full()
    world = after(world, [{ op: 'set', table: 'items', id: item(world, 'With a day').id, before: { deleted_at: null }, after: { deleted_at: '2027-03-10T08:00:00.000Z' } }])
    const back = andBack(world, removeProject(world, { id: project(world, 'New kitchen').id }))
    expect(kitchen(back).next.map(({ title }) => title)).toEqual(['Without a day'])
  })

  test('loses no step that is opened again later: without a day it is a quick task then', () => {
    let world = full()
    world = after(world, removeProject(world, { id: project(world, 'New kitchen').id }))
    world = after(world, reopenItem(world, { id: item(world, 'Done today').id }))
    expect(lines(world)).toEqual(['Done today'])
    expect(quick(change(world, 'Done today', { day: null }))).toEqual(['Buy milk', 'Done today'])
  })
})
