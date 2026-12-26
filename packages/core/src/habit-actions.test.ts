import { describe, expect, test } from 'vitest'
import { logMetric } from './actions.ts'
import { undo, type Change, type World } from './changes.ts'
import { setGoal } from './goals.ts'
import { addHabit, changeHabit, removeHabit, slip, tickHabit, type HabitFields } from './habit-actions.ts'
import { countsOf, habitOn, habitsOf, pastRulesOf, quitOn, type Habit } from './habits.ts'
import { amountOn, logsOn, targetOn } from './logged.ts'
import { findArea, findMetric, type MetricKey } from './start.ts'
import { after, startedWorld } from './testing.ts'
import { addDays, type Day } from './time.ts'

const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'
const MONDAY = '2027-03-08'
const TOMORROW = '2027-03-11'

const theOne = (world: World) => [...world.rows.habits.values()].at(-1)!
const withHabit = (fields: Partial<Parameters<typeof addHabit>[1]> = {}, world = startedWorld()) =>
  after(world, addHabit(world, { name: 'Stretch', ...fields }))
const change = (world: World, fields: HabitFields & { day?: Day }) => after(world, changeHabit(world, { id: theOne(world).id, ...fields }))
const remove = (world: World, day?: Day) => after(world, removeHabit(world, { id: theOne(world).id, ...(day && { day }) }))
const tick = (world: World, day: Day = TODAY, done = true) => after(world, tickHabit(world, { id: theOne(world).id, day, done }))
const untick = (world: World, day: Day = TODAY) => tick(world, day, false)
const slipped = (world: World, day: Day = TODAY, now = true) => after(world, slip(world, { id: theOne(world).id, day, slipped: now }))
const log = (world: World, metric: MetricKey, value: number, day: Day = TODAY) => after(world, logMetric(world, { metric, value, day }))
const on = (world: World, day: Day = TODAY) => habitOn(world.rows, theOne(world), day, TODAY)
const shows = (world: World, day: Day) => habitsOf(world.rows, day).map(({ name }) => name)
const undone = (world: World, changes: Change[]) => {
  const next = after(world, changes)
  return after(next, undo(next, changes))
}
const tables = (changes: Change[]) => changes.map(({ op, table }) => `${op} ${table}`)
const quit = (world: World) => quitOn(world.rows, theOne(world), TODAY)
const now = (world: World, day: Day): World => ({ ...world, now: new Date(`${day}T09:00:00Z`) })
const when = (world: World) => {
  const { weekdays, times_per_week, at_min } = theOne(world)
  return [weekdays, times_per_week, at_min]
}

