import { describe, expect, test } from 'vitest'
import { addItem, changeItem, finishItem, removeItem, snoozeItem, type ItemFields } from './actions.ts'
import { undo, type Change, type World } from './changes.ts'
import { dueTasksOf, dueWords } from './due.ts'
import { quickTasksOf } from './day.ts'
import { suggestionsOf, usualOf } from './known.ts'
import { linesOf } from './lines.ts'
import { addProject, addStep, projectsOf } from './projects.ts'
import type { Item } from './rows.ts'
import { dayRingsOf, dayScoreOf } from './sealing.ts'
import {
  addSmallStep,
  addToList,
  finishTask,
  listOf,
  moveSmallStep,
  planTask,
  smallStepsOf,
  taskListsOf,
  tickSmallStep,
  understandTask,
  type TaskList,
} from './tasks.ts'
import { after, startedWorld } from './testing.ts'
import { addDays } from './time.ts'

// It is Wednesday, 10 March 2027, 09:00.
const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'
const TOMORROW = '2027-03-11'
const FRIDAY = '2027-03-12'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

const start = () => startedWorld()
const later = (world: World, minutes = 1): World => ({ ...world, now: new Date(world.now.getTime() + minutes * 60_000) })
const plan = (world: World, title: string, fields: ItemFields = {}) => after(world, addItem(world, { title, ...fields }))
const find = (world: World, title: string): Item => [...world.rows.items.values()].find((item) => item.title === title)!
const finish = (world: World, title: string) => after(world, finishTask(world, { id: find(world, title).id }))
const titles = (items: readonly Item[]) => items.map(({ title }) => title)
/** A list as it is read: its parts, and what is in them. */
const read = (world: World, list: TaskList) => taskListsOf(world)[list].map(({ key, items }) => [key].concat(titles(items)))
const andBack = (world: World, step: readonly Change[]) => {
  const next = after(world, step)
  return after(next, undo(next, step))
}
const withProject = () => {
  let world = after(start(), addProject(start(), { name: 'New kitchen' }))
  const project_id = [...world.rows.projects.keys()][0]!
  world = after(world, addStep(world, { project_id, title: 'Measure' }))
  return { world: after(later(world), addStep(later(world), { project_id, title: 'Paint' })), project_id }
}

describe('which list a task belongs to', () => {
  test('without a day, a due day and a project it waits in the inbox', () => {
    const world = plan(plan(start(), 'Buy milk'), 'Call the bank')
    expect(read(world, 'inbox')).toEqual([['all', 'Buy milk', 'Call the bank']])
    expect(read(world, 'today')).toEqual([])
    expect(read(world, 'ahead')).toEqual([])
  })

  test('what was put off until tomorrow is still in the inbox, at its end', () => {
    let world = plan(plan(start(), 'Buy milk'), 'Call the bank')
    world = after(world, snoozeItem(world, { id: find(world, 'Buy milk').id }))
    expect(read(world, 'inbox')).toEqual([['all', 'Call the bank', 'Buy milk']])
  })

  test('today has what is due, what is planned in the order of the day, and what is left over', () => {
    let world = plan(start(), 'Evening', { day: TODAY, start_min: h(19) })
    world = plan(world, 'Anytime', { day: TODAY })
    world = plan(world, 'Morning', { day: TODAY, start_min: h(10) })
    world = plan(world, 'Due and planned', { day: TODAY, start_min: h(15), due_day: YESTERDAY })
    world = plan(world, 'Tax', { due_day: TODAY })
    world = plan(world, 'Long due', { due_day: '2027-03-01', day: FRIDAY })
    world = plan(world, 'Old', { day: '2027-03-02' })
    world = plan(world, 'From yesterday', { day: YESTERDAY })
    expect(read(world, 'today')).toEqual([
      ['due', 'Long due', 'Tax'],
      ['today', 'Morning', 'Anytime', 'Due and planned', 'Evening'],
      ['left', 'From yesterday', 'Old'],
    ])
    expect(read(world, 'ahead')).toEqual([])
  })

  test('coming up goes day by day: planned things first, then what is only due', () => {
    let world = plan(start(), 'Letter', { due_day: FRIDAY })
    world = plan(world, 'Dentist', { day: FRIDAY, start_min: h(14) })
    world = plan(world, 'Shopping', { day: TOMORROW, due_day: FRIDAY })
    world = plan(world, 'Holiday', { day: '2027-07-01' })
    expect(read(world, 'ahead')).toEqual([
      [TOMORROW, 'Shopping'],
      [FRIDAY, 'Dentist', 'Letter'],
      ['2027-07-01', 'Holiday'],
    ])
  })

  test('done has the newest day first, and in it the newest tick', () => {
    let world = plan(plan(plan(start(), 'One'), 'Two'), 'Before', { day: YESTERDAY })
    world = after(world, finishItem(world, { id: find(world, 'Before').id }))
    world = finish(world, 'One')
    world = finish(later(world), 'Two')
    expect(read(world, 'done')).toEqual([
      [TODAY, 'Two', 'One'],
      [YESTERDAY, 'Before'],
    ])
  })

  test('a step of a project without a day is only in its project, and with one it is in both', () => {
    const { world, project_id } = withProject()
    expect(listOf(world, find(world, 'Paint'))).toBe('project')
    expect(read(world, 'inbox')).toEqual([])
    const planned = after(world, planTask(world, { id: find(world, 'Paint').id, day: TOMORROW }))
    expect(read(planned, 'ahead')).toEqual([[TOMORROW, 'Paint']])
    expect(projectsOf(planned.rows)[0]!.steps.map(({ title }) => title)).toEqual(['Measure', 'Paint'])
    // Without its project it is a task like any other.
    const gone = after(world, [{ op: 'set', table: 'projects', id: project_id, before: {}, after: { deleted_at: world.now.toISOString() } }])
    expect(listOf(gone, find(gone, 'Paint'))).toBe('inbox')
  })

  test('nothing that was removed or dropped, and no small step, is in any list', () => {
    let world = plan(plan(start(), 'Removed'), 'Trip')
    world = after(world, addSmallStep(world, { parent_id: find(world, 'Trip').id, title: 'Pack' }))
    world = after(world, removeItem(world, { id: find(world, 'Removed').id }))
    expect(read(world, 'inbox')).toEqual([['all', 'Trip']])
    expect([listOf(world, find(world, 'Removed')), listOf(world, find(world, 'Pack'))]).toEqual([null, null])
  })

  test('every open task is in exactly one list or only in its project', () => {
    const days = [null, '2027-02-01', YESTERDAY, TODAY, TOMORROW, FRIDAY]
    let { world, project_id } = withProject()
    for (const day of days) {
      for (const due_day of days) {
        for (const project of [null, project_id]) world = plan(world, `${day} ${due_day} ${project !== null}`, { day, due_day, project_id: project })
      }
    }
    const lists = taskListsOf(world)
    const all = Object.values(lists).flatMap((groups) => groups.flatMap(({ items }) => items.map(({ id }) => id)))
    expect(new Set(all).size).toBe(all.length)
    const open = [...world.rows.items.values()].filter((item) => listOf(world, item) !== 'project')
    expect(all.toSorted()).toEqual(open.map(({ id }) => id).toSorted())
  })
})

