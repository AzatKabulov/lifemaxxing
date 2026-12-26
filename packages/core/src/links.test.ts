import { describe, expect, test } from 'vitest'
import { addItem, changeItem, finishItem, removeItem, reopenItem, type ItemFields } from './actions.ts'
import { apply, undo, type World } from './changes.ts'
import { addHabit, changeHabit, removeHabit, tickHabit, type NewHabit } from './habit-actions.ts'
import { habitDay, habitsForLines } from './habits.ts'
import { addTask, suggestionsOf, usualOf } from './known.ts'
import { linesOf } from './lines.ts'
import { amountOn } from './logged.ts'
import { after, startedWorld } from './testing.ts'

// A habit and a line with its name are one thing: ticking one ticks the other.
const YESTERDAY = '2027-03-09'
const TODAY = '2027-03-10'
const TOMORROW = '2027-03-11'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

const plan = (world: World, title: string, fields: ItemFields = {}) =>
  after(world, addItem(world, { title, day: TODAY, ...usualOf(world.rows, title), ...fields }))
const habit = (world: World, name: string, fields: Partial<NewHabit> = {}) => after(world, addHabit(world, { name, day: '2027-03-01', ...fields }))
const item = (world: World, title: string) => [...world.rows.items.values()].findLast((one) => one.title === title)!
const theHabit = (world: World, name = 'Gym') => [...world.rows.habits.values()].findLast((one) => one.name === name)!
const finish = (world: World, title = 'Gym') => after(world, finishItem(world, { id: item(world, title).id }))
const reopen = (world: World, title = 'Gym') => after(world, reopenItem(world, { id: item(world, title).id }))
const change = (world: World, title: string, fields: ItemFields) => after(world, changeItem(world, { id: item(world, title).id, ...fields }))
const tick = (world: World, done = true, name = 'Gym') => after(world, tickHabit(world, { id: theHabit(world, name).id, done }))
const isDone = (world: World, day = TODAY, name = 'Gym') => habitDay(world.rows, theHabit(world, name), day).done
const minutes = (world: World, day = TODAY) => amountOn(world.rows, 'workout_min', day)
const list = (world: World, day = TODAY) => linesOf(world.rows, day).map(({ title, status }) => title + (status === 'done' ? ' *' : ''))
const rename = (world: World, from: string, name: string) => after(world, changeHabit(world, { id: theHabit(world, from).id, name }))
/** The name of the habit that a line belongs to. */
const owner = (world: World, title: string) => world.rows.habits.get(item(world, title).habit_id ?? '')?.name ?? null
/** All that can be seen: what was taken back is only hidden. */
const seen = ({ rows }: World) => [
  ...rows.metrics.values(),
  ...[rows.items, rows.habits, rows.logs].flatMap((table) => [...table.values()].filter((row) => !row.deleted_at)),
]

/** The habit "Gym", 3 times a week, and the line "Gym, 14:00, 60 min". */
const both = () => plan(habit(startedWorld(), 'Gym', { times_per_week: 3 }), 'Gym', { start_min: h(14) })