describe('adding a habit', () => {
  test('gives it a tick of its own, and the metric comes first', () => {
    const world = startedWorld()
    const changes = addHabit(world, { name: 'Stretch' })
    expect(tables(changes)).toEqual(['add metrics', 'add habits'])
    const { rows } = after(world, changes)
    const habit = [...rows.habits.values()][0]!
    expect(habit).toMatchObject({ name: 'Stretch', kind: 'build', card: null, start_day: TODAY, end_day: null, amount: null, sort: 1, look: {} })
    expect(rows.metrics.get(habit.metric_id)).toMatchObject({ key: `habit:${habit.id}`, name: 'Stretch', unit: '', adds: 'check' })
    expect(countsOf(rows, habit)).toBeNull()
  })

  test('can count something that is there, with the goal of that', () => {
    const world = startedWorld()
    const changes = addHabit(world, { name: 'Read', counts: 'pages' })
    expect(tables(changes)).toEqual(['add habits'])
    expect(on(after(world, changes))).toMatchObject({ of: 20, unit: 'pages', own: false })
    expect(theOne(after(world, changes)).amount).toBeNull()
  })

  test.each<[MetricKey, number]>([
    ['workout_min', 30],
    ['focus_min', 60],
    ['calm_min', 10],
  ])('gives %s its first goal', (counts, goal) => {
    const world = startedWorld()
    const changes = addHabit(world, { name: 'One', counts, day: MONDAY })
    expect(changes.at(-1)).toMatchObject({ op: 'add', table: 'habits' })
    const next = after(world, changes)
    expect([MONDAY, TODAY].map((day) => on(next, day).of)).toEqual([goal, goal])
    expect(targetOn(undone(world, changes).rows, counts, TODAY)).toBeUndefined()
  })

  test('leaves a goal that is there alone', () => {
    const world = startedWorld()
    const own = after(world, setGoal(world, { metric: 'calm_min', value: 25, day: MONDAY }))
    expect(on(withHabit({ counts: 'calm_min' }, own)).of).toBe(25)
  })

  test('never counts a mood', () => {
    expect(on(withHabit({ counts: 'mood' }))).toMatchObject({ own: true, unit: '' })
  })

  test('begins on the day that is open', () => {
    const world = withHabit({ day: MONDAY })
    expect([addDays(MONDAY, -1), MONDAY, TODAY].map((day) => shows(world, day).length)).toEqual([0, 1, 1])
    expect(theOne(withHabit({ day: TODAY, start_day: '2027-02-01' })).start_day).toBe('2027-02-01')
    expect(theOne(withHabit({ start_day: 'soon' })).start_day).toBe(TODAY)
  })

  test('puts it after all others', () => {
    const three = withHabit({ name: 'Three' }, withHabit({ name: 'Two' }, withHabit({ name: 'One' })))
    expect(shows(three, TODAY)).toEqual(['One', 'Two', 'Three'])
    expect(theOne(withHabit({ name: 'Four' }, remove(three))).sort).toBe(3)
  })

  test('needs a name, and everything is made to fit', () => {
    const world = startedWorld()
    expect(addHabit(world, { name: ' \n ' })).toEqual([])
    const { name, dose, icon } = theOne(withHabit({ name: ` Vitamin \n D ${'x'.repeat(200)}`, dose: ` 1000 IU ${'x'.repeat(99)}`, icon: 'x'.repeat(99) }))
    expect([name.length, dose?.length, icon.length]).toEqual([120, 60, 40])
    expect(name.startsWith('Vitamin D x')).toBe(true)
    expect(theOne(withHabit({ dose: '  ' })).dose).toBeNull()
  })

  test('takes the life area from its card, unless one is given', () => {
    const world = startedWorld()
    const area = (fields: HabitFields & { kind?: Habit['kind'] }) => world.rows.areas.get(theOne(withHabit(fields, world)).area_id ?? '')?.key
    const joy = findArea(world.rows, 'joy')!.id
    expect(area({})).toBeUndefined()
    expect((['supplements', 'food', 'sleep', 'move', 'people', 'calm'] as const).map((card) => area({ card }))).toEqual([
      'body',
      'body',
      'body',
      'body',
      'love',
      'mind',
    ])
    expect(area({ kind: 'quit' })).toBe('body')
    expect(area({ card: 'people', area_id: joy })).toBe('joy')
    expect(area({ card: 'people', area_id: null })).toBeUndefined()
    expect(area({ area_id: 'gone' })).toBeUndefined()
  })

  test('keeps only a shape and a color that there is', () => {
    expect(theOne(withHabit({ look: { shape: 'softgel', color: 'yellow' } })).look).toEqual({ shape: 'softgel', color: 'yellow' })
    expect(theOne(withHabit({ look: { shape: 'cube', color: 'pink', past: [1] } as object })).look).toEqual({ color: 'pink' })
  })

  test('to quit something has only a name and a day', () => {
    const world = withHabit({ kind: 'quit', start_day: '2027-02-04', counts: 'pages', card: 'food', weekdays: [1], at_min: 60, dose: 'x' })
    expect(theOne(world)).toMatchObject({ kind: 'quit', card: null, weekdays: null, times_per_week: null, at_min: null, dose: null, start_day: '2027-02-04' })
    expect(countsOf(world.rows, theOne(world))).toBeNull()
    expect(quitOn(world.rows, theOne(world), TODAY).days).toBe(34)
    expect(theOne(withHabit({ kind: 'quit', start_day: '2027-05-01' })).start_day).toBe(TODAY)
  })
})

