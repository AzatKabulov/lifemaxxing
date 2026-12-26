import { describe, expect, test } from 'vitest'
import { logMetric, removeLog } from './actions.ts'
import { undo, type World } from './changes.ts'
import { setGoal, setMetric } from './goals.ts'
import { changeNight, fitGoal, nightLength, nightWith, sleepFrom, sleepGoalOn } from './nights.ts'
import { lastLogOn } from './logged.ts'
import { DIAL_MAX, dialPlace } from './sleep.ts'
import { after, startedWorld } from './testing.ts'
import { understand } from './typing.ts'

// Wednesday, 10 March 2027, 09:00
const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

type Said = Omit<Parameters<typeof changeNight>[1], 'day'>
const say = (world: World, said: Said, day = TODAY) => after(world, changeNight(world, { day, ...said }))
const night = (world: World, day = TODAY) => nightWith(world.rows, { day })
const saved = (world: World, day = TODAY) => {
  const log = lastLogOn(world.rows, 'sleep_min', day)
  return log && [log.value, log.meta]
}

describe('how long a night was', () => {
  test.each([
    [h(23, 30), h(7), h(7, 30)],
    [h(0, 30), h(8), h(7, 30)],
    [h(22), h(0), h(2)],
    [h(0), h(6), h(6)],
    [h(7), h(7), 0],
  ])('from %i to %i is %i minutes', (from, to, length) => {
    expect(nightLength({ from, to })).toBe(length)
  })
})

describe('a night on the dial', () => {
  test('takes the usual time when the length was typed and the dial moves it', () => {
    let world = say(startedWorld(), { from: h(23), to: h(6, 30) }, YESTERDAY)
    world = after(world, setMetric(world, { metric: 'sleep_min', value: h(7), day: TODAY }))
    expect(night(world)).toEqual({ minutes: h(7), from: null, to: null })
    expect(saved(say(world, { minutes: h(8) }))).toEqual([h(8), { from: h(22, 30), to: h(6, 30) }])
  })

  test('knows that the first number came from a check-in', () => {
    const world = say(startedWorld(), { minutes: h(7), source: 'check_in' })
    expect(lastLogOn(world.rows, 'sleep_min', TODAY)).toMatchObject({ value: h(7), source: 'check_in' })
  })

  test('never takes the time of a later night', () => {
    const world = say(startedWorld(), { from: h(23), to: h(6, 30) }, TODAY)
    expect(night(world, YESTERDAY)).toEqual({ minutes: null, from: null, to: null })
  })

  test('has only a length at first, because nobody said a time', () => {
    const world = say(startedWorld(), { minutes: h(7, 30) })
    expect(saved(world)).toEqual([h(7, 30), {}])
    expect(night(world)).toEqual({ minutes: h(7, 30), from: null, to: null })
  })

  test('keeps the time of getting up, and the beginning moves with it, also across midnight', () => {
    const world = say(startedWorld(), { from: h(23, 30), to: h(7) })
    expect(saved(say(world, { minutes: h(8) }))).toEqual([h(8), { from: h(23), to: h(7) }])
    expect(saved(say(world, { minutes: h(6, 45) }))).toEqual([h(6, 45), { from: h(0, 15), to: h(7) }])
  })

  test('starts with the time of the last night before it', () => {
    const before = say(say(startedWorld(), { from: h(23), to: h(6) }, '2027-03-07'), { from: h(23, 30), to: h(7) }, '2027-03-08')
    const world = say(before, { minutes: h(8) })
    expect(night(before).to).toBe(h(7))
    expect(saved(world)).toEqual([h(8), { from: h(23), to: h(7) }])
  })

  test('never takes a time from a later night, or from one that was removed', () => {
    const later = say(startedWorld(), { from: h(23, 30), to: h(7) })
    expect(saved(say(later, { minutes: h(8) }, YESTERDAY), YESTERDAY)).toEqual([h(8), {}])
    const log = lastLogOn(later.rows, 'sleep_min', TODAY)!
    const gone = after(later, removeLog(later, { id: log.id }))
    expect(nightWith(gone.rows, { day: '2027-03-11' })).toEqual({ minutes: null, from: null, to: null })
  })

  test('is one step, and Undo brings back the length and the times', () => {
    const world = say(startedWorld(), { from: h(23, 30), to: h(7) })
    const changes = changeNight(world, { day: TODAY, minutes: h(5) })
    const next = after(world, changes)
    expect(changes).toHaveLength(1)
    expect(saved(after(next, undo(next, changes)))).toEqual([h(7, 30), { from: h(23, 30), to: h(7) }])
  })
})

