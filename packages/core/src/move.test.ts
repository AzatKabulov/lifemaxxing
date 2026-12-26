import { describe, expect, test } from 'vitest'
import { addItem, finishItem, removeItem, type ItemFields } from './actions.ts'
import type { World } from './changes.ts'
import { linesOf } from './lines.ts'
import { moveItem, placeBeside, startAt, type Place } from './move.ts'
import { after, startedWorld } from './testing.ts'
import { formatClock } from './time.ts'

const TODAY = '2027-03-10'

/** "14:00 60 Gym" is a line with a time and a length, "Read" is for any time of the day. */
const line = (text: string): ItemFields & { title: string } => {
  const [, hours, minutes, length, title] = /^(?:(\d+):(\d+) (?:(\d+) )?)?(.+)$/.exec(text)!
  return {
    title: title!,
    day: TODAY,
    ...(hours && { start_min: Number(hours) * 60 + Number(minutes) }),
    ...(length && { length_min: Number(length) }),
  }
}
const planned = (clock: string, ...lines: (string | ItemFields & { title: string })[]): World => {
  let world = startedWorld({ now: `2027-03-10T${clock}:00.000Z` })
  for (const one of lines) world = after(world, addItem(world, typeof one === 'string' ? line(one) : { day: TODAY, ...one }))
  return world
}
const find = (world: World, title: string) => [...world.rows.items.values()].find((item) => item.title === title)!
const idOf = (world: World, title: string) => find(world, title).id
const move = (world: World, title: string, to: Place) => after(world, moveItem(world, { id: idOf(world, title), to }))
const finish = (world: World, title: string) => after(world, finishItem(world, { id: idOf(world, title) }))
/** The day as text: "14:00 Gym", and "Read" without a time. */
const list = (world: World, day = TODAY) =>
  linesOf(world.rows, day).map(({ title, start_min }) => (start_min === null ? title : `${formatClock(start_min)} ${title}`))

/** Drops a line before another one, or at the end of a group, and gives back its new time. */
const drop = (world: World, title: string, group: 'morning' | 'anytime' | 'afternoon' | 'evening', before?: string) => {
  const to = { group, before: before ? idOf(world, before) : null }
  const { start_min } = find(move(world, title, to), title)
  return start_min === null ? null : formatClock(start_min)
}