const words = (due_day: string | null) => dueWords(start(), { due_day })

describe('due', () => {
  test('is everything open up to that day, the oldest first', () => {
    let world = plan(plan(start(), 'Today', { due_day: TODAY }), 'Old', { due_day: '2027-03-01', day: FRIDAY })
    world = plan(plan(plan(world, 'Tomorrow', { due_day: TOMORROW }), 'Done', { due_day: TODAY }), 'Never')
    world = finish(world, 'Done')
    expect(dueTasksOf(world.rows, TODAY).map(({ title }) => title)).toEqual(['Old', 'Today'])
    expect(dueTasksOf(world.rows, TOMORROW).map(({ title }) => title)).toEqual(['Old', 'Today', 'Tomorrow'])
  })

  test('says when, and that it is late', () => {
    expect(words(null)).toBeNull()
    expect(words(TODAY)).toEqual({ words: 'due today', isLate: true })
    expect(words(TOMORROW)).toEqual({ words: 'due tomorrow', isLate: false })
    expect(words(FRIDAY)).toEqual({ words: 'due Fri 12 Mar', isLate: false })
    expect(words(YESTERDAY)).toEqual({ words: 'was due yesterday', isLate: true })
  })
})

const trip = () => {
  let world = plan(start(), 'Trip', { day: FRIDAY })
  for (const title of ['Pack', 'Book a room', 'Buy a map']) world = after(world, addSmallStep(world, { parent_id: find(world, 'Trip').id, title }))
  return world
}
const steps = (world: World) => (smallStepsOf(world.rows).get(find(world, 'Trip').id) ?? []).map(({ title, status }) => `${title}${status === 'done' ? ' *' : ''}`)

