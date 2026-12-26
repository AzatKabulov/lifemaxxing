import { describe, expect, test } from 'vitest'
import { addItem, finishItem, removeItem, type ItemFields } from './actions.ts'
import { add, type World } from './changes.ts'
import { groupOf } from './day.ts'
import { addHabit, changeHabit, tickHabit, tickLine, type NewHabit } from './habit-actions.ts'
import { freeStart, linesOf, nextUp } from './lines.ts'
import { amountOn } from './logged.ts'
import { moveItem, placeBeside } from './move.ts'
import { ringsOf, scoreOf } from './rings.ts'
import { after, startedWorld } from './testing.ts'
import { formatClock } from './time.ts'
import { understand } from './typing.ts'
import { lineWords } from './words.ts'

const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'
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
  const { is, line } = nextUp(world)
  return [is, line?.title]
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

const pill = (name: string, at_min: number | null = h(7, 30)): NewHabit => ({ name, at_min, card: 'supplements' })
const withHabits = (world: World, ...habits: NewHabit[]) =>
  habits.reduce((now, habit) => after(now, addHabit(now, { day: '2027-03-01', ...habit })), world)
const habitId = (world: World, name: string) => [...world.rows.habits.values()].findLast((habit) => habit.name === name)!.id
const tick = (world: World, name: string, done = true, day = TODAY) => after(world, tickHabit(world, { id: habitId(world, name), day, done }))
const find = (world: World, title: string, day = TODAY) => linesOf(world.rows, day).find((line) => line.title === title)!
const list = (world: World, day = TODAY) =>
  linesOf(world.rows, day).map((line) => {
    const parts = [line.start_min !== null && formatClock(line.start_min), line.title, line.status === 'done' && '*']
    return parts.filter(Boolean).join(' ')
  })

/** How it is, and its small words. */
/** How many lines there are with this habit at 21:00 and these typed words. */
const linesWith = (text: string, habit: NewHabit): number => {
  const world = withHabits(planned('09:00'), { at_min: h(21), ...habit })
  return linesOf(after(world, understand(world, { text, day: TODAY }).changes).rows, TODAY).length
}
const words = (world: World) => {
  const [line] = linesOf(world.rows, TODAY)
  return [line!.status, lineWords(world.rows, line!, TODAY)]
}
const morning = (clock: string) => withHabits(planned(clock, { title: 'Read' }), pill('Vitamin D'))