describe('the days of a habit', () => {
  test.each<[string, HabitFields, ReturnType<typeof when>]>([
    ['some days', { weekdays: [5, 1, 1, 3] }, [[1, 3, 5], null, null]],
    ['all days are every day', { weekdays: [1, 2, 3, 4, 5, 6, 7] }, [null, null, null]],
    ['no days are every day', { weekdays: [] }, [null, null, null]],
    ['days that there are not', { weekdays: [0, 9, 2.5, 2] as never }, [[2], null, null]],
    ['a time', { at_min: 450 }, [null, null, 450]],
    ['a time past midnight', { at_min: 1500.4 }, [null, null, 60]],
    ['no time at all', { at_min: Number.NaN }, [null, null, null]],
    ['a time on some days', { at_min: 450, weekdays: [2] }, [[2], null, 450]],
    ['times a week', { times_per_week: 3 }, [null, 3, null]],
    ['once a week', { times_per_week: 1 }, [null, 1, null]],
    ['too many times', { times_per_week: 12 }, [null, 7, null]],
    ['not once', { times_per_week: 0 }, [null, null, null]],
    ['times a week stand alone', { times_per_week: 3, weekdays: [1], at_min: 450 }, [null, 3, null]],
  ])('%s', (_, fields, wanted) => {
    expect(when(withHabit(fields))).toEqual(wanted)
    expect(when(change(withHabit(), fields))).toEqual(wanted)
  })

  test('what was said last counts', () => {
    const three = withHabit({ times_per_week: 3 })
    expect(when(change(three, { weekdays: [1] }))).toEqual([[1], null, null])
    expect(when(change(three, { weekdays: [1, 2, 3, 4, 5, 6, 7] }))).toEqual([null, null, null])
    expect(when(change(three, { at_min: 450 }))).toEqual([null, null, 450])
    expect(when(change(three, { weekdays: null, at_min: null }))).toEqual([null, 3, null])
    expect(when(change(three, { times_per_week: null }))).toEqual([null, null, null])
    expect(when(change(withHabit({ weekdays: [1], at_min: 450 }), { times_per_week: 2 }))).toEqual([null, 2, null])
  })
})

describe('changing a habit', () => {
  test('changes only what is given', () => {
    const world = withHabit({ card: 'supplements', name: 'Vitamin D', dose: '1000 IU', look: { shape: 'softgel', color: 'yellow' } })
    const { id } = theOne(world)
    expect(changeHabit(world, { id })).toEqual([])
    expect(changeHabit(world, { id, name: 'Vitamin D', dose: '1000 IU' })).toEqual([])
    expect(changeHabit(world, { id, look: { color: 'pink' } })).toMatchObject([
      { op: 'set', table: 'habits', after: { look: { shape: 'softgel', color: 'pink' } } },
    ])
    expect(changeHabit(world, { id: 'gone', name: 'x' })).toEqual([])
    expect(changeHabit(remove(world), { id, name: 'x' })).toEqual([])
  })

  test('gives its metric the new name too, and an empty name changes nothing', () => {
    const world = change(withHabit(), { name: 'Yoga' })
    expect(world.rows.metrics.get(theOne(world).metric_id)?.name).toBe('Yoga')
    expect(changeHabit(world, { id: theOne(world).id, name: ' ' })).toEqual([])
    const reads = change(withHabit({ counts: 'pages' }), { name: 'Books' })
    expect(findMetric(reads.rows, 'pages')?.name).toBe('Pages')
  })

  test('moves the first day of something to quit, but never past the open day', () => {
    const world = withHabit({ kind: 'quit' })
    expect(theOne(change(world, { start_day: '2027-02-01' })).start_day).toBe('2027-02-01')
    expect(theOne(change(world, { start_day: TOMORROW })).start_day).toBe(TODAY)
    expect(theOne(change(remove(withHabit({ kind: 'quit', start_day: MONDAY })), { start_day: TODAY })).start_day).toBe(YESTERDAY)
  })
})