describe('small steps', () => {
  test('belong to their task, in the order in which they were added', () => {
    expect(steps(trip())).toEqual(['Pack', 'Book a room', 'Buy a map'])
    expect(addSmallStep(trip(), { parent_id: find(trip(), 'Trip').id, title: '  ' })).toEqual([])
    expect(addSmallStep(trip(), { parent_id: 'nothing', title: 'Pack' })).toEqual([])
    // A step has no steps of its own.
    expect(addSmallStep(trip(), { parent_id: find(trip(), 'Pack').id, title: 'Socks' })).toEqual([])
  })

  test('are ticked without a day, so they count nowhere else', () => {
    const before = trip()
    const step = tickSmallStep(before, { id: find(before, 'Pack').id, done: true })
    const world = after(before, step)
    expect(steps(world)).toEqual(['Pack *', 'Book a room', 'Buy a map'])
    expect(find(world, 'Pack')).toMatchObject({ day: null, done_at: world.now.toISOString() })
    expect(read(world, 'done')).toEqual([])
    expect(linesOf(world.rows, TODAY)).toEqual([])
    expect(suggestionsOf(world, TODAY).map(({ title }) => title)).not.toContain('Pack')
    expect(tickSmallStep(world, { id: find(world, 'Pack').id, done: true })).toEqual([])
    expect(steps(after(world, tickSmallStep(world, { id: find(world, 'Pack').id, done: false })))).toEqual(steps(before))
    expect(steps(andBack(before, step))).toEqual(steps(before))
  })

  test('can change places', () => {
    const world = trip()
    const move = (title: string, by: 1 | -1) => steps(after(world, moveSmallStep(world, { id: find(world, title).id, by })))
    expect(move('Buy a map', -1)).toEqual(['Pack', 'Buy a map', 'Book a room'])
    expect(move('Pack', 1)).toEqual(['Book a room', 'Pack', 'Buy a map'])
    expect(moveSmallStep(world, { id: find(world, 'Pack').id, by: -1 })).toEqual([])
    expect(moveSmallStep(world, { id: find(world, 'Buy a map').id, by: 1 })).toEqual([])
  })

  test('a small step says nothing about how long a line with its name takes', () => {
    let world = plan(start(), 'Gym', { day: YESTERDAY, length_min: 45 })
    world = plan(later(world), 'Trip')
    world = after(world, addSmallStep(world, { parent_id: find(world, 'Trip').id, title: 'Gym' }))
    expect(usualOf(world.rows, 'Gym').length_min).toBe(45)
  })

  test('go away with their task, and come back with it', () => {
    const world = trip()
    const step = removeItem(world, { id: find(world, 'Trip').id })
    expect([...after(world, step).rows.items.values()].every(({ deleted_at }) => deleted_at !== null)).toBe(true)
    expect(steps(andBack(world, step))).toEqual(['Pack', 'Book a room', 'Buy a map'])
  })
})

describe('onto a day', () => {
  test('a task gets a day, keeps its time, and Undo puts it back into the inbox', () => {
    const world = plan(plan(start(), 'Buy milk'), 'Dentist', { day: FRIDAY, start_min: h(14) })
    const step = planTask(world, { id: find(world, 'Buy milk').id, day: FRIDAY })
    expect(read(after(world, step), 'ahead')).toEqual([[FRIDAY, 'Buy milk', 'Dentist']])
    expect(read(andBack(world, step), 'inbox')).toEqual([['all', 'Buy milk']])
    expect(find(after(world, planTask(world, { id: find(world, 'Dentist').id, day: TOMORROW })), 'Dentist')).toMatchObject({ day: TOMORROW, start_min: h(14) })
  })

  test('nothing happens on its own day, before today, or when it is done', () => {
    let world = plan(plan(start(), 'Dentist', { day: FRIDAY }), 'Done')
    world = finish(world, 'Done')
    expect(planTask(world, { id: find(world, 'Dentist').id, day: FRIDAY })).toEqual([])
    expect(planTask(world, { id: find(world, 'Dentist').id, day: YESTERDAY })).toEqual([])
    expect(planTask(world, { id: find(world, 'Done').id, day: FRIDAY })).toEqual([])
    expect(planTask(world, { id: 'nothing', day: FRIDAY })).toEqual([])
  })

  test('a leftover leaves its old day without making that day look better', () => {
    let world = startedWorld({ now: '2027-03-01T09:00:00.000Z' })
    world = { ...world, now: new Date(`${TODAY}T09:00:00.000Z`) }
    world = plan(plan(world, 'Done', { day: YESTERDAY }), 'Left', { day: YESTERDAY, start_min: h(14) })
    world = after(world, finishItem(world, { id: find(world, 'Done').id }))
    const yesterday = (now: World) => [dayScoreOf(now, YESTERDAY), dayRingsOf(now.rows, YESTERDAY)]
    const [moved, ticked] = [planTask(world, { id: find(world, 'Left').id, day: FRIDAY }), finishTask(world, { id: find(world, 'Left').id })]
    expect(find(after(world, moved), 'Left')).toMatchObject({ day: FRIDAY, start_min: h(14) })
    expect(find(after(world, ticked), 'Left')).toMatchObject({ day: TODAY, status: 'done' })
    for (const step of [moved, ticked]) {
      expect(yesterday(after(world, step))).toEqual(yesterday(world))
      expect(find(andBack(world, step), 'Left')).toMatchObject({ day: YESTERDAY, start_min: h(14), status: 'open' })
    }
  })
})

