import { describe, expect, test } from 'vitest'
import { addItem, reopenItem, type ItemFields } from './actions.ts'
import { undo, type World } from './changes.ts'
import { linesOf } from './lines.ts'
import { addTask, usualOf } from './known.ts'
import { moveNow, MOVES, movesOf, type Move } from './moving.ts'
import { amountOn } from './logged.ts'
import { ringsOf, scoreOf } from './rings.ts'
import { findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'
import { understand } from './typing.ts'

// Wednesday, 10 March 2027, 09:00
const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'
const TOMORROW = '2027-03-11'

/** Lines as the text box would add them. */
const planned = (...lines: (ItemFields & { title: string })[]) => {
  let world = startedWorld()
  for (const line of lines) world = after(world, addItem(world, { day: TODAY, ...usualOf(world.rows, line.title), ...line }))
  return world
}
const calm = findMetric(startedWorld().rows, 'calm_min')!.id
const items = (world: World) => [...world.rows.items.values()].filter((item) => !item.deleted_at)
const minutes = (world: World, day = TODAY) => amountOn(world.rows, 'workout_min', day)
/** Everything about the items but their ids. */
const what = (world: World) => items(world).map(({ id: _id, ...item }) => item)
const pills = (world: World, day = TODAY) => movesOf(world, day).map(({ word, length, isDone }) => `${word} ${length}${isDone ? ' done' : ''}`)
const tap = (world: World, word: Move, day = TODAY) => after(world, moveNow(world, { word, day }).changes)

describe('a tap on "Walk", "Run", "Gym" or "Yoga"', () => {
  test.each([
    ['Walk', 30],
    ['Run', 30],
    ['Gym', 60],
    ['Yoga', 30],
  ] as const)('%s adds a finished one with its usual length', (word, length) => {
    const next = tap(startedWorld(), word)
    expect(items(next)).toMatchObject([{ title: word, day: TODAY, status: 'done', length_min: length, start_min: null }])
    expect(minutes(next)).toBe(length)
  })

  test('does the same as typing it', () => {
    for (const world of [startedWorld(), planned({ title: 'Gym', length_min: 45 }), planned({ title: 'Gym', day: YESTERDAY, length_min: 75 })]) {
      expect(what(tap(world, 'Gym'))).toEqual(what(after(world, understand(world, { text: 'gym done', day: TODAY }).changes)))
    }
  })

  test('ticks the open line of that day with that name, and its own length counts', () => {
    const next = tap(planned({ title: 'Gym', start_min: 14 * 60, length_min: 45 }), 'Gym')
    expect(items(next)).toMatchObject([{ title: 'Gym', status: 'done', start_min: 14 * 60 }])
    expect(minutes(next)).toBe(45)
  })

  test('is one step: the minutes, the ring and the score come with it, and Undo takes all of it back', () => {
    const world = planned({ title: 'Gym' }, { title: 'Call' })
    const { changes } = moveNow(world, { word: 'Gym', day: TODAY })
    const next = after(world, changes)
    expect(ringsOf(next.rows, TODAY)[0]).toMatchObject({ key: 'plan', have: 1, of: 2 })
    expect(scoreOf(next.rows, TODAY)).toBe(25)
    const back = after(next, undo(next, changes))
    expect(ringsOf(back.rows, TODAY)[0]).toMatchObject({ key: 'plan', have: 0, of: 2 })
    expect([minutes(back), scoreOf(back.rows, TODAY)]).toEqual([null, null])
  })

  test('a second time says that it is done, instead of doing it twice', () => {
    const next = tap(startedWorld(), 'Gym')
    expect(moveNow(next, { word: 'Gym', day: TODAY })).toEqual({ lines: [], changes: [], problem: '"Gym" is done already.' })
    expect(moveNow(next, { word: 'Walk', day: TODAY }).problem).toBeNull()
  })

  test('takes the open one when it is there twice', () => {
    const twice = planned({ title: 'Walk', start_min: 8 * 60 }, { title: 'Walk', start_min: 17 * 60 })
    const both = tap(tap(twice, 'Walk'), 'Walk')
    expect(items(both).map(({ status }) => status)).toEqual(['done', 'done'])
    expect(moveNow(both, { word: 'Walk', day: TODAY }).problem).toBe('"Walk" is done already.')
  })

  test('takes as long as the last time', () => {
    expect(minutes(tap(planned({ title: 'Walk', day: YESTERDAY, length_min: 50 }), 'Walk'))).toBe(50)
  })

  test('always counts minutes of a workout, whatever the last one counted', () => {
    expect(minutes(tap(planned({ title: 'Walk', day: YESTERDAY, length_min: 40, metric_id: null }), 'Walk'))).toBe(40)
    expect(minutes(tap(planned({ title: 'Walk', day: YESTERDAY, length_min: 20, metric_id: calm }), 'Walk'))).toBe(20)
    expect(minutes(tap(planned({ title: 'Gym', day: YESTERDAY, length_min: null }), 'Gym'))).toBe(60)
  })

  test('means "Gym with a friend" too, but never "Buy gym shoes"', () => {
    const friend = tap(planned({ title: 'Gym with a friend', length_min: 90 }), 'Gym')
    expect(items(friend)).toMatchObject([{ title: 'Gym with a friend', status: 'done' }])
    expect(minutes(friend)).toBe(90)
    const shoes = tap(planned({ title: 'Buy gym shoes' }), 'Gym')
    expect(items(shoes).map(({ title, status }) => [title, status])).toEqual([
      ['Buy gym shoes', 'open'],
      ['Gym', 'done'],
    ])
  })

  test('that could be two lines asks which one', () => {
    const world = planned({ title: 'Gym with a friend' }, { title: 'Gym in the park' })
    const { changes, problem } = moveNow(world, { word: 'Gym', day: TODAY })
    expect([changes, problem]).toEqual([[], 'Which one: "Gym with a friend" or "Gym in the park"?'])
  })

  test('on a day that is over belongs to that day, also when it waited with the quick tasks', () => {
    const world = startedWorld()
    for (const before of [world, after(world, addTask(world, { title: 'Walk' }))]) {
      const next = tap(before, 'Walk', YESTERDAY)
      expect([minutes(next, YESTERDAY), minutes(next), items(next).length]).toEqual([30, null, 1])
      expect(linesOf(next.rows, YESTERDAY)).toMatchObject([{ title: 'Walk', status: 'done', item: { done_at: '2027-03-09T12:00:00.000Z' } }])
    }
  })

  test('does nothing on a day that has not come yet', () => {
    const world = planned({ title: 'Gym', day: TOMORROW })
    expect(moveNow(world, { word: 'Gym', day: TOMORROW })).toEqual({ lines: [], changes: [], problem: 'That day has not come yet.' })
  })
})

describe('the four pills', () => {
  test('say how long it takes: like the line of that day, else like the last time, else as usual', () => {
    expect(pills(startedWorld())).toEqual(['Walk 30', 'Run 30', 'Gym 60', 'Yoga 30'])
    const world = planned({ title: 'Walk', day: YESTERDAY, length_min: 50 }, { title: 'Gym', length_min: 45 })
    expect(pills(world)).toEqual(['Walk 50', 'Run 30', 'Gym 45', 'Yoga 30'])
  })

  test('promise what a tap then counts', () => {
    const lines = [{ title: 'Gym', length_min: 45 }, { title: 'Walk', day: YESTERDAY, length_min: 50 }, { title: 'Yoga', day: YESTERDAY, length_min: null }]
    const world = planned(...lines)
    const promised = movesOf(world, TODAY).map(({ length }) => length)
    expect(promised).toEqual([50, 30, 45, 30])
    expect(MOVES.map((word) => minutes(tap(world, word)))).toEqual(promised)
  })

  test('say how long the line of that day is, not the one that came after it', () => {
    const world = planned({ title: 'Gym', day: YESTERDAY, length_min: 90 }, { title: 'Gym', length_min: 45 })
    expect(pills(world, YESTERDAY)[2]).toBe('Gym 90')
    expect(pills(world)[2]).toBe('Gym 45')
  })

  test('a new one belongs to the same area as the last one', () => {
    const area = [...startedWorld().rows.areas.values()].find(({ id }) => id !== usualOf(startedWorld().rows, 'Run').area_id)!.id
    const world = tap(planned({ title: 'Run', day: YESTERDAY, area_id: area }), 'Run')
    expect(items(world).map(({ day, area_id }) => [day, area_id])).toEqual([
      [YESTERDAY, area],
      [TODAY, area],
    ])
  })

  test('show what was done on that day, and only there', () => {
    let world = startedWorld()
    for (const word of MOVES) world = tap(world, word)
    expect(pills(world)).toEqual(['Walk 30 done', 'Run 30 done', 'Gym 60 done', 'Yoga 30 done'])
    expect(pills(world, YESTERDAY)).toEqual(['Walk 30', 'Run 30', 'Gym 60', 'Yoga 30'])
    const gym = items(world).find(({ title }) => title === 'Gym')!
    expect(pills(after(world, reopenItem(world, { id: gym.id })))[2]).toBe('Gym 60')
  })
})