describe('dropping a line', () => {
  test('between two others puts it right after the first one', () => {
    expect(drop(planned('06:00', '9:00 60 Work', '15:00 60 Gym', '11:30 Call'), 'Gym', 'morning', 'Call')).toBe('10:00')
    expect(drop(planned('06:00', '9:00 50 Work', '15:00 60 Gym', '11:30 Call'), 'Gym', 'morning', 'Call')).toBe('09:50')
  })

  test('between two that touch puts it halfway, so it stays between them', () => {
    const world = planned('06:00', '9:00 60 Work', '10:00 60 Call', '15:00 60 Gym')
    expect(drop(world, 'Gym', 'morning', 'Call')).toBe('09:30')
    const close = planned('06:00', '9:02 Tea', '9:04 Bread', '15:00 Gym')
    expect(list(move(close, 'Gym', { group: 'morning', before: idOf(close, 'Bread') }))).toEqual(['09:02 Tea', '09:02 Gym', '09:04 Bread'])
  })

  test('between two at the same time keeps it between them', () => {
    const world = planned('06:00', '9:00 Tea', '9:00 Bread', '15:00 Gym')
    expect(list(move(world, 'Gym', { group: 'morning', before: idOf(world, 'Bread') }))).toEqual(['09:00 Tea', '09:00 Gym', '09:00 Bread'])
  })

  test('at the end of a group puts it after the last one, at the next quarter of an hour', () => {
    expect(drop(planned('06:00', '9:00 50 Work', '15:00 60 Gym'), 'Gym', 'morning')).toBe('10:00')
    expect(drop(planned('06:00', '22:30 5 Close', '15:00 60 Gym'), 'Gym', 'evening')).toBe('22:45')
  })

  test('at the end stays inside its group, also when the last one is longer than that', () => {
    expect(drop(planned('06:00', '11:00 90 Work', '15:00 60 Gym'), 'Gym', 'morning')).toBe('11:30')
    expect(drop(planned('06:00', '11:50 Work', '15:00 60 Gym'), 'Gym', 'morning')).toBe('11:55')
    expect(drop(planned('06:00', '3:30 60 Film', '15:00 60 Gym'), 'Gym', 'evening')).toBe('03:45')
  })

  test('before the first one ends when that one starts', () => {
    expect(drop(planned('06:00', '9:00 60 Work', '15:00 45 Gym'), 'Gym', 'morning', 'Work')).toBe('08:15')
    expect(drop(planned('06:00', '9:00 60 Work', '15:00 Gym'), 'Gym', 'morning', 'Work')).toBe('08:30')
  })

  test('before the first one stays inside its group', () => {
    expect(drop(planned('06:00', '12:20 60 Lunch', '9:00 60 Gym'), 'Gym', 'afternoon', 'Lunch')).toBe('12:00')
    const world = planned('06:00', '12:00 60 Lunch', '9:00 60 Gym')
    expect(list(move(world, 'Gym', { group: 'afternoon', before: idOf(world, 'Lunch') }))).toEqual(['12:00 Gym', '12:00 Lunch'])
  })

  test('into an empty part of the day takes a usual time', () => {
    const world = planned('06:00', 'Read')
    expect(drop(world, 'Read', 'morning')).toBe('09:00')
    expect(drop(world, 'Read', 'afternoon')).toBe('14:00')
    expect(drop(world, 'Read', 'evening')).toBe('19:00')
  })

  test('into an empty part of today that is running takes the next quarter of an hour', () => {
    expect(drop(planned('09:20', 'Read'), 'Read', 'morning')).toBe('09:30')
    expect(drop(planned('11:50', 'Read'), 'Read', 'morning')).toBe('11:45')
    expect(drop(planned('21:01', 'Read'), 'Read', 'evening')).toBe('21:15')
    expect(drop(planned('13:00', 'Read'), 'Read', 'morning')).toBe('09:00')
    expect(drop(planned('09:20', { title: 'Read', day: '2027-03-11' }), 'Read', 'morning')).toBe('09:00')
  })

  test('into anytime takes the time away and keeps the place', () => {
    const world = planned('06:00', '9:00 60 Work', 'Read', 'Walk')
    expect(list(move(world, 'Work', { group: 'anytime', before: idOf(world, 'Read') }))).toEqual(['Work', 'Read', 'Walk'])
    expect(list(move(world, 'Work', { group: 'anytime', before: idOf(world, 'Walk') }))).toEqual(['Read', 'Work', 'Walk'])
    expect(list(move(world, 'Work', { group: 'anytime', before: null }))).toEqual(['Read', 'Walk', 'Work'])
  })

  test('inside anytime changes the order', () => {
    const world = planned('06:00', 'Read', 'Walk', 'Stretch')
    expect(list(move(world, 'Stretch', { group: 'anytime', before: idOf(world, 'Read') }))).toEqual(['Stretch', 'Read', 'Walk'])
    expect(list(move(world, 'Read', { group: 'anytime', before: null }))).toEqual(['Walk', 'Stretch', 'Read'])
  })

  test('onto another day keeps its time', () => {
    const there = move(planned('06:00', '14:00 60 Gym', 'Read'), 'Gym', { day: '2027-03-12' })
    expect(list(there)).toEqual(['Read'])
    expect(list(there, '2027-03-12')).toEqual(['14:00 Gym'])
  })

  test('where it already is changes nothing', () => {
    const world = planned('06:00', '9:00 60 Work', '11:30 Call', '11:40 Mail', 'Read', 'Walk')
    const stay = (title: string, to: Place) => expect(moveItem(world, { id: idOf(world, title), to })).toEqual([])
    stay('Call', { group: 'morning', before: idOf(world, 'Mail') })
    stay('Call', { group: 'morning', before: idOf(world, 'Call') })
    stay('Mail', { group: 'morning', before: null })
    stay('Walk', { group: 'anytime', before: null })
    stay('Call', { day: TODAY })
  })

  test('does not look at lines that are done, because they are folded away', () => {
    const world = planned('06:00', '9:00 60 Work', '10:30 Call', '15:00 60 Gym')
    const done = finish(world, 'Work')
    expect(drop(done, 'Gym', 'morning', 'Call')).toBe('09:30')
  })

  test('keeps a flexible line flexible inside its window, and makes it fixed outside', () => {
    const gym = { title: 'Gym', timing: 'flexible', length_min: 60, window_from: 12 * 60, window_to: 18 * 60 } as const
    const world = planned('06:00', gym, '15:00 60 Call')
    expect(find(move(world, 'Gym', { group: 'afternoon', before: null }), 'Gym')).toMatchObject({ timing: 'flexible', start_min: 16 * 60 })
    expect(find(move(world, 'Gym', { group: 'evening', before: null }), 'Gym')).toMatchObject({ timing: 'fixed', window_from: null })
  })

  test('does nothing when the line or the place is gone', () => {
    const world = planned('06:00', 'Read', 'Walk', '9:00 60 Work')
    const gone = after(world, removeItem(world, { id: idOf(world, 'Work') }))
    const top = { group: 'anytime', before: idOf(world, 'Read') } as const
    expect(moveItem(gone, { id: idOf(world, 'Work'), to: top })).toEqual([])
    expect(moveItem(gone, { id: 'never-there', to: top })).toEqual([])
    expect(moveItem(gone, { id: idOf(world, 'Read'), to: { group: 'morning', before: idOf(world, 'Work') } })).toEqual([])
  })
})

