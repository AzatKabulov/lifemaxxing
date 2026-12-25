import { expect, test } from 'vitest'
import { undo, type World } from './changes.ts'
import { feelingOf, saveFeeling, type Feeling } from './feelings.ts'
import { logsOn } from './logged.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'

const MORNING = { metric: 'mood', which: 'morning', day: TODAY } as const
const EVENING = { ...MORNING, which: 'evening' } as const
const say = (world: World, feeling: Feeling, value: number | null) => after(world, saveFeeling(world, { ...feeling, value }))

test('the evening never changes what the morning said', () => {
  const { rows } = say(say(startedWorld(), MORNING, 2), EVENING, 5)
  expect([MORNING, EVENING].map((one) => feelingOf(rows, one))).toEqual([2, 5])
  expect(logsOn(rows, 'mood', TODAY)).toMatchObject([
    { value: 2, source: 'check_in', at: '2027-03-10T09:00:00.000Z' },
    { value: 5, source: 'check_in' },
  ])
})

test('mood and energy are two answers', () => {
  const { rows } = say(say(startedWorld(), MORNING, 2), { ...MORNING, metric: 'energy' }, 4)
  expect(feelingOf(rows, MORNING)).toBe(2)
  expect(feelingOf(rows, { ...MORNING, metric: 'energy' })).toBe(4)
})

test('another answer changes the first one, and taking it back leaves nothing', () => {
  const once = say(startedWorld(), MORNING, 2)
  expect(saveFeeling(once, { ...MORNING, value: 2 })).toEqual([])
  const other = say(once, MORNING, 3)
  expect(logsOn(other.rows, 'mood', TODAY)).toHaveLength(1)
  expect(feelingOf(other.rows, MORNING)).toBe(3)
  const none = say(other, MORNING, null)
  expect(feelingOf(none.rows, MORNING)).toBeNull()
  expect(saveFeeling(none, { ...MORNING, value: null })).toEqual([])
  expect(saveFeeling(startedWorld(), { ...MORNING, value: null })).toEqual([])
  expect(feelingOf(say(none, MORNING, 3).rows, MORNING)).toBe(3)
})

test('two laptops make one log', () => {
  const world = startedWorld()
  const both = after(after(world, saveFeeling(world, { ...MORNING, value: 2 })), saveFeeling(world, { ...MORNING, value: 4 }))
  expect(logsOn(both.rows, 'mood', TODAY)).toHaveLength(1)
})

test('it belongs to the day of the check-in, also when that is over', () => {
  const { rows } = say(startedWorld(), { ...EVENING, day: YESTERDAY }, 4)
  expect(feelingOf(rows, { ...EVENING, day: YESTERDAY })).toBe(4)
  expect(feelingOf(rows, EVENING)).toBeNull()
  expect(logsOn(rows, 'mood', YESTERDAY)[0]?.at).toBe('2027-03-09T12:00:00.000Z')
  expect(saveFeeling(startedWorld(), { ...MORNING, day: '2027-03-11', value: 4 })).toEqual([])
})

test('only the numbers 1 to 5 are answers', () => {
  for (const value of [0, 6, 2.5, Number.NaN]) expect(saveFeeling(startedWorld(), { ...MORNING, value })).toEqual([])
  expect([1, 5].map((value) => feelingOf(say(startedWorld(), MORNING, value).rows, MORNING))).toEqual([1, 5])
})

test('Undo brings back the answer before', () => {
  const once = say(startedWorld(), MORNING, 2)
  const step = saveFeeling(once, { ...MORNING, value: 5 })
  const twice = after(once, step)
  expect(feelingOf(after(twice, undo(twice, step)).rows, MORNING)).toBe(2)
  const first = saveFeeling(startedWorld(), { ...MORNING, value: 5 })
  const there = after(startedWorld(), first)
  expect(feelingOf(after(there, undo(there, first)).rows, MORNING)).toBeNull()
})