describe('a line with the name of a habit', () => {
  test('ticks the habit and counts its minutes, and takes both back', () => {
    const done = finish(both())
    expect([isDone(done), minutes(done)]).toEqual([true, 60])
    const again = reopen(done)
    expect([isDone(again), minutes(again)]).toEqual([false, null])
    expect(isDone(finish(again))).toBe(true)
  })

  test('is ticked by the habit, and opened again by it', () => {
    const done = tick(both())
    expect(list(done)).toEqual(['Gym *'])
    expect([isDone(done), minutes(done)]).toEqual([true, 60])
    const again = tick(done, false)
    expect(list(again)).toEqual(['Gym'])
    expect([isDone(again), minutes(again)]).toEqual([false, null])
  })

  test('never hides the tick of the habit, and the other way round', () => {
    const own = tick(habit(startedWorld(), 'Gym'))
    const line = finish(plan(own, 'Gym'))
    expect(isDone(reopen(line))).toBe(true)
    const removed = after(line, removeItem(line, { id: item(line, 'Gym').id }))
    expect(isDone(removed)).toBe(true)
    // Taken back at the habit, nothing of it is left.
    const none = tick(line, false)
    expect([isDone(none), list(none)]).toEqual([false, ['Gym']])
  })

  test('of two on a day, the habit ticks the first and opens both', () => {
    const two = plan(both(), 'Gym', { start_min: h(8) })
    expect(linesOf(tick(two).rows, TODAY).map(({ start_min, status }) => [start_min, status])).toEqual([[h(8), 'done'], [h(14), 'open']])
    const all = [...two.rows.items.keys()].reduce((world, id) => after(world, finishItem(world, { id })), two)
    expect(list(tick(all, false))).toEqual(['Gym', 'Gym'])
  })

  test('stays open when the habit has its tick already', () => {
    const world = plan(tick(habit(startedWorld(), 'Gym')), 'Gym')
    expect(tickHabit(world, { id: theHabit(world).id, done: true })).toEqual([])
  })

  test('takes its tick along to another day, and removing it takes the tick away', () => {
    const moved = change(finish(both()), 'Gym', { day: YESTERDAY })
    expect([isDone(moved), isDone(moved, YESTERDAY)]).toEqual([false, true])
    const removed = after(moved, removeItem(moved, { id: item(moved, 'Gym').id }))
    expect(isDone(removed, YESTERDAY)).toBe(false)
  })

  test('stands for the habit in the list, only on its own day', () => {
    const daily = habit(startedWorld(), 'Gym', { at_min: h(18) })
    expect(list(daily)).toEqual(['Gym'])
    const world = plan(daily, 'Gym')
    expect(linesOf(world.rows, TODAY)).toMatchObject([{ id: item(world, 'Gym').id, habits: [] }])
    expect(linesOf(world.rows, TOMORROW)).toMatchObject([{ item: null, habits: [{ name: 'Gym' }] }])
    const removed = after(world, removeItem(world, { id: item(world, 'Gym').id }))
    expect(linesOf(removed.rows, TODAY)).toMatchObject([{ item: null }])
  })

  test('counts for the habit only on the days when it lives', () => {
    const world = habit(startedWorld(), 'Gym', { day: TODAY })
    const early = finish(plan(world, 'Gym', { day: YESTERDAY }))
    expect(amountOn(early.rows, early.rows.metrics.get(theHabit(early).metric_id)!, YESTERDAY)).toBeNull()
    expect(isDone(change(early, 'Gym', { day: TODAY }))).toBe(true)
  })

  test('one Undo takes all of it back', () => {
    const world = both()
    const step = tickHabit(world, { id: theHabit(world).id, done: true })
    const back = after(after(world, step), undo({ ...world, rows: apply(world.rows, step) }, step))
    expect([isDone(back), minutes(back), list(back)]).toEqual([false, null, ['Gym']])
  })
})