describe('done', () => {
  test('is done today, whatever day it was planned for', () => {
    const world = plan(plan(start(), 'Buy milk'), 'Dentist', { day: FRIDAY, start_min: h(14) })
    for (const title of ['Buy milk', 'Dentist']) {
      expect(find(finish(world, title), title)).toMatchObject({ status: 'done', day: TODAY, done_at: world.now.toISOString() })
    }
    expect(find(finish(world, 'Dentist'), 'Dentist').start_min).toBeNull()
    expect(read(andBack(world, finishTask(world, { id: find(world, 'Dentist').id })), 'ahead')).toEqual([[FRIDAY, 'Dentist']])
    expect(finishTask(finish(world, 'Dentist'), { id: find(world, 'Dentist').id })).toEqual([])
  })

  test('a line of today keeps its time', () => {
    const world = plan(start(), 'Gym', { day: TODAY, start_min: h(8), length_min: 60 })
    expect(find(finish(world, 'Gym'), 'Gym')).toMatchObject({ status: 'done', day: TODAY, start_min: h(8) })
  })
})

const type = (text: string, list: TaskList) => {
  const world = start()
  return after(world, addToList(world, { text, list }))
}
const says = (text: string, list: TaskList = 'inbox') => understandTask(start(), { text, list }).words

describe('typing into a list', () => {
  test('plain words go into the list that is open', () => {
    expect(read(type('Buy milk', 'inbox'), 'inbox')).toEqual([['all', 'Buy milk']])
    expect(read(type('Buy milk', 'today'), 'today')).toEqual([['today', 'Buy milk']])
    expect(read(type('Buy milk', 'ahead'), 'ahead')).toEqual([[TOMORROW, 'Buy milk']])
    expect(read(type('Buy milk by Friday', 'ahead'), 'ahead')).toEqual([[FRIDAY, 'Buy milk']])
    expect(quickTasksOf(type('Buy milk', 'inbox').rows, TODAY)).toHaveLength(1)
  })

  test('a day or a time that was typed counts more', () => {
    const world = type('dentist friday 2pm', 'inbox')
    expect(find(world, 'Dentist')).toMatchObject({ day: FRIDAY, start_min: h(14) })
    expect(find(type('call mum 6pm', 'inbox'), 'Call mum')).toMatchObject({ day: TODAY, start_min: h(18) })
    expect(find(type('Report 90 min', 'inbox'), 'Report')).toMatchObject({ day: null, length_min: 90 })
  })

  test('"by Friday" and "due Friday" are the due day and not the day it is planned for', () => {
    expect(find(type('Pay the rent by friday', 'inbox'), 'Pay the rent')).toMatchObject({ day: null, due_day: FRIDAY })
    expect(find(type('tax due 12 march', 'inbox'), 'Tax')).toMatchObject({ day: null, due_day: FRIDAY })
    expect(find(type('tax due tomorrow', 'today'), 'Tax')).toMatchObject({ day: TODAY, due_day: TOMORROW })
    // A time is no day.
    expect(find(type('Stand by me', 'inbox'), 'Stand by me')).toMatchObject({ day: null, due_day: null })
  })

  test('what means something else to the text box is only words here', () => {
    for (const text of ['2 glasses', 'gym done', 'move gym to 6 pm']) {
      const world = type(text, 'inbox')
      expect(world.rows.logs.size).toBe(0)
      expect(read(world, 'inbox')).toEqual([['all', text]])
    }
    expect(addToList(start(), { text: ' ', list: 'inbox' })).toEqual([])
  })

  test('says what it understood, and stays quiet for plain words', () => {
    expect(says('Buy milk')).toBeNull()
    expect(says('dentist friday 2pm')).toBe('Dentist, Fri 12 Mar 14:00')
    expect(says('Pay the rent by friday')).toBe('Pay the rent, due Fri 12 Mar')
    expect(says('Report 90 min')).toBe('Report, 90 min')
    expect(says('')).toBeNull()
  })

  test('a step for a project can have a day and a due day too', () => {
    const { world, project_id } = withProject()
    const next = after(world, addToList(world, { text: 'buy tiles by friday', list: 'inbox', project_id }))
    expect(find(next, 'Buy tiles')).toMatchObject({ project_id, day: null, due_day: FRIDAY })
  })
})

test('a task that is changed in its sheet moves to the right list', () => {
  let world = plan(start(), 'Tax')
  const change = (fields: ItemFields) => {
    world = after(world, changeItem(world, { id: find(world, 'Tax').id, ...fields }))
    return listOf(world, find(world, 'Tax'))
  }
  expect(change({ due_day: addDays(TODAY, 30) })).toBe('ahead')
  expect(change({ due_day: TODAY })).toBe('today')
  expect(change({ due_day: null })).toBe('inbox')
})