describe('habits with a time', () => {
  test('are lines on the days when they are due', () => {
    const world = withHabits(planned('09:00', { title: 'Gym' }), { name: 'Stretch', at_min: h(8), weekdays: [3] }, { name: 'Read' }, { name: 'No screens', at_min: h(22) })
    expect(list(world)).toEqual(['08:00 Stretch', 'Gym', '22:00 No screens'])
    expect(list(world, YESTERDAY)).toEqual(['22:00 No screens'])
    expect(list(world, '2027-02-28')).toEqual([])
    expect(find(world, 'Stretch')).toMatchObject({ id: habitId(world, 'Stretch'), item: null, habits: [{ name: 'Stretch' }], timing: 'fixed', length_min: null })
    expect(find(world, 'Gym')).toMatchObject({ id: idOf(world, 'Gym'), item: { title: 'Gym' }, habits: [] })
  })

  test('leave out what is to quit, and weeks in which they had only a number of times', () => {
    const quit = withHabits(startedWorld(), { name: 'Sugar-free', kind: 'quit', at_min: h(8) })
    expect(list(quit)).toEqual([])
    const world = withHabits(startedWorld(), { name: 'Gym', times_per_week: 3 })
    const daily = after(world, changeHabit(world, { id: habitId(world, 'Gym'), at_min: h(14) }))
    expect([YESTERDAY, TODAY].map((day) => list(daily, day))).toEqual([[], ['14:00 Gym']])
  })

  test('are one line for supplements at the same time, and all others have their own', () => {
    const world = withHabits(startedWorld(), pill('Vitamin D'), pill('Zinc', h(21)), pill('Omega-3'), pill('Iron', null), { name: 'Stretch', at_min: h(7, 30) }, { name: 'Tea', at_min: h(7, 30) })
    expect(list(world)).toEqual(['07:30 Vitamin D, Omega-3', '07:30 Stretch', '07:30 Tea', '21:00 Zinc'])
    expect(find(world, 'Vitamin D, Omega-3').id).toBe(habitId(world, 'Vitamin D'))
  })

  test('are done when all of them are, and say how many are taken', () => {
    const world = withHabits(startedWorld(), pill('Vitamin D'), pill('Omega-3'))
    expect(words(world)).toEqual(['open', 'fixed'])
    expect(words(tick(world, 'Omega-3'))).toEqual(['open', '1 of 2 taken'])
    expect(words(tick(tick(world, 'Omega-3'), 'Vitamin D'))).toEqual(['done', 'fixed'])
  })

  test('that count something are done when the goal is reached', () => {
    const world = withHabits(startedWorld(), { name: 'Read', at_min: h(21), counts: 'pages' })
    expect(list(world)).toEqual(['21:00 Read'])
    expect(list(tick(world, 'Read'))).toEqual(['21:00 Read *'])
  })

  test('that count something are left out too when a line with their name counts the same', () => {
    expect(linesWith('meditate 9pm 10 min', { name: 'Meditate', counts: 'calm_min' })).toBe(1)
    expect(linesWith('read 20 pages', { name: 'Read', counts: 'pages' })).toBe(1)
    expect(linesWith('read 9pm', { name: 'Read', counts: 'pages' })).toBe(2)
    expect(linesWith('gym 6pm', { name: 'Walk', counts: 'workout_min' })).toBe(2)
  })

  test('stand before other lines at the same time', () => {
    const world = withHabits(planned('09:00', { title: 'Breakfast', start_min: h(7, 30) }), pill('Vitamin D'))
    expect(list(world)).toEqual(['07:30 Vitamin D', '07:30 Breakfast'])
  })

  test('are ticked as one line: a click ticks the rest, and the next one takes all back', () => {
    const world = tick(withHabits(startedWorld(), pill('Vitamin D'), pill('Omega-3')), 'Omega-3')
    const click = (now: World, done: boolean) => after(now, tickLine(now, { line: linesOf(now.rows, TODAY)[0]!, day: TODAY, done }))
    expect(tickLine(world, { line: linesOf(world.rows, TODAY)[0]!, day: TODAY, done: true })).toHaveLength(1)
    expect(list(click(world, true))).toEqual(['07:30 Vitamin D, Omega-3 *'])
    expect(list(click(click(world, true), false))).toEqual(['07:30 Vitamin D, Omega-3'])
    expect(lineWords(click(click(world, true), false).rows, linesOf(world.rows, TODAY)[0]!, TODAY)).toBe('fixed')
  })

  test('that count the same are not counted twice by one click', () => {
    const world = withHabits(startedWorld(), { ...pill('Read'), counts: 'pages' }, { ...pill('Study'), counts: 'pages' })
    const now = after(world, tickLine(world, { line: linesOf(world.rows, TODAY)[0]!, day: TODAY, done: true }))
    expect(amountOn(now.rows, 'pages', TODAY)).toBe(20)
  })

  test('count in the plan ring and in the score', () => {
    const world = tick(withHabits(planned('09:00', { title: 'Gym' }), pill('Vitamin D')), 'Vitamin D')
    expect(ringsOf(world.rows, TODAY)[0]).toMatchObject({ key: 'plan', have: 1, of: 2 })
    expect(scoreOf(world.rows, TODAY)).toBe(50)
  })

  test('are what comes next, and take five minutes', () => {
    expect(next(morning('07:00'))).toEqual(['next', 'Vitamin D'])
    expect(next(morning('07:34'))).toEqual(['now', 'Vitamin D'])
    expect(next(morning('07:35'))).toEqual(['anytime', 'Read'])
  })

  test('take five minutes when a free time is looked for', () => {
    const world = withHabits(planned('06:00'), pill('Vitamin D', h(12)))
    const window = { window_from: h(12), window_to: h(18) }
    expect(freeStart(world, TODAY, { id: '', length_min: 60 }, window)).toBe(h(12, 5))
    expect(freeStart(tick(world, 'Vitamin D'), TODAY, { id: '', length_min: 60 }, window)).toBe(h(12))
  })
})

describe('moving a line around habits', () => {
  const world = withHabits(planned('06:00', { title: 'Tea', start_min: h(7) }, { title: 'Gym' }), pill('Vitamin D'), { name: 'Stretch', at_min: h(7, 30) })
  const drop = (title: string, before: string | null) =>
    list(after(world, moveItem(world, { id: idOf(world, title), to: { group: 'morning', before } })))

  test('it can be dropped before and after them', () => {
    expect(drop('Gym', habitId(world, 'Vitamin D'))).toEqual(['07:00 Tea', '07:15 Gym', '07:30 Vitamin D', '07:30 Stretch'])
    expect(drop('Gym', null)).toEqual(['07:00 Tea', '07:30 Vitamin D', '07:30 Stretch', '07:45 Gym'])
    expect(drop('Tea', null)).toEqual(['07:30 Vitamin D', '07:30 Stretch', '07:45 Tea', 'Gym'])
  })

  test('between two at the same time it goes behind both, because habits come first', () => {
    expect(drop('Gym', habitId(world, 'Stretch'))).toEqual(['07:00 Tea', '07:30 Vitamin D', '07:30 Stretch', '07:30 Gym'])
  })

  test('the keys go past them, and a habit itself does not move', () => {
    expect(placeBeside(world, idOf(world, 'Tea'), 1)).toEqual({ group: 'morning', before: habitId(world, 'Stretch') })
    expect(placeBeside(world, habitId(world, 'Vitamin D'), 1)).toBeNull()
    expect(moveItem(world, { id: habitId(world, 'Vitamin D'), to: { group: 'evening', before: null } })).toEqual([])
  })
})