describe('which habit belongs to a line', () => {
  test('is found by its name, however it is written', () => {
    const world = habit(startedWorld(), 'Gym')
    expect(usualOf(world.rows, 'gym').habit_id).toBe(theHabit(world).id)
    expect(usualOf(world.rows, 'Gym bag').habit_id).toBeNull()
    expect(item(after(world, addTask(world, { title: 'gym' })), 'gym').habit_id).toBe(theHabit(world).id)
    expect(suggestionsOf(world, TODAY)[0]).toMatchObject({ title: 'Gym', habit_id: theHabit(world).id })
  })

  test('is not suggested when it stands in the list with others', () => {
    const at = { card: 'supplements', at_min: h(8) } as const
    const world = habit(habit(startedWorld(), 'Gym', at), 'Walk', at)
    expect(suggestionsOf(world, TODAY).map(({ title }) => title)).toEqual(['Deep work', 'Read 20 pages'])
  })

  test('is only one with a tick of its own that is still there', () => {
    const counts = habit(startedWorld(), 'Gym', { counts: 'workout_min' })
    expect(usualOf(counts.rows, 'Gym').habit_id).toBeNull()
    const quit = habit(startedWorld(), 'Gym', { kind: 'quit' })
    expect(usualOf(quit.rows, 'Gym').habit_id).toBeNull()
    const world = habit(startedWorld(), 'Gym')
    const ended = after(world, removeHabit(world, { id: theHabit(world).id }))
    expect(usualOf(ended.rows, 'Gym').habit_id).toBeNull()
  })

  test('can be any with a tick of its own on that day', () => {
    let world = habit(startedWorld(), 'Read', { counts: 'pages' })
    world = habit(habit(habit(world, 'Sugar-free', { kind: 'quit' }), 'Stretch'), 'Later', { day: TOMORROW })
    const names = (day: string) => habitsForLines(world.rows, day).map(({ name }) => name)
    expect([names(TODAY), names(TOMORROW)]).toEqual([['Stretch'], ['Stretch', 'Later']])
  })

  test('stays the one that was chosen the last time', () => {
    const world = plan(habit(startedWorld(), 'Move'), 'Morning run')
    const chosen = change(world, 'Morning run', { habit_id: theHabit(world, 'Move').id })
    expect(usualOf(chosen.rows, 'morning run').habit_id).toBe(theHabit(world, 'Move').id)
    const ended = after(chosen, removeHabit(chosen, { id: theHabit(world, 'Move').id }))
    expect(usualOf(ended.rows, 'morning run').habit_id).toBeNull()
  })

  test('can be changed on a line that is done', () => {
    const world = finish(plan(habit(startedWorld(), 'Move'), 'Tennis'), 'Tennis')
    const linked = change(world, 'Tennis', { habit_id: theHabit(world, 'Move').id })
    expect(isDone(linked, TODAY, 'Move')).toBe(true)
    expect(isDone(change(linked, 'Tennis', { habit_id: null }), TODAY, 'Move')).toBe(false)
    const other = habit(linked, 'Sport')
    const moved = change(other, 'Tennis', { habit_id: theHabit(other, 'Sport').id })
    expect([isDone(moved, TODAY, 'Move'), isDone(moved, TODAY, 'Sport')]).toEqual([false, true])
  })

  test('a new habit takes the lines with its name, from its first day on', () => {
    let world = startedWorld()
    for (const day of [YESTERDAY, TODAY, TOMORROW]) world = plan(world, 'Gym', { day })
    world = after(world, addTask(world, { title: 'gym' }))
    world = plan(after(world, finishItem(world, { id: linesOf(world.rows, TODAY)[0]!.id })), 'Yoga')
    world = habit(world, 'GYM', { day: TODAY })
    const { id } = theHabit(world, 'GYM')
    expect([...world.rows.items.values()].map((one) => [one.title, one.day, one.habit_id === id])).toEqual([
      ['Gym', YESTERDAY, false],
      ['Gym', TODAY, true],
      ['Gym', TOMORROW, true],
      ['gym', null, true],
      ['Yoga', TODAY, false],
    ])
    expect(isDone(world, TODAY, 'GYM')).toBe(true)
  })

  test('it takes them from a habit that has ended, but not from one that is there', () => {
    const world = both()
    const first = theHabit(world).id
    const second = habit(world, 'Gym')
    expect(item(second, 'Gym').habit_id).toBe(first)
    const ended = habit(after(world, removeHabit(world, { id: first })), 'Gym')
    expect(item(ended, 'Gym').habit_id).toBe(theHabit(ended).id)
    expect(theHabit(ended).id).not.toBe(first)
  })

  test('one that counts something takes none, because the metric already does it', () => {
    const world = habit(plan(startedWorld(), 'Gym'), 'Gym', { counts: 'workout_min' })
    expect(item(world, 'Gym').habit_id).toBeNull()
    expect(isDone(finish(world))).toBe(true)
  })

  test('nor does it tick one that counts something from that day on', () => {
    const world = both()
    const counting = after(world, changeHabit(world, { id: theHabit(world).id, counts: 'workout_min', day: TODAY }))
    const done = finish(counting)
    expect([...done.rows.logs.values()].filter((log) => !log.deleted_at)).toHaveLength(1)
    expect(tickHabit(counting, { id: theHabit(world).id, done: true })).toHaveLength(1)
  })

  test('but on the days before it still does', () => {
    const world = plan(both(), 'Gym', { day: YESTERDAY })
    const counting = after(world, changeHabit(world, { id: theHabit(world).id, counts: 'pages', day: TODAY }))
    const done = finish(counting)
    expect([isDone(done, YESTERDAY), amountOn(done.rows, 'pages', YESTERDAY)]).toEqual([true, null])
    const back = after(counting, changeHabit(counting, { id: theHabit(world).id, counts: null, day: TOMORROW }))
    const today = [...back.rows.items.values()].find((one) => one.day === TODAY)!
    expect(isDone(after(back, finishItem(back, { id: today.id })))).toBe(false)
  })
})