describe('a new rule', () => {
  /** Ticked on Monday and Tuesday. */
  const two = tick(tick(withHabit({ name: 'Read', day: MONDAY }), MONDAY), YESTERDAY)

  test('about what is counted begins on the open day, and the past keeps its ticks', () => {
    const world = change(two, { counts: 'pages' })
    expect([MONDAY, YESTERDAY, TODAY].map((day) => on(world, day))).toMatchObject([
      { own: true, done: true, streak: 1 },
      { own: true, done: true, streak: 2 },
      { own: false, done: false, of: 20, streak: 2 },
    ])
    expect(on(log(world, 'pages', 20))).toMatchObject({ done: true, streak: 3 })
  })

  test('taken back on the same day leaves nothing behind', () => {
    const ticked = tick(two)
    const back = change(change(ticked, { counts: 'pages' }), { counts: null })
    expect(theOne(back)).toEqual(theOne(ticked))
    expect(on(back)).toMatchObject({ own: true, done: true, streak: 3 })
  })

  test('about the days does not break an old streak', () => {
    const world = tick(tick(withHabit({ weekdays: [1, 3], day: '2027-03-03' }), '2027-03-03'), MONDAY)
    expect(on(world).streak).toBe(2)
    const daily = change(world, { weekdays: null })
    expect(on(daily).streak).toBe(2)
    expect(on(daily, YESTERDAY)).toMatchObject({ due: false })
    expect(on(change(world, { times_per_week: 1 }), MONDAY)).toMatchObject({ week: null, streak: 2 })
  })

  test('on a past day counts from that day on', () => {
    const world = change(two, { counts: 'pages', day: YESTERDAY })
    expect([MONDAY, YESTERDAY, TODAY].map((day) => on(world, day).own)).toEqual([true, false, false])
    const earlier = change(change(two, { counts: 'pages' }), { counts: 'calm_min', day: YESTERDAY })
    expect([MONDAY, YESTERDAY, TODAY].map((day) => on(earlier, day).of)).toEqual([1, 10, 10])
    expect(pastRulesOf(theOne(earlier))).toHaveLength(1)
  })

  test('from the first day on is simply the rule', () => {
    expect(pastRulesOf(theOne(change(two, { counts: 'pages', day: MONDAY })))).toEqual([])
    expect(pastRulesOf(theOne(change(withHabit(), { counts: 'pages' })))).toEqual([])
  })

  test('several of them are kept one after the other', () => {
    const world = change(now(change(two, { counts: 'pages' }), '2027-03-12'), { counts: 'steps' })
    expect([YESTERDAY, TODAY, TOMORROW, '2027-03-12'].map((day) => on(world, day).of)).toEqual([1, 20, 20, 8000])
    expect(pastRulesOf(theOne(world)).map(({ until }) => until)).toEqual([TODAY, '2027-03-12'])
  })

  test('stays when the look of a supplement changes', () => {
    const world = change(change(two, { counts: 'pages' }), { look: { shape: 'powder' } })
    expect(theOne(world).look).toMatchObject({ shape: 'powder', past: [{ until: TODAY }] })
  })

  test('gives a first goal from its first day on', () => {
    const world = change(two, { counts: 'calm_min' })
    expect([YESTERDAY, TODAY].map((day) => targetOn(world.rows, 'calm_min', day)?.value)).toEqual([undefined, 10])
  })
})

describe('removing a habit', () => {
  test('ends it on the open day, and the days before keep it', () => {
    const world = remove(tick(withHabit({ day: MONDAY }), MONDAY))
    expect([MONDAY, YESTERDAY, TODAY, TOMORROW].map((day) => shows(world, day).length)).toEqual([1, 1, 0, 0])
    expect(on(world, MONDAY).done).toBe(true)
    expect(removeHabit(world, { id: theOne(world).id })).toEqual([])
    expect(shows(remove(world, YESTERDAY), YESTERDAY)).toEqual([])
  })

  test('hides one that began on that day or later', () => {
    expect(theOne(remove(withHabit())).deleted_at).not.toBeNull()
    expect(theOne(remove(withHabit(), YESTERDAY)).deleted_at).not.toBeNull()
    expect(theOne(remove(withHabit({ day: YESTERDAY })))).toMatchObject({ deleted_at: null, end_day: TODAY })
  })
})

