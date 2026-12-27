import { expect, test } from 'vitest'
import { addItem, changeItem, finishItem, removeItem } from './actions.ts'
import { rowId, type World } from './changes.ts'
import { dayNamed, findHabits, findItems, findProjects, foundWords, howWell } from './find.ts'
import { addHabit } from './habit-actions.ts'
import { addProject, addStep, changeProject } from './projects.ts'
import { occurrenceId } from './repeat.ts'
import { after, startedWorld } from './testing.ts'

// Wednesday, 10 March 2027, 09:00.
const TODAY = '2027-03-10'
const TOMORROW = '2027-03-11'
const YESTERDAY = '2027-03-09'

const plan = (world: World, title: string, more: Partial<Parameters<typeof addItem>[1]> = {}) => {
  const changes = addItem(world, { title, day: TODAY, ...more })
  return { world: after(world, changes), id: rowId(changes[0]!) }
}
const found = (world: World, text: string) => findItems(world, text).map((item) => `${item.title}, ${foundWords(world, item)}`)

test('how well a title fits: the same, its beginning, or the beginnings of its words', () => {
  expect(howWell('Call Mum', 'call mum')).toBe(3)
  expect(howWell('Call Mum', 'cal')).toBe(2)
  expect(howWell('Call Mum', 'mum')).toBe(1)
  expect(howWell('Call Mum', 'mu ca')).toBe(1)
  expect(howWell('Café with Zoë', 'cafe zoe')).toBe(1)
  expect(howWell('Mum\'s birthday (cake)', 'cake')).toBe(1)
  // "Run" is no brunch, and every word has to be there.
  expect(howWell('Brunch', 'run')).toBeNull()
  expect(howWell('Call Mum', 'call dad')).toBeNull()
  expect(howWell('Call Mum', '  ')).toBeNull()
})

test('the best one comes first, then what is open, then what is near', () => {
  let { world } = plan(startedWorld(), 'Read a book', { day: '2027-03-20' })
  world = plan(world, 'Book a table', { day: TOMORROW, start_min: 600 }).world
  world = plan(world, 'Book', { day: YESTERDAY }).world
  world = plan(world, 'Sell the book').world
  world = after(world, addItem(world, { title: 'Find the book' }))
  expect(found(world, 'book')).toEqual([
    'Book, yesterday',
    'Book a table, tomorrow 10:00',
    'Sell the book, today',
    'Find the book, quick task',
    'Read a book, Sat 20 Mar',
  ])
})

test('what was done many times is there once, with its last day', () => {
  let world = startedWorld()
  for (const day of ['2027-03-07', '2027-03-08', YESTERDAY]) {
    const one = plan(world, 'Tidy up', { day })
    world = after(one.world, finishItem(one.world, { id: one.id }))
  }
  expect(found(world, 'tidy')).toEqual(['Tidy up, yesterday, done'])
  // An open one doesn't hide it, and comes first.
  expect(found(plan(world, 'Tidy up', { day: TOMORROW }).world, 'tidy')).toEqual(['Tidy up, tomorrow', 'Tidy up, yesterday, done'])
})

test('what repeats is there once: its next open day', () => {
  const { world, id } = plan(startedWorld(), 'Tidy up', { repeat: { every: 'day', step: 1, until: '2027-03-12' } })
  expect(found(world, 'tidy')).toEqual(['Tidy up, today, every day'])
  const done = after(world, finishItem(world, { id: occurrenceId(id, TODAY) }))
  expect(found(done, 'tidy')).toEqual(['Tidy up, tomorrow, every day'])
  // When it is over, the last day that is there.
  const later = { ...done, now: new Date('2027-04-01T09:00:00Z') }
  expect(found(later, 'tidy')).toEqual(['Tidy up, Wed 10 Mar, every day, done'])
})

test('quick tasks and steps say what they are, and what was removed is gone', () => {
  const start = startedWorld()
  const made = addProject(start, { name: 'Kitchen' })
  let world = after(start, made)
  world = after(world, addStep(world, { project_id: rowId(made[0]!), title: 'Buy paint' }))
  const milk = addItem(world, { title: 'Buy milk' })
  world = after(world, milk)
  expect(found(world, 'buy').toSorted()).toEqual(['Buy milk, quick task', 'Buy paint, Kitchen'])
  expect(found(after(world, removeItem(world, { id: rowId(milk[0]!) })), 'milk')).toEqual([])
  expect(found(after(world, changeItem(world, { id: rowId(milk[0]!), title: 'Bread' })), 'milk')).toEqual([])
})

test('habits that are still there, and projects, the active ones first', () => {
  let world = startedWorld()
  world = after(world, addHabit(world, { name: 'Stretch at night', day: TODAY }))
  world = after(world, addProject(world, { name: 'Stage for the band' }))
  const old = addProject(world, { name: 'Stairs' })
  world = after(world, [...old])
  world = after(world, changeProject(world, { id: rowId(old[0]!), status: 'done' }))
  expect(findHabits(world, 'night').map(({ name }) => name)).toEqual(['Stretch at night'])
  expect(findProjects(world, 'sta').map(({ name }) => name)).toEqual(['Stage for the band', 'Stairs'])
  expect([findHabits(world, ''), findProjects(world, ''), findItems(world, '')]).toEqual([[], [], []])
})

test('a day by its name, and only when there is nothing else', () => {
  const world = startedWorld()
  expect(dayNamed(world, 'tomorrow')).toBe(TOMORROW)
  expect(dayNamed(world, 'fri')).toBe('2027-03-12')
  expect(dayNamed(world, '5 june')).toBe('2027-06-05')
  expect(dayNamed(world, 'yesterday')).toBe(YESTERDAY)
  for (const text of ['', 'gym friday', 'mon wed', 'friday 7am']) expect(dayNamed(world, text)).toBeNull()
})