describe('the times of a night', () => {
  test('both make its length', () => {
    expect(saved(say(startedWorld(), { from: h(23, 30), to: h(7) }))).toEqual([h(7, 30), { from: h(23, 30), to: h(7) }])
  })

  test('one of them is enough when the length is known', () => {
    const world = say(startedWorld(), { minutes: h(7, 30) })
    expect(saved(say(world, { to: h(7) }))).toEqual([h(7, 30), { from: h(23, 30), to: h(7) }])
    expect(saved(say(world, { from: h(23) }))).toEqual([h(7, 30), { from: h(23), to: h(6, 30) }])
  })

  test('one new time changes the length when both were known', () => {
    const world = say(startedWorld(), { from: h(23, 30), to: h(7) })
    expect(saved(say(world, { to: h(8) }))).toEqual([h(8, 30), { from: h(23, 30), to: h(8) }])
    expect(saved(say(world, { from: h(1) }))).toEqual([h(6), { from: h(1), to: h(7) }])
  })

  test('a length that was said counts more than when the owner usually gets up', () => {
    const before = say(startedWorld(), { from: h(23, 30), to: h(7) }, YESTERDAY)
    const world = after(before, understand(before, { text: 'slept 6h', day: TODAY }).changes)
    expect(night(world)).toEqual({ minutes: h(6), from: null, to: null })
    expect(saved(say(world, { from: h(23) }))).toEqual([h(6), { from: h(23), to: h(5) }])
    // Without a length, the usual time is the best guess, and the sheet shows it.
    expect(saved(say(before, { from: h(23) }))).toEqual([h(8), { from: h(23), to: h(7) }])
  })

  test('one alone is not enough for a night', () => {
    const world = startedWorld()
    expect(changeNight(world, { day: TODAY, to: h(7) })).toEqual([])
    expect(nightWith(world.rows, { day: TODAY, to: h(7) })).toEqual({ minutes: null, from: null, to: h(7) })
    expect(nightWith(world.rows, { day: TODAY, from: h(23) })).toEqual({ minutes: null, from: h(23), to: null })
  })

  test('that make more than 16 hours are a slip of the hand', () => {
    const world = startedWorld()
    expect(changeNight(world, { day: TODAY, from: h(11), to: h(7) })).toEqual([])
    expect(saved(say(world, { from: h(15), to: h(7) }))?.[0]).toBe(h(16))
  })

  test('never disagree with the length, also when only that was changed', () => {
    const world = say(startedWorld(), { from: h(23, 30), to: h(7) })
    const longer = after(world, setMetric(world, { metric: 'sleep_min', value: h(8) }))
    expect(night(longer)).toEqual({ minutes: h(8), from: h(23), to: h(7) })
  })

  test('are the same ones as typed', () => {
    const typed = startedWorld()
    expect(night(after(typed, understand(typed, { text: 'slept 23:30 to 7', day: TODAY }).changes))).toEqual(night(say(startedWorld(), { from: h(23, 30), to: h(7) })))
  })
})

test('nothing that makes no sense is saved', () => {
  const world = startedWorld()
  for (const minutes of [Number.NaN, -15, h(17)]) expect(changeNight(world, { day: TODAY, minutes })).toEqual([])
  expect(changeNight(world, { day: '2027-03-11', minutes: h(8) })).toEqual([])
  const odd = after(world, logMetric(world, { metric: 'sleep_min', value: h(7), meta: { from: h(23) } }))
  expect(night(odd)).toEqual({ minutes: h(7), from: null, to: null })
})

describe('the goal for sleep', () => {
  test('is 7 to 9 hours at the start, and a new one leaves the days before alone', () => {
    const world = startedWorld()
    const next = after(world, setGoal(world, { metric: 'sleep_min', value: h(8), value_to: h(9, 30) }))
    expect(sleepGoalOn(next.rows, TODAY)).toEqual({ from: h(8), to: h(9, 30) })
    expect(sleepGoalOn(next.rows, YESTERDAY)).toEqual({ from: h(7), to: h(9) })
  })

  test('that is only one number becomes a range', () => {
    const world = startedWorld()
    expect(sleepGoalOn(after(world, setGoal(world, { metric: 'sleep_min', value: h(8) })).rows, TODAY)).toEqual({ from: h(8), to: h(10) })
  })

  test('always fits on the dial: more sleep is always further to the right', () => {
    for (let from = 0; from <= h(24); from += 45) {
      for (let to = 0; to <= h(24); to += 45) {
        const goal = fitGoal({ from, to })
        let last = -1
        for (let minutes = 0; minutes <= DIAL_MAX; minutes += 15) {
          const place = dialPlace(minutes, goal)
          if (!(place > last && place <= 1)) throw new Error(`${from} to ${to}: ${minutes} is at ${place}`)
          last = place
        }
      }
    }
    expect(fitGoal({ from: h(7), to: h(9) })).toEqual({ from: h(7), to: h(9) })
    expect(fitGoal({ from: h(9, 30), to: h(9) })).toEqual({ from: h(9, 30), to: h(10) })
  })
})

describe('hours of sleep in a field', () => {
  test.each([
    ['7', h(7)],
    ['7.5', h(7, 30)],
    ['7,5', h(7, 30)],
    ['7:30', h(7, 30)],
    ['7h30', h(7, 30)],
    ['7 h 30 min', h(7, 30)],
    ['450', h(7, 30)],
    [' 10 ', h(10)],
    ['', null],
    ['0', null],
    ['much', null],
    ['7 apples', null],
  ])('"%s"', (text, minutes) => expect(sleepFrom(text)).toBe(minutes))
})
