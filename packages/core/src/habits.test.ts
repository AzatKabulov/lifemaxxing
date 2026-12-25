import { describe, expect, test } from 'vitest'
import { logMetric, type NewLog } from './actions.ts'
import { add, set, type World } from './changes.ts'
import { setGoal } from './goals.ts'
import { countsOf, habitOn, habitsOf, pillOf, quitOn, type Habit } from './habits.ts'
import { findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'
import { addDays, type Day } from './time.ts'

// Wednesday. The week began on Monday, 8 March.
const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'
const MONDAY = '2027-03-08'
const LONG_AGO = '2027-01-01'

const ID = 'habit-1'
const OWN = 'metric-1'

/** A world with one habit that has a tick of its own, begun long ago. */
function withHabit(fields: Partial<Habit> = {}, world = startedWorld()): World {
  const habit = { id: ID, name: 'Stretch', metric_id: OWN, start_day: LONG_AGO, ...fields }
  return after(world, [add(world, 'metrics', { id: OWN, key: `habit:${ID}`, name: 'Stretch', adds: 'check' }), add(world, 'habits', habit)])
}
const counting = (metric: NewLog['metric'], fields: Partial<Habit> = {}) => {
  const world = startedWorld()
  return withHabit({ metric_id: findMetric(world.rows, metric)!.id, ...fields }, world)
}
const ticked = (world: World, ...days: Day[]) =>
  after(world, days.map((day) => add(world, 'logs', { metric_id: OWN, day, value: 1 })))
const count = (world: World, ...logs: NewLog[]) => logs.reduce((now, log) => after(now, logMetric(now, log)), world)
const pages = (value: number, day = TODAY): NewLog => ({ metric: 'pages', value, day })

const theOne = (world: World) => world.rows.habits.get(ID)!
const on = (world: World, day = TODAY, today = TODAY) => habitOn(world.rows, theOne(world), day, today)
const quit = (world: World, day = TODAY) => quitOn(world.rows, theOne(world), day)
/** The days from the first to the last one. */
const from = (first: Day, last: Day): Day[] => (first > last ? [] : [first, ...from(addDays(first, 1), last)])
const names = (world: World, day: Day) => habitsOf(world.rows, day).map(({ name }) => name)
const streak = (world: World, day = TODAY, today = TODAY) => on(world, day, today).streak
const past = (...rules: object[]) => ({ shape: 'tablet', past: rules })
const days = (count: number) => addDays(TODAY, -count)
/** The next milestone and all five of them, after this many days. */
const marks = (count: number) => {
  const { next, marks } = quit(withHabit({ kind: 'quit', start_day: days(count) }))
  return [next, ...marks.map(({ at, part }) => `${at}: ${Math.round(part * 100)}`)]
}

describe('the habits of a day', () => {
  test('have begun, have not ended and are not hidden', () => {
    const world = withHabit({ start_day: YESTERDAY, end_day: '2027-03-11' })
    expect([MONDAY, YESTERDAY, TODAY, '2027-03-11'].map((day) => names(world, day).length)).toEqual([0, 1, 1, 0])
    const hidden = after(world, set('habits', theOne(world), { deleted_at: '2027-03-10T09:00:00.000Z' }))
    expect(names(hidden, TODAY)).toEqual([])
  })

  test('are in a fixed order', () => {
    const world = startedWorld()
    const habits = [['Three', 3, 'a'], ['One', 1, 'c'], ['Two b', 2, 'z'], ['Two a', 2, 'b']] as const
    const all = after(world, habits.map(([name, sort, id]) => add(world, 'habits', { id, name, sort, start_day: TODAY })))
    expect(names(all, TODAY)).toEqual(['One', 'Two a', 'Two b', 'Three'])
  })
})

describe('a tick of its own', () => {
  test('is done as soon as there is one log, also when there are two', () => {
    expect(on(withHabit())).toMatchObject({ due: true, counts: true, done: false, have: 0, of: 1, unit: '', week: null, own: true, canTick: true })
    expect(on(ticked(withHabit(), TODAY))).toMatchObject({ done: true, have: 1, of: 1 })
    expect(on(ticked(withHabit(), TODAY, TODAY))).toMatchObject({ done: true, have: 1, of: 1 })
    expect(on(ticked(withHabit(), YESTERDAY))).toMatchObject({ done: false })
  })
})

describe('something that is counted', () => {
  test('is done when the day has reached the goal', () => {
    const world = count(counting('pages'), pages(12))
    expect(on(world)).toMatchObject({ done: false, have: 12, of: 20, unit: 'pages', own: false, canTick: true })
    expect(on(count(world, pages(8)))).toMatchObject({ done: true, have: 20 })
    expect(on(count(world, pages(18)))).toMatchObject({ done: true, have: 30, of: 20 })
  })

  test('is measured against the goal of that day', () => {
    const world = count(counting('pages'), pages(20, YESTERDAY), pages(20))
    const higher = after(world, setGoal(world, { metric: 'pages', value: 30 }))
    expect([YESTERDAY, TODAY].map((day) => on(higher, day).done)).toEqual([true, false])
  })

  test('takes the last number of a day for sleep and steps, and those can not be ticked', () => {
    const world = count(counting('sleep_min'), { metric: 'sleep_min', value: 450 })
    expect(on(world)).toMatchObject({ done: true, have: 450, of: 420, unit: 'min', canTick: false })
    expect(on(count(counting('steps'), { metric: 'steps', value: 7999 }))).toMatchObject({ done: false, of: 8000, canTick: false })
  })

  test('without a goal is done with anything that is logged', () => {
    const world = counting('calm_min')
    expect(on(world)).toMatchObject({ done: false, have: 0, of: 1 })
    expect(on(count(world, { metric: 'calm_min', value: 3 }))).toMatchObject({ done: true, have: 3, of: 1 })
  })
})

test('with weekdays it is only due on those', () => {
  const world = withHabit({ weekdays: [1, 3] })
  expect(from(MONDAY, '2027-03-14').map((day) => on(world, day).due)).toEqual([true, false, true, false, false, false, false])
  expect(on(ticked(world, YESTERDAY), YESTERDAY)).toMatchObject({ due: false, counts: false, done: true })
})

describe('times a week', () => {
  const WEEK = from(MONDAY, '2027-03-14')
  const counts = (world: World) => WEEK.map((day) => on(world, day).counts)
  const three = withHabit({ times_per_week: 3 })

  test('can be done on any day and says how often', () => {
    const world = ticked(three, MONDAY, TODAY)
    expect(WEEK.map((day) => on(world, day).week)).toEqual([1, 1, 2, 2, 2, 2, 2].map((have) => ({ have, of: 3 })))
    expect(WEEK.every((day) => on(world, day).due)).toBe(true)
    expect(on(world, addDays(MONDAY, 7)).week).toEqual({ have: 0, of: 3 })
  })

  test('counts in the ring when it was done, or when no spare day is left', () => {
    expect(counts(three)).toEqual([false, false, false, false, true, true, true])
    expect(counts(ticked(three, MONDAY))).toEqual([true, false, false, false, false, true, true])
    expect(counts(ticked(three, ...WEEK.slice(0, 4)))).toEqual([true, true, true, true, false, false, false])
    expect(counts(withHabit({ times_per_week: 7 }))).toEqual(WEEK.map(() => true))
  })

  test('gives the same answer for a past day as it did then', () => {
    const then = counts(ticked(three, MONDAY)).slice(0, 5)
    expect(counts(ticked(three, MONDAY, ...WEEK.slice(5))).slice(0, 5)).toEqual(then)
  })

  test('follows the first day of the week in the profile', () => {
    const world = ticked(three, '2027-03-07', MONDAY)
    const [profile] = world.rows.profiles.values()
    const sunday = after(world, set('profiles', profile!, { week_start: 7 }))
    expect(on(world, TODAY).week).toEqual({ have: 1, of: 3 })
    expect(on(sunday, TODAY).week).toEqual({ have: 2, of: 3 })
  })

  test('leaves out what was logged before it began', () => {
    const world = count(counting('workout_min', { times_per_week: 3, start_day: TODAY }), { metric: 'workout_min', value: 30, day: MONDAY })
    expect(on(world).week).toEqual({ have: 0, of: 3 })
  })
})

describe('the streak', () => {
  test('counts days in a row, and today only breaks it when it is over', () => {
    const world = ticked(withHabit(), ...from('2027-03-05', YESTERDAY))
    expect(streak(world)).toBe(5)
    expect(streak(ticked(world, TODAY))).toBe(6)
    expect(streak(world, TODAY, '2027-03-11')).toBe(0)
    expect(streak(world, '2027-03-11', '2027-03-11')).toBe(0)
  })

  test('is what it was on a day in the past, and goes on from today on a day to come', () => {
    const world = ticked(withHabit(), ...from('2027-03-05', TODAY))
    expect(streak(world, '2027-03-07')).toBe(3)
    expect(streak(world, '2027-03-04')).toBe(0)
    expect(streak(world, '2027-03-13')).toBe(6)
  })

  test('ends at a day that was missed', () => {
    expect(streak(ticked(withHabit(), '2027-03-05', '2027-03-06', MONDAY, YESTERDAY))).toBe(2)
  })

  test('does not mind days on which it is not due', () => {
    const world = withHabit({ weekdays: [1, 3, 5] })
    expect(streak(ticked(world, '2027-03-03', '2027-03-05', MONDAY))).toBe(3)
    expect(streak(ticked(world, '2027-03-03', '2027-03-05', MONDAY, YESTERDAY))).toBe(3)
    expect(streak(ticked(world, '2027-03-03', MONDAY, TODAY))).toBe(2)
  })

  test('does not reach back before the habit began', () => {
    const world = count(counting('pages', { start_day: MONDAY }), ...from('2027-03-01', TODAY).map((day) => pages(20, day)))
    expect(streak(world)).toBe(3)
  })

  test('counts weeks with times a week, and a week only breaks it when it is over', () => {
    const world = ticked(withHabit({ times_per_week: 2 }), '2027-02-23', '2027-02-25', '2027-03-01', '2027-03-07')
    expect(streak(world)).toBe(2)
    expect(streak(ticked(world, MONDAY))).toBe(2)
    expect(streak(ticked(world, MONDAY, YESTERDAY))).toBe(3)
    expect(streak(ticked(world, MONDAY, YESTERDAY, TODAY))).toBe(3)
    expect(streak(world, '2027-03-14', '2027-03-14')).toBe(2)
    expect(streak(world, '2027-03-14', '2027-03-15')).toBe(0)
    expect(streak(world, '2027-03-15', '2027-03-15')).toBe(0)
    expect(streak(world, '2027-03-03')).toBe(1)
    expect(streak(world, '2027-03-17')).toBe(2)
  })

  test('of weeks ends at a week that was missed', () => {
    const world = ticked(withHabit({ times_per_week: 2 }), '2027-02-23', '2027-02-25', '2027-03-01', MONDAY, YESTERDAY)
    expect(streak(world)).toBe(1)
  })
})

describe('an old rule', () => {
  test('counts for the days before it was changed, and the streak goes on', () => {
    const look = past({ until: MONDAY, metric_id: OWN, weekdays: [5], times_per_week: null })
    const world = count(ticked(counting('pages', { look }), '2027-02-26', '2027-03-05'), pages(20, MONDAY), pages(20, YESTERDAY))
    expect(on(world, '2027-03-07')).toMatchObject({ due: false, own: true })
    expect(on(world, '2027-03-05')).toMatchObject({ due: true, own: true, done: true, streak: 2 })
    expect(on(world)).toMatchObject({ due: true, own: false, of: 20, streak: 4 })
  })

  test('of weeks starts a new streak of days, because the two can not be added up', () => {
    const look = past({ until: MONDAY, metric_id: OWN, weekdays: null, times_per_week: 1 })
    const world = ticked(withHabit({ look }), ...from('2027-02-22', TODAY))
    expect(on(world, '2027-03-07')).toMatchObject({ week: { have: 7, of: 1 }, streak: 2 })
    expect(on(world)).toMatchObject({ week: null, streak: 3 })
  })

  test('of days starts a new streak of weeks, and its ticks of this week count', () => {
    const look = past({ until: TODAY, metric_id: OWN, weekdays: null, times_per_week: null })
    const world = ticked(withHabit({ look, times_per_week: 3 }), ...from('2027-02-22', TODAY))
    expect(on(world, YESTERDAY)).toMatchObject({ week: null, streak: 16 })
    expect(on(world)).toMatchObject({ week: { have: 3, of: 3 }, streak: 1 })
  })
})

describe('quitting', () => {
  test('counts the days since the start, and the best run is the running one', () => {
    const world = withHabit({ kind: 'quit', start_day: days(12) })
    expect(quit(world)).toMatchObject({ days: 12, best: 12, slipped: false, next: 14 })
    expect(quit(world, days(12))).toMatchObject({ days: 0, best: 0, next: 1 })
  })

  test('starts again after a slip, and the best run stays', () => {
    const world = ticked(withHabit({ kind: 'quit', start_day: days(34) }), days(12))
    expect(quit(world)).toMatchObject({ days: 12, best: 21, slipped: false })
    expect(quit(world, days(12))).toMatchObject({ days: 0, best: 21, slipped: true })
    expect(quit(world, days(13))).toMatchObject({ days: 21, best: 21, slipped: false })
  })

  test('takes the longest of all runs, whichever it was', () => {
    const kept = withHabit({ kind: 'quit', start_day: days(30) })
    expect(quit(ticked(kept, days(28), days(10), days(9)))).toMatchObject({ days: 9, best: 17 })
    expect(quit(ticked(kept, days(25)))).toMatchObject({ days: 25, best: 25 })
    expect(quit(ticked(kept, days(30)))).toMatchObject({ days: 30, best: 30 })
  })

  test('leaves out slips before the start and after that day', () => {
    const world = ticked(withHabit({ kind: 'quit', start_day: days(10) }), days(20), days(5))
    expect(quit(world, days(6))).toMatchObject({ days: 4, best: 4 })
    expect(quit(world)).toMatchObject({ days: 5, best: 5 })
  })

  test('shows five milestones, and the next one is the fourth as soon as three are behind', () => {
    expect(marks(0)).toEqual([1, '1: 0', '3: 0', '7: 0', '14: 0', '30: 0'])
    expect(marks(2)).toEqual([3, '1: 100', '3: 50', '7: 0', '14: 0', '30: 0'])
    expect(marks(12)).toEqual([14, '1: 100', '3: 100', '7: 100', '14: 71', '30: 0'])
    expect(marks(14)).toEqual([30, '3: 100', '7: 100', '14: 100', '30: 0', '60: 0'])
    expect(marks(400)).toEqual([730, '90: 100', '180: 100', '365: 100', '730: 10', '1095: 0'])
    expect(marks(1100)).toEqual([1460, '365: 100', '730: 100', '1095: 100', '1460: 1', '1825: 0'])
  })

  test('never counts in the ring', () => {
    expect(on(withHabit({ kind: 'quit' })).counts).toBe(false)
  })
})

test('a pill is a white capsule until something else is said', () => {
  expect(pillOf(theOne(withHabit()))).toEqual({ shape: 'capsule', color: 'white' })
  expect(pillOf(theOne(withHabit({ look: { shape: 'softgel', color: 'yellow', past: [] } })))).toEqual({ shape: 'softgel', color: 'yellow' })
  expect(pillOf(theOne(withHabit({ look: { shape: 'cube' } })))).toEqual({ shape: 'capsule', color: 'white' })
})

test('what a habit counts has a name, and a tick of its own has none', () => {
  expect(countsOf(counting('pages').rows, theOne(counting('pages')))).toBe('pages')
  expect(countsOf(withHabit().rows, theOne(withHabit()))).toBeNull()
})
