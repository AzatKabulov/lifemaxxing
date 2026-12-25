import { describe, expect, test } from 'vitest'
import { addItem, changeItem, type ItemFields } from './actions.ts'
import type { World } from './changes.ts'
import type { Timing } from './rows.ts'
import { otherTiming, stepClock, stepLength } from './sheet.ts'
import { findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'
import { countWords } from './words.ts'

const TODAY = '2027-03-10'
const TOMORROW = '2027-03-11'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

const withLine = (fields: ItemFields, world = startedWorld()): World =>
  after(world, addItem(world, { title: 'Something', day: TODAY, ...fields }))
const theLine = (world: World) => [...world.rows.items.values()].at(-1)!

/** The line after its timing was changed. */
function changed(world: World, timing: Timing) {
  const item = theLine(world)
  const { start_min, window_from, window_to, ...line } = theLine(after(world, changeItem(world, { id: item.id, ...otherTiming(world, item, timing) })))
  return [line.timing, start_min, window_from, window_to]
}

describe('picking another timing', () => {
  test('flexible keeps its time and may move in that part of the day', () => {
    expect(changed(withLine({ start_min: h(14), length_min: 60 }), 'flexible')).toEqual(['flexible', h(14), h(12), h(18)])
    expect(changed(withLine({ start_min: h(19) }), 'flexible')).toEqual(['flexible', h(19), h(18), 0])
    // One at night belongs to the evening before, and that ends at midnight.
    expect(changed(withLine({ start_min: h(1) }), 'flexible')).toEqual(['flexible', h(18), h(18), 0])
  })

  test('fixed keeps the time of a flexible line', () => {
    const flexible = { timing: 'flexible', window_from: h(12), window_to: h(18), start_min: h(15) } as const
    expect(changed(withLine(flexible), 'fixed')).toEqual(['fixed', h(15), null, null])
  })

  test('without a time it gets the next one that is free', () => {
    const busy = withLine({ start_min: h(9), length_min: 60 })
    expect(changed(withLine({}, busy), 'fixed')).toEqual(['fixed', h(10), null, null])
    expect(changed(withLine({}, busy), 'flexible')).toEqual(['flexible', h(10), h(8), h(12)])
    const later = startedWorld({ now: '2027-03-10T15:20:00.000Z' })
    expect(changed(withLine({}, later), 'fixed')).toEqual(['fixed', h(15, 30), null, null])
  })

  test('on another day it begins in the morning', () => {
    const later = startedWorld({ now: '2027-03-10T15:20:00.000Z' })
    expect(changed(withLine({ day: TOMORROW }, later), 'fixed')).toEqual(['fixed', h(8), null, null])
  })

  test('anytime has neither', () => {
    expect(changed(withLine({ start_min: h(14) }), 'anytime')).toEqual(['anytime', null, null, null])
  })
})

/** Every value on the way, `count` steps long. */
const walk = (step: (value: number | null, by: 1 | -1) => number, from: number | null, by: 1 | -1, count: number) => {
  const seen: number[] = []
  for (let value = from; seen.length < count; ) {
    value = step(value, by)
    seen.push(value)
  }
  return seen
}

describe('one step more or less', () => {
  test('a time goes by quarters of an hour, and on around the clock', () => {
    expect(walk(stepClock, h(14, 7), 1, 2)).toEqual([h(14, 15), h(14, 30)])
    expect(walk(stepClock, h(14, 10), 1, 1)).toEqual([h(14, 15)])
    expect(walk(stepClock, h(14, 7), -1, 2)).toEqual([h(14), h(13, 45)])
    expect(walk(stepClock, h(23, 45), 1, 2)).toEqual([0, 15])
    expect(walk(stepClock, 15, -1, 2)).toEqual([0, h(23, 45)])
  })

  test('a length goes by 15 minutes, and by 5 when it is short', () => {
    expect(walk(stepLength, 5, 1, 5)).toEqual([10, 15, 30, 45, 60])
    expect(walk(stepLength, 45, -1, 5)).toEqual([30, 15, 10, 5, 5])
    expect(walk(stepLength, 50, 1, 1)).toEqual([60])
    expect(walk(stepLength, 7, -1, 1)).toEqual([5])
    expect(walk(stepLength, h(24), 1, 1)).toEqual([h(24)])
  })

  test('from nothing it begins with something usual', () => {
    expect(walk(stepClock, null, 1, 2)).toEqual([h(9), h(9, 15)])
    expect(walk(stepLength, null, 1, 2)).toEqual([30, 45])
    expect(walk(stepLength, null, -1, 1)).toEqual([30])
  })
})

describe('what ticking it counts', () => {
  const world = startedWorld()
  const counts = (fields: ItemFields) => {
    const next = withLine(fields, world)
    return countWords(next.rows, theLine(next))
  }

  test('is its length, or its own amount', () => {
    const workout = findMetric(world.rows, 'workout_min')!.id
    expect(counts({ metric_id: workout, length_min: 60 })).toBe('60 min workout')
    expect(counts({ metric_id: workout, length_min: 150 })).toBe('2 h 30 min workout')
    expect(counts({ metric_id: findMetric(world.rows, 'pages')!.id, amount: 20 })).toBe('20 pages')
  })

  test('is nothing without a number', () => {
    expect(counts({})).toBeNull()
    expect(counts({ metric_id: findMetric(world.rows, 'focus_min')!.id })).toBeNull()
    expect(counts({ metric_id: findMetric(world.rows, 'pages')!.id, length_min: 30 })).toBeNull()
  })
})
