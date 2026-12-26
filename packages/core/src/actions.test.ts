import { describe, expect, test } from 'vitest'
import {
  addItem,
  changeItem,
  changeProfile,
  finishItem,
  logMetric,
  noteError,
  removeItem,
  removeLog,
  reopenItem,
  snoozeItem,
  type ItemFields,
  type NewLog,
} from './actions.ts'
import { undo, type World } from './changes.ts'
import { sumOn } from './logged.ts'
import type { Item, Log } from './rows.ts'
import { findMetric } from './start.ts'
import { after, makeWorld, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

const items = (world: World) => [...world.rows.items.values()]
const only = (world: World): Item => items(world)[0]!
const logs = (world: World) => [...world.rows.logs.values()].filter((log) => !log.deleted_at)
const metric = (world: World, key: Parameters<typeof findMetric>[1]) => findMetric(world.rows, key)!.id

/** A world with one item in it. It is Wednesday, 10 March 2027, 09:00. */
const withItem = (fields: ItemFields = {}, now?: string) => {
  const world = startedWorld(now ? { now } : {})
  return after(world, addItem(world, { title: 'Gym', day: TODAY, ...fields }))
}
const withWorkout = (fields: ItemFields = {}) => {
  const world = withItem({ start_min: h(14), length_min: 60, ...fields })
  return after(world, changeItem(world, { id: only(world).id, metric_id: metric(world, 'workout_min') }))
}
const finish = (world: World) => after(world, finishItem(world, { id: only(world).id }))
const change = (world: World, fields: ItemFields) => after(world, changeItem(world, { id: only(world).id, ...fields }))
const reopen = (world: World) => after(world, reopenItem(world, { id: only(world).id }))

describe('adding an item', () => {
  test('with a time is fixed, without one it is for any time of the day', () => {
    expect(only(withItem({ start_min: h(18), length_min: 60 }))).toMatchObject({
      title: 'Gym',
      day: TODAY,
      timing: 'fixed',
      start_min: h(18),
      length_min: 60,
      status: 'open',
    })
    expect(only(withItem())).toMatchObject({ timing: 'anytime', start_min: null })
  })

  test('without a day is a quick task, and that has no time', () => {
    expect(only(withItem({ day: null, start_min: h(18), timing: 'fixed' }))).toMatchObject({
      day: null,
      timing: 'anytime',
      start_min: null,
    })
  })

  test.each<[string, ItemFields, Partial<Item>]>([
    ['below zero', { amount: -5 }, { amount: null }],
    ['nothing', { amount: 0 }, { amount: null }],
    ['not a number', { amount: Number.NaN, length_min: Number.NaN, start_min: Number.NaN }, { amount: null, length_min: null, start_min: null }],
    ['far too much', { amount: 5_000_000 }, { amount: 1_000_000 }],
    ['days ago', { start_min: -5000 }, { start_min: 760 }],
    ['past midnight', { timing: 'flexible', window_from: h(20), window_to: h(25) }, { window_from: h(20), window_to: h(1) }],
    ['half a minute', { timing: 'flexible', window_from: h(9) + 0.4, window_to: h(12) - 0.4 }, { window_from: h(9), window_to: h(12) }],
  ])('never gets a number that the database refuses: %s', (_, fields, wanted) => {
    expect(only(withItem(fields))).toMatchObject(wanted)
  })

  test('takes a note of any kind, but not without an end', () => {
    expect(only(withItem({ note: 'One\n\n  Two\u0000' })).note).toBe('One\n\n  Two')
    expect(only(withItem({ note: 'x'.repeat(30_000) })).note).toHaveLength(20_000)
  })

  test('goes to the end of its day', () => {
    let world = startedWorld()
    for (const title of ['One', 'Two']) world = after(world, addItem(world, { title, day: TODAY }))
    world = after(world, addItem(world, { title: 'Other day', day: '2027-03-11' }))
    expect(items(world).map(({ title, sort }) => [title, sort])).toEqual([
      ['One', 1],
      ['Two', 2],
      ['Other day', 1],
    ])
  })

  test('needs a title, and a long one is cut', () => {
    const world = startedWorld()
    expect(addItem(world, { title: ' \n ' })).toEqual([])
    expect(only(withItem({ title: '  Buy \n milk\u0000 ' })).title).toBe('Buy milk')
    expect(only(withItem({ title: 'a'.repeat(299) + '🎂' })).title).toBe('a'.repeat(299) + '\uFFFD')
  })

  test('never sends numbers the database would refuse', () => {
    expect(only(withItem({ start_min: h(18) + 0.4, length_min: 0 }))).toMatchObject({ start_min: h(18), length_min: 1 })
    expect(only(withItem({ start_min: h(25), length_min: 5000 }))).toMatchObject({ start_min: h(1), length_min: 1440 })
  })
})

const AFTERNOON = { timing: 'flexible', window_from: h(12), window_to: h(18) } as const

/** Where something for the afternoon lands at this time of the day, with these on the list already. */
const lands = (clock: string, taken: [from: number, length?: number][], fields: ItemFields = {}): number | null => {
  let world = startedWorld({ now: `2027-03-10T${clock}:00.000Z` })
  const day = fields.day ?? TODAY
  for (const [start_min, length_min = null] of taken) {
    world = after(world, addItem(world, { title: 'Taken', day, start_min, length_min }))
  }
  world = after(world, addItem(world, { title: 'Gym', day, length_min: 60, ...AFTERNOON, ...fields }))
  return items(world).at(-1)!.start_min
}

describe('a flexible item', () => {
  test('takes the first free gap in its window', () => {
    expect(lands('09:00', [])).toBe(h(12))
    expect(lands('09:00', [[h(8), 60]])).toBe(h(12))
    expect(lands('09:00', [[h(11), 90]])).toBe(h(12, 30))
    expect(lands('09:00', [[h(12), 60], [h(13, 30), 60]])).toBe(h(14, 30))
    expect(lands('09:00', [[h(12), 60], [h(14), 60]])).toBe(h(13))
    expect(lands('09:00', [[h(14), 60], [h(12)]])).toBe(h(12, 30))
  })

  test('starts at a time that is easy to read', () => {
    expect(lands('09:00', [[h(12), 52]])).toBe(h(12, 55))
  })

  test('is never planned into the past', () => {
    expect(lands('13:05', [])).toBe(h(13, 15))
    expect(lands('13:15', [])).toBe(h(13, 15))
    expect(lands('13:05', [[h(13), 60]])).toBe(h(14))
  })

  test('takes the last place that still fits when it gets late', () => {
    expect(lands('17:20', [])).toBe(h(17))
    expect(lands('17:20', [], { length_min: 7 * 60 })).toBe(h(17, 30))
    expect(lands('19:00', [])).toBe(h(12))
  })

  test('lies over something else when there is no gap at all', () => {
    expect(lands('09:00', [[h(12), 6 * 60]])).toBe(h(12))
  })

  test('does not look at the clock on another day', () => {
    expect(lands('13:05', [[h(12), 30]], { day: '2027-03-11' })).toBe(h(12, 30))
  })

  test('may use the time of something that is done already', () => {
    const world = finish(withItem({ start_min: h(12), length_min: 60 }))
    expect(items(after(world, addItem(world, { title: 'Walk', day: TODAY, ...AFTERNOON }))).at(-1)!.start_min).toBe(h(12))
  })

  test('looks for a new time when its window or its length changes', () => {
    const world = withItem({ length_min: 60, ...AFTERNOON })
    expect(only(change(world, { window_from: h(18), window_to: h(22) }))).toMatchObject({ start_min: h(18), window_to: h(22) })
    expect(only(change(change(world, { start_min: h(17) }), { length_min: 120 }))).toMatchObject({ timing: 'flexible', start_min: h(12) })
    expect(only(change(change(world, { start_min: h(15) }), { length_min: 120 })).start_min).toBe(h(15))
  })

  test('looks for a time when it is made flexible with one that lies outside', () => {
    expect(only(withItem({ ...AFTERNOON, start_min: h(9) }))).toMatchObject({ timing: 'flexible', start_min: h(12) })
  })

  test('is never in its own way', () => {
    const world = withItem({ start_min: h(11, 30), length_min: 60 })
    expect(only(change(world, AFTERNOON)).start_min).toBe(h(12))
  })

  test('understands a window that was given the wrong way round', () => {
    const world = withItem({ timing: 'flexible', window_from: h(18), window_to: h(12) })
    expect(only(world)).toMatchObject({ window_from: h(12), window_to: h(18), start_min: h(12) })
  })
})

describe('changing an item', () => {
  test('saves only what is different', () => {
    const world = withItem({ start_min: h(14), length_min: 60 })
    expect(changeItem(world, { id: only(world).id, title: 'Gym', length_min: 90 })).toEqual([
      { op: 'set', table: 'items', id: only(world).id, before: { length_min: 60 }, after: { length_min: 90 } },
    ])
  })

  test('to no time takes the window away too', () => {
    const world = withItem({ start_min: h(14), ...AFTERNOON })
    expect(only(change(world, { start_min: null }))).toMatchObject({
      timing: 'anytime',
      start_min: null,
      window_from: null,
      window_to: null,
    })
  })

  test('stays flexible inside its window and becomes fixed outside of it', () => {
    const world = withItem({ start_min: h(14), length_min: 60, ...AFTERNOON })
    expect(only(change(world, { start_min: h(17) }))).toMatchObject({ timing: 'flexible', start_min: h(17), window_to: h(18) })
    expect(only(change(world, { start_min: h(17, 30) }))).toMatchObject({ timing: 'fixed', start_min: h(17, 30), window_to: null })
    expect(only(change(world, { start_min: h(9) }))).toMatchObject({ timing: 'fixed', start_min: h(9), window_from: null })
  })

  test('a window can go past midnight', () => {
    const world = withItem({ timing: 'flexible', start_min: h(23), window_from: h(22), window_to: h(2) })
    expect(only(change(world, { start_min: h(1) }))).toMatchObject({ timing: 'flexible', start_min: h(1) })
    expect(only(change(world, { start_min: h(3) }))).toMatchObject({ timing: 'fixed', start_min: h(3) })
  })

  test('to another day puts it at the end there', () => {
    let world = startedWorld()
    world = after(world, addItem(world, { title: 'Gym', day: TODAY }))
    for (const title of ['One', 'Two']) world = after(world, addItem(world, { title, day: '2027-03-11' }))
    expect(only(change(world, { day: '2027-03-11' }))).toMatchObject({ day: '2027-03-11', sort: 3 })
  })

  test('keeps the old title when the new one is empty', () => {
    expect(only(change(withItem(), { title: '  ' })).title).toBe('Gym')
  })

  test('of something that is gone does nothing', () => {
    const world = withItem()
    const gone = after(world, removeItem(world, { id: only(world).id }))
    for (const id of [only(world).id, 'never-there']) {
      expect(changeItem(gone, { id, title: 'New' })).toEqual([])
      expect(finishItem(gone, { id })).toEqual([])
      expect(reopenItem(gone, { id })).toEqual([])
      expect(removeItem(gone, { id })).toEqual([])
      expect(snoozeItem(gone, { id })).toEqual([])
    }
  })
})

describe('ticking an item', () => {
  test('marks it as done, and a second tick changes nothing', () => {
    const world = finish(withItem())
    expect(only(world)).toMatchObject({ status: 'done', done_at: '2027-03-10T09:00:00.000Z' })
    expect(finishItem(world, { id: only(world).id })).toEqual([])
  })

  test('logs its length when it counts as minutes', () => {
    const world = finish(withWorkout())
    expect(logs(world)).toMatchObject([
      {
        metric_id: metric(world, 'workout_min'),
        day: TODAY,
        at: '2027-03-10T09:00:00.000Z',
        value: 60,
        source: 'item',
        source_id: only(world).id,
      },
    ])
  })

  test('logs its amount when it counts something else', () => {
    const start = withItem({ title: 'Read 20 pages', amount: 20 })
    const world = finish(after(start, changeItem(start, { id: only(start).id, metric_id: metric(start, 'pages') })))
    expect(logs(world)).toMatchObject([{ metric_id: metric(world, 'pages'), value: 20 }])
  })

  test('logs nothing when nobody knows how much it was', () => {
    expect(logs(finish(withWorkout({ length_min: null })))).toEqual([])
  })

  test('and unticking it hides the log, and ticking again uses the same one', () => {
    const done = finish(withWorkout())
    const open = reopen(done)
    expect(only(open)).toMatchObject({ status: 'open', done_at: null })
    expect(logs(open)).toEqual([])
    const again = finish({ ...open, now: new Date('2027-03-10T10:00:00Z') })
    expect(logs(again)).toMatchObject([{ id: logs(done)[0]!.id, at: '2027-03-10T10:00:00.000Z' }])
    expect(again.rows.logs.size).toBe(1)
  })

  test('on another day counts for that day, at its planned time or at noon', () => {
    const yesterday = { day: '2027-03-09' }
    const done = finish(withWorkout(yesterday))
    expect(only(done).done_at).toBe('2027-03-09T14:00:00.000Z')
    expect(logs(done)).toMatchObject([{ day: '2027-03-09', at: '2027-03-09T14:00:00.000Z' }])
    expect(only(finish(withItem(yesterday))).done_at).toBe('2027-03-09T12:00:00.000Z')
  })

  test('a quick task then belongs to today', () => {
    expect(only(finish(withItem({ day: null })))).toMatchObject({ status: 'done', day: TODAY, sort: 1 })
    const atNight = withItem({ day: null }, '2027-03-11T01:30:00.000Z')
    expect(only(finish(atNight)).day).toBe(TODAY)
  })

  test('and Undo takes back both, the tick and the log', () => {
    const before = withWorkout()
    const step = finishItem(before, { id: only(before).id })
    const world = after(before, step)
    const back = after(world, undo(world, step))
    expect(back.rows.items).toEqual(before.rows.items)
    expect(logs(back)).toEqual([])
  })
})

const tickAt = (world: World, at: number) => after(world, finishItem(world, { id: items(world)[at]!.id }))
const openAt = (world: World, at: number) => after(world, reopenItem(world, { id: items(world)[at]!.id }))
/** Half an hour that was tapped, and a line of one hour that is ticked after it. */
const withHour = (key: 'calm_min' | 'workout_min') => {
  const world = startedWorld()
  const planned = after(world, addItem(world, { title: 'Gym', day: TODAY, length_min: 60, metric_id: metric(world, key) }))
  return finish(after(planned, logMetric(planned, { metric: key, value: 30 })))
}

describe('what a card has counted already', () => {
  const total = (world: World, key: Parameters<typeof findMetric>[1] = 'pages') => sumOn(world.rows, key, TODAY)
  const lines = (...amounts: number[]) =>
    amounts.reduce((world, amount) => after(world, addItem(world, { title: `Read ${amount} pages`, day: TODAY, amount, metric_id: metric(world, 'pages') })), startedWorld())
  const read = (world: World, value: number) => after(world, logMetric(world, { metric: 'pages', value }))

  test('is not counted a second time by the line: it logs only what is still missing', () => {
    expect(total(tickAt(read(lines(20), 12), 0))).toBe(20)
    expect(total(tickAt(read(lines(20), 20), 0))).toBe(20)
    expect(total(tickAt(read(lines(20), 35), 0))).toBe(35)
    expect(total(tickAt(lines(20), 0))).toBe(20)
  })

  test('counts for one line only, in whatever order they are ticked', () => {
    const world = read(lines(20, 10), 20)
    expect(total(tickAt(tickAt(world, 0), 1))).toBe(30)
    expect(total(tickAt(tickAt(world, 1), 0))).toBe(30)
    expect(total(tickAt(tickAt(read(lines(20, 10), 25), 0), 1))).toBe(30)
  })

  test('stays when the line is opened again, and is not lost by a second tick', () => {
    const world = tickAt(read(lines(20), 12), 0)
    expect(total(openAt(world, 0))).toBe(12)
    expect(total(tickAt(openAt(world, 0), 0))).toBe(20)
  })

  test('that comes after the tick is on top of it, also when the line changes later', () => {
    const world = read(tickAt(read(lines(20), 12), 0), 10)
    expect(total(world)).toBe(30)
    const { id } = items(world)[0]!
    expect(total(after(world, changeItem(world, { id, title: 'Read in bed', start_min: h(8) })))).toBe(30)
    // 30 pages now, and 22 of them were read on the card.
    expect(total(after(world, changeItem(world, { id, amount: 30 })))).toBe(30)
    expect(total(after(world, changeItem(world, { id, amount: 40 })))).toBe(40)
  })

  test('and was taken away again counts as nothing', () => {
    const world = openAt(read(tickAt(lines(20), 0), -5), 0)
    expect(total(world)).toBe(-5)
    expect(total(tickAt(world, 0))).toBe(15)
  })

  test('is the same for calm minutes, but a walk is not the gym', () => {
    expect(total(withHour('calm_min'), 'calm_min')).toBe(60)
    expect(total(withHour('workout_min'), 'workout_min')).toBe(90)
  })

  test('on another day counts for that day', () => {
    const world = read(lines(20), 20)
    const { id } = items(world)[0]!
    const moved = after(world, changeItem(world, { id, day: '2027-03-09' }))
    expect(sumOn(tickAt(moved, 0).rows, 'pages', '2027-03-09')).toBe(20)
  })
})

describe('an item that is done', () => {
  test('takes its log along when it changes', () => {
    const done = finish(withWorkout())
    expect(logs(change(done, { length_min: 90 }))[0]?.value).toBe(90)
    expect(logs(change(done, { metric_id: metric(done, 'calm_min') }))[0]?.metric_id).toBe(metric(done, 'calm_min'))
    expect(logs(change(done, { metric_id: null }))).toEqual([])
    expect(logs(change(done, { day: '2027-03-09' }))[0]).toMatchObject({ day: '2027-03-09', at: '2027-03-09T14:00:00.000Z' })
  })

  test('keeps the time at which it was done when only its title changes', () => {
    const done = finish(withWorkout())
    const later = change({ ...done, now: new Date('2027-03-10T12:00:00Z') }, { title: 'Gym with a friend' })
    expect(only(later).done_at).toBe('2027-03-10T09:00:00.000Z')
  })

  test('gives its log an amount it did not have before', () => {
    expect(logs(change(finish(withWorkout({ length_min: null })), { length_min: 45 }))[0]?.value).toBe(45)
  })

  test('hides its log when it is removed, and Undo brings both back', () => {
    const done = finish(withWorkout())
    const step = removeItem(done, { id: only(done).id })
    const gone = after(done, step)
    expect(only(gone).deleted_at).toBe('2027-03-10T09:00:00.000Z')
    expect(logs(gone)).toEqual([])
    expect(after(gone, undo(gone, step)).rows).toEqual(done.rows)
  })
})

test('"later" hides a quick task until tomorrow', () => {
  const world = withItem({ day: null }, '2027-03-11T01:30:00.000Z')
  expect(only(after(world, snoozeItem(world, { id: only(world).id }))).snoozed_until).toBe('2027-03-11')
})

/** Counts something in Tokyo and gives back what was saved. */
const count = (input: NewLog): Log => {
  const world = startedWorld({ timezone: 'Asia/Tokyo' })
  return logs(after(world, logMetric(world, input)))[0]!
}

describe('counting something', () => {
  test('today happens now', () => {
    expect(count({ metric: 'water_ml', value: 250 })).toMatchObject({
      day: TODAY,
      at: '2027-03-10T09:00:00.000Z',
      value: 250,
      source: 'tap',
    })
  })

  test('on another day happens at noon there', () => {
    expect(count({ metric: 'water_ml', value: 250, day: '2027-03-08' })).toMatchObject({
      day: '2027-03-08',
      at: '2027-03-08T03:00:00.000Z',
    })
  })

  test('can say more, and where it came from', () => {
    const sleep = { metric: 'sleep_min', value: 450, meta: { from: h(23, 30), to: h(7) }, source: 'text' } as const
    expect(count(sleep)).toMatchObject({ value: 450, meta: { from: 1410, to: 420 }, source: 'text' })
  })

  test('can be taken away again', () => {
    const world = startedWorld()
    const there = after(world, logMetric(world, { metric: 'water_ml', value: 250 }))
    const { id } = logs(there)[0]!
    const gone = after(there, removeLog(there, { id }))
    expect(logs(gone)).toEqual([])
    expect(removeLog(gone, { id })).toEqual([])
  })

  test('needs a number, and a metric that exists', () => {
    expect(logMetric(startedWorld(), { metric: 'water_ml', value: Number.NaN })).toEqual([])
    expect(logMetric(startedWorld(), { metric: 'water_ml', value: 2_000_000 })).toEqual([])
    expect(logMetric(makeWorld(), { metric: 'water_ml', value: 250 })).toEqual([])
  })
})

test('the settings are changed in the profile', () => {
  const world = startedWorld()
  const [profile] = after(world, changeProfile(world, { color: 'gold', sound: false })).rows.profiles.values()
  expect(profile).toMatchObject({ color: 'gold', sound: false, less_motion: false })
  expect(changeProfile(world, { color: 'phthalo' })).toEqual([])
})

test('an error is noted, and cut to what the database takes', () => {
  const world = startedWorld()
  const note = { message: 'x'.repeat(3000), stack: 'y'.repeat(9000), place: 'z'.repeat(400), version: '1' }
  const [error] = after(world, noteError(world, note)).rows.client_errors.values()
  expect(error).toMatchObject({ at: '2027-03-10T09:00:00.000Z', version: '1' })
  expect([error?.message.length, error?.stack.length, error?.place.length]).toEqual([2000, 8000, 300])
  expect([...after(world, noteError(world, { ...note, message: '' })).rows.client_errors.values()][0]?.message).toBe('Unknown')
  // A database can't keep this character in a text.
  expect([...after(world, noteError(world, { ...note, message: 'Bad \u0000 file' })).rows.client_errors.values()][0]?.message).toBe('Bad  file')
})