test('the time is known before it is dropped', () => {
  const world = planned('06:00', '9:00 60 Work', 'Read')
  expect(startAt(world, idOf(world, 'Read'), { group: 'morning', before: null })).toBe(10 * 60)
  expect(startAt(world, idOf(world, 'Work'), { group: 'anytime', before: null })).toBeNull()
})

test('many moves around the same place keep the order', () => {
  let world = planned('06:00', 'One', 'Two', 'Three')
  for (let i = 0; i < 100; i++) {
    const [, second, third] = linesOf(world.rows, TODAY)
    world = move(world, third!.title, { group: 'anytime', before: second!.id })
    expect(linesOf(world.rows, TODAY).map(({ id }) => id).slice(1)).toEqual([third!.id, second!.id])
  }
})

/** Presses the key until nothing moves any more, and gives back every list on the way. */
const steps = (start: World, title: string, by: 1 | -1) => {
  const seen: string[][] = []
  let world = start
  for (let to = placeBeside(world, idOf(world, title), by); to; to = placeBeside(world, idOf(world, title), by)) {
    world = move(world, title, to)
    seen.push(list(world))
  }
  return seen
}

describe('moving with the keys', () => {
  test('goes one line down at a time, and at the end of a group into the next one', () => {
    expect(steps(planned('06:00', '9:00 60 Work', '11:00 Call', 'Read', '14:00 Gym'), 'Work', 1)).toEqual([
      ['11:00 Call', '11:30 Work', 'Read', '14:00 Gym'],
      ['11:00 Call', 'Work', 'Read', '14:00 Gym'],
      ['11:00 Call', 'Read', 'Work', '14:00 Gym'],
      ['11:00 Call', 'Read', '13:00 Work', '14:00 Gym'],
      ['11:00 Call', 'Read', '14:00 Gym', '14:30 Work'],
      ['11:00 Call', 'Read', '14:00 Gym', '19:00 Work'],
    ])
  })

  test('is not for quick tasks and not for lines that are done', () => {
    const world = planned('06:00', '9:00 60 Work', { title: 'Buy milk', day: null }, 'Read')
    const done = finish(world, 'Work')
    expect(placeBeside(done, idOf(done, 'Work'), 1)).toBeNull()
    expect(placeBeside(done, idOf(done, 'Buy milk'), 1)).toBeNull()
  })

  test('goes one line up at a time, and from the top of a group into the one before', () => {
    expect(steps(planned('06:00', '9:00 60 Work', 'Read', '14:00 Gym'), 'Gym', -1)).toEqual([
      ['09:00 Work', 'Read', 'Gym'],
      ['09:00 Work', 'Gym', 'Read'],
      ['09:00 Work', '10:00 Gym', 'Read'],
      ['08:30 Gym', '09:00 Work', 'Read'],
    ])
  })
})