describe('a habit that gets its name later', () => {
  test('takes the lines with that name, so one ticks the other', () => {
    const half = habit(plan(startedWorld(), 'Gym'), 'Gy')
    expect(owner(half, 'Gym')).toBeNull()
    const world = rename(half, 'Gy', 'gym')
    expect(isDone(finish(world), TODAY, 'gym')).toBe(true)
    expect(list(tick(world, true, 'gym'))).toEqual(['Gym *'])
  })

  test('stands in the list only once, also with a time', () => {
    const two = habit(plan(startedWorld(), 'Gym', { start_min: h(14) }), 'Workout', { at_min: h(18) })
    expect(list(two)).toEqual(['Gym', 'Workout'])
    const world = rename(two, 'Workout', 'Gym')
    expect([list(world), list(world, TOMORROW)]).toEqual([['Gym'], ['Gym']])
  })

  test('takes what waits without a day and what is done, but nothing from before it began', () => {
    let world = startedWorld()
    for (const day of [YESTERDAY, TODAY, TOMORROW]) world = plan(world, 'Gym', { day })
    world = after(world, addTask(world, { title: 'Gym' }))
    for (const { id, day } of world.rows.items.values()) if (day && day < TOMORROW) world = after(world, finishItem(world, { id }))
    world = rename(habit(world, 'Workout', { day: TODAY }), 'Workout', 'Gym')
    const { id } = theHabit(world)
    expect([...world.rows.items.values()].map((one) => [one.day, one.habit_id === id])).toEqual([
      [YESTERDAY, false],
      [TODAY, true],
      [TOMORROW, true],
      [null, true],
    ])
    const { metric_id } = theHabit(world)
    expect([...world.rows.logs.values()].filter((log) => log.metric_id === metric_id).map(({ day }) => day)).toEqual([TODAY])
  })

  test('keeps the lines with its old name, and their ticks', () => {
    const old = finish(plan(plan(habit(startedWorld(), 'Workout'), 'Workout', { day: YESTERDAY }), 'Gym'), 'Workout')
    const world = rename(old, 'Workout', 'Gym')
    expect([owner(world, 'Workout'), owner(world, 'Gym')]).toEqual(['Gym', 'Gym'])
    expect([isDone(world, YESTERDAY), isDone(world)]).toEqual([true, false])
    expect(isDone(reopen(world, 'Workout'), YESTERDAY)).toBe(false)
  })

  test('takes no line from another habit that is there', () => {
    const two = habit(finish(both()), 'Workout')
    const [first, second] = [theHabit(two).id, theHabit(two, 'Workout').id]
    const world = rename(two, 'Workout', 'Gym')
    expect(item(world, 'Gym').habit_id).toBe(first)
    const ticked = (id: string) => habitDay(world.rows, world.rows.habits.get(id)!, TODAY).done
    expect([ticked(first), ticked(second)]).toEqual([true, false])
  })

  test('of two that get the same name, the first one has the line', () => {
    const two = habit(habit(plan(startedWorld(), 'Gym'), 'Workout'), 'Sport')
    const [first, second] = [theHabit(two, 'Workout').id, theHabit(two, 'Sport').id]
    expect(item(rename(rename(two, 'Workout', 'Gym'), 'Sport', 'Gym'), 'Gym').habit_id).toBe(first)
    expect(item(rename(rename(two, 'Sport', 'Gym'), 'Workout', 'Gym'), 'Gym').habit_id).toBe(second)
  })

  test.each([
    ['renamed', (world: World) => rename(world, 'Workout', 'Gym')],
    ['new', (world: World) => habit(world, 'Gym')],
  ])('leaves a habit that has ended its old ticks (%s)', (_, make) => {
    const old = plan(finish(plan(habit(startedWorld(), 'Gym'), 'Gym', { day: YESTERDAY })), 'Gym')
    const first = theHabit(old).id
    const world = make(habit(after(old, removeHabit(old, { id: first })), 'Workout'))
    const lines = [...world.rows.items.values()].map(({ day, habit_id }) => [day, habit_id === first])
    // It is over since today, so today's line is free.
    expect(lines).toEqual([[YESTERDAY, true], [TODAY, false]])
    expect(owner(world, 'Gym')).toBe('Gym')
    expect(habitDay(world.rows, world.rows.habits.get(first)!, YESTERDAY).done).toBe(true)
  })

  test('and its old one back has the same lines and ticks as before, and none twice', () => {
    const old = finish(plan(habit(plan(startedWorld(), 'Gym', { start_min: h(14) }), 'Workout', { at_min: h(18) }), 'Workout', { day: YESTERDAY }), 'Workout')
    const world = rename(rename(old, 'Workout', 'Gym'), 'Gym', 'Workout')
    expect(isDone(world, YESTERDAY, 'Workout')).toBe(true)
    // What it took in between stays with it, like every line of an old name.
    expect([owner(world, 'Workout'), owner(world, 'Gym')]).toEqual(['Workout', 'Workout'])
    expect([list(world, YESTERDAY), list(world)]).toEqual([['Workout *'], ['Gym']])
    expect(isDone(finish(world), TODAY, 'Workout')).toBe(true)
  })

  test('gives everything back with one Undo', () => {
    let old = finish(plan(habit(startedWorld(), 'Workout', { at_min: h(18) }), 'Gym'))
    old = after(old, addTask(old, { title: 'gym' }))
    const step = changeHabit(old, { id: theHabit(old, 'Workout').id, name: 'Gym' })
    const world = after(old, step)
    expect(isDone(world)).toBe(true)
    expect(seen(after(world, undo(world, step)))).toEqual(seen(old))
  })

  test('takes no line again that was taken off it, whatever else is changed', () => {
    const world = change(both(), 'Gym', { habit_id: null })
    for (const fields of [{ name: 'GYM' }, { name: 'Gym', icon: 'dumbbell' }, { at_min: h(9) }])
      expect(item(after(world, changeHabit(world, { id: theHabit(world).id, ...fields })), 'Gym').habit_id).toBeNull()
  })

  test.each([
    ['begins earlier', { day: TOMORROW }, { start_day: TODAY }],
    ['gets a tick of its own', { counts: 'pages' }, { counts: null }],
  ] as const)('takes them too when it %s', (_, before, fields) => {
    const world = habit(plan(startedWorld(), 'Gym'), 'Gym', before)
    expect(owner(world, 'Gym')).toBeNull()
    expect(owner(after(world, changeHabit(world, { id: theHabit(world).id, day: TODAY, ...fields })), 'Gym')).toBe('Gym')
  })
})