describe('ticking', () => {
  test('writes one log, whatever is clicked and how often', () => {
    const world = tick(withHabit())
    const { id, metric_id } = theOne(world)
    expect(on(world).done).toBe(true)
    expect(tickHabit(world, { id, done: true })).toEqual([])
    const again = tick(untick(world))
    expect(again.rows.logs.size).toBe(1)
    expect([...again.rows.logs.values()][0]).toMatchObject({ metric_id, day: TODAY, value: 1, source: 'tap', deleted_at: null })
    expect(on(untick(world)).done).toBe(false)
    expect(tickHabit(untick(world), { id, done: false })).toEqual([])
  })

  test('on two laptops makes no double', () => {
    const world = withHabit()
    const { id } = theOne(world)
    const both = after(after(world, tickHabit(world, { id, done: true })), tickHabit(world, { id, done: true }))
    expect(both.rows.logs.size).toBe(1)
  })

  test('of something that is added up logs what is still missing', () => {
    const world = tick(log(withHabit({ counts: 'pages' }), 'pages', 12))
    expect(logsOn(world.rows, 'pages', TODAY).map(({ value }) => value)).toEqual([12, 8])
    expect(on(world)).toMatchObject({ done: true, have: 20 })
    expect(on(untick(world))).toMatchObject({ done: false, have: 12 })
  })

  test('again after the goal went up fills it up', () => {
    const world = tick(log(withHabit({ counts: 'pages' }), 'pages', 12))
    const higher = after(world, setGoal(world, { metric: 'pages', value: 30 }))
    expect(on(tick(higher))).toMatchObject({ done: true, have: 30 })
    expect(tick(higher).rows.logs.size).toBe(2)
    expect(on(untick(tick(higher)))).toMatchObject({ have: 12 })
  })

  test('fills it up when more was taken away than is there now', () => {
    const world = log(withHabit({ name: 'Read', counts: 'pages' }), 'pages', -8)
    expect(on(world)).toMatchObject({ have: 0, done: false })
    expect(on(tick(world))).toMatchObject({ have: 20, done: true })
    expect(on(untick(tick(world)))).toMatchObject({ have: 0, done: false })
  })

  test('that is not enough any more can not be taken back, because the circle is open already', () => {
    const world = tick(log(withHabit({ counts: 'pages' }), 'pages', 12))
    const higher = after(world, setGoal(world, { metric: 'pages', value: 30 }))
    expect(tickHabit(higher, { id: theOne(higher).id, done: false })).toEqual([])
  })

  test('of its own stays when it counts pages in between', () => {
    const own = tick(withHabit())
    const pages = tick(change(own, { counts: 'pages' }))
    expect(on(pages)).toMatchObject({ own: false, have: 20 })
    const back = change(pages, { counts: null })
    expect(on(back)).toMatchObject({ own: true, done: true })
    expect(amountOn(untick(back).rows, 'pages', TODAY)).toBe(20)
  })

  test('reaches the goal without crumbs', () => {
    const world = log(log(withHabit({ counts: 'pages' }), 'pages', 0.1), 'pages', 0.2)
    expect(on(tick(world))).toMatchObject({ done: true, have: 20 })
  })

  test('can not be taken back when other logs are enough', () => {
    const world = log(withHabit({ counts: 'pages' }), 'pages', 25)
    expect(tickHabit(world, { id: theOne(world).id, done: false })).toEqual([])
    const more = log(tick(log(withHabit({ counts: 'pages' }), 'pages', 12)), 'pages', 10)
    expect(tickHabit(more, { id: theOne(more).id, done: false })).toEqual([])
    expect(amountOn(more.rows, 'pages', TODAY)).toBe(30)
  })

  test('never makes up a night or steps', () => {
    for (const counts of ['sleep_min', 'steps'] as const) {
      const world = withHabit({ counts })
      expect(tickHabit(world, { id: theOne(world).id, done: true })).toEqual([])
    }
  })

  test('works for a past day, at the planned time or at noon', () => {
    const at = (fields: HabitFields) => [...tick(withHabit({ day: MONDAY, ...fields }), YESTERDAY).rows.logs.values()].map(({ day, at }) => [day, at])
    expect(at({})).toEqual([[YESTERDAY, '2027-03-09T12:00:00.000Z']])
    expect(at({ at_min: 450 })).toEqual([[YESTERDAY, '2027-03-09T07:30:00.000Z']])
  })

  test('does nothing on a day that has not come yet, or on which the habit does not live', () => {
    const world = withHabit()
    const { id } = theOne(world)
    expect([YESTERDAY, TOMORROW].map((day) => tickHabit(world, { id, day, done: true }))).toEqual([[], []])
    expect(tickHabit(remove(world), { id, done: true })).toEqual([])
    expect(tickHabit(world, { id: 'gone', done: true })).toEqual([])
  })

  test('counts on a day on which it is not due', () => {
    expect(on(tick(withHabit({ weekdays: [1] })))).toMatchObject({ due: false, done: true })
  })
})

describe('a slip', () => {
  const clean = withHabit({ kind: 'quit', start_day: '2027-02-04' })

  test('starts again from zero, and can be taken back', () => {
    expect(quit(slipped(clean))).toMatchObject({ days: 0, best: 33, slipped: true })
    expect(quit(slipped(slipped(clean), TODAY, false))).toMatchObject({ days: 34, slipped: false })
    expect(quit(slipped(clean, '2027-02-26'))).toMatchObject({ days: 12, best: 21 })
    expect(slip(clean, { id: theOne(clean).id, slipped: false })).toEqual([])
    const takenBack = slipped(slipped(clean), TODAY, false)
    const later = { ...takenBack, now: new Date(takenBack.now.getTime() + 1000) }
    expect(slip(later, { id: theOne(clean).id, slipped: false })).toEqual([])
  })

  test('is not a tick, and a tick is not a slip', () => {
    expect(tickHabit(clean, { id: theOne(clean).id, done: true })).toEqual([])
    const build = withHabit()
    expect(slip(build, { id: theOne(build).id, slipped: true })).toEqual([])
  })

  test('can not be ahead of time', () => {
    expect(slip(clean, { id: theOne(clean).id, day: TOMORROW, slipped: true })).toEqual([])
  })
})

describe('Undo', () => {
  const world = tick(log(withHabit({ counts: 'pages', day: MONDAY }), 'pages', 5))
  const { id } = theOne(world)
  const ways: [string, (now: World) => Change[]][] = [
    ['changing its name', (now) => changeHabit(now, { id, name: 'Books' })],
    ['changing its rule', (now) => changeHabit(now, { id, counts: 'calm_min', times_per_week: 3 })],
    ['ticking', (now) => tickHabit(now, { id, day: YESTERDAY, done: true })],
    ['taking a tick back', (now) => tickHabit(now, { id, done: false })],
    ['removing', (now) => removeHabit(now, { id })],
    ['removing on its first day', (now) => removeHabit(now, { id, day: MONDAY })],
  ]
  test.each(ways)('of %s brings back exactly what was there', (_, way) => {
    expect(way(world)).not.toEqual([])
    const back = undone(world, way(world))
    expect(back.rows.habits).toEqual(world.rows.habits)
    const days = [MONDAY, YESTERDAY, TODAY]
    expect(days.map((day) => on(back, day))).toEqual(days.map((day) => on(world, day)))
    expect(targetOn(back.rows, 'calm_min', TODAY)).toBeUndefined()
  })

  test('of adding hides it', () => {
    const start = startedWorld()
    expect(shows(undone(start, addHabit(start, { name: 'Stretch' })), TODAY)).toEqual([])
  })
})
