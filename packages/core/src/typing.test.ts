import { describe, expect, test } from 'vitest'
import { addItem, changeItem, changeProfile, finishItem, type ItemFields } from './actions.ts'
import { changeSettings } from './cards.ts'
import { undo, type World } from './changes.ts'
import { addHabit, type NewHabit } from './habit-actions.ts'
import { habitDay, habitsOf } from './habits.ts'
import type { Item } from './rows.ts'
import { findArea, findMetric } from './start.ts'
import { after, startedWorld } from './testing.ts'
import { understand } from './typing.ts'

// Wednesday, 10 March 2027, 09:00. The lines are what is shown while typing, worked out from what would be saved.
const TODAY = '2027-03-10'
const FRIDAY = '2027-03-12'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

const read = (text: string, world: World = startedWorld(), day = TODAY) => understand(world, { text, day }).lines
const problem = (text: string, world: World = startedWorld(), day = TODAY) => understand(world, { text, day }).problem
/** Typed where things without a day have a place of their own. */
const loose = (text: string) => understand(startedWorld(), { text, day: TODAY, loose: true })
/** The world after this text was typed. */
const typed = (text: string, world: World = startedWorld(), day = TODAY) => after(world, understand(world, { text, day }).changes)
const items = (world: World) => [...world.rows.items.values()]
const item = (text: string, world?: World): Item => items(typed(text, world)).at(-1)!
const logs = (world: World) => [...world.rows.logs.values()].filter((log) => !log.deleted_at)
const planned = (...lines: (ItemFields & { title: string })[]) => {
  let world = startedWorld()
  for (const line of lines) world = after(world, addItem(world, { day: TODAY, ...line }))
  return world
}

describe('a time', () => {
  test.each([
    ['call 6pm', 'Call, today 18:00'],
    ['call 6 PM', 'Call, today 18:00'],
    ['call 6:30 pm', 'Call, today 18:30'],
    ['call 6:30 p.m.', 'Call, today 18:30'],
    ['call 12am', 'Call, today 00:00'],
    ['call 12 pm', 'Call, today 12:00'],
    ['call 18:00', 'Call, today 18:00'],
    ['call 18.30', 'Call, today 18:30'],
    ['call at 6.30', 'Call, today 18:30'],
    ['call for 7pm', 'Call, today 19:00'],
    ['18:00 call', 'Call, today 18:00'],
    ['call at noon', 'Call, today 12:00'],
    ['call at midnight', 'Call, today 00:00'],
    ['call @ 6pm', 'Call, today 18:00'],
    ['call around 6pm', 'Call, today 18:00'],
    ["call at 6 o'clock", 'Call, today 18:00'],
  ])('%s', (text, line) => expect(read(text)).toEqual([line]))
})

describe('an hour alone', () => {
  test.each([
    ['call at 1', 'Call, today 13:00'],
    ['call at 7', 'Call, today 19:00'],
    ['call at 6:30', 'Call, today 18:30'],
    ['call at 8', 'Call, today 08:00'],
    ['call at 12', 'Call, today 12:00'],
    ['call at 17', 'Call, today 17:00'],
    ['call at 6 in the morning', 'Call, today 06:00'],
    ['call at 9 in the evening', 'Call, today 21:00'],
    ['call tonight at 8', 'Call, today 20:00'],
    ['call tonight at 1', 'Call, today 01:00'],
    ['breakfast at 7', 'Breakfast, today 07:00'],
    ['wake up at 6', 'Wake up, today 06:00'],
    ['dinner at 8', 'Dinner, today 20:00'],
    ['go to bed at 11', 'Go to bed, today 23:00'],
  ])('%s', (text, line) => expect(read(text)).toEqual([line]))

  test('with minutes and without "at" is meant as it is written on a 24-hour clock', () => {
    expect(read('morning start 7:00')).toEqual(['Morning start, today 07:00'])
    expect(read('call 06:30')).toEqual(['Call, today 06:30'])
    expect(read('call 3:30')).toEqual(['Call, today 15:30'])
    expect(read('call 03:30')).toEqual(['Call, today 03:30'])
    const world = startedWorld()
    const with12 = after(world, changeProfile(world, { clock_24h: false }))
    expect(read('call 7:00', with12)).toEqual(['Call, today 7:00 pm'])
  })
})

test.each(['read 20 pages', 'buy 2 tickets', 'buy milk 2.50', 'order pizza for 4', 'watch 2-3 episodes', 'run 5 km', 'fix 404 page', 'call 25:00', 'call 12:75', 'call 13pm', 'travel 48 h', 'wait 0 min', 'call 30 february'])(
  'a number without a sign of time stays in the title: %s',
  (text) => {
    expect(item(text)).toMatchObject({ title: text.charAt(0).toUpperCase() + text.slice(1), start_min: null })
  },
)

describe('from one time to another', () => {
  test.each([
    ['call 2-3pm', 'Call, today 14:00, 60 min'],
    ['call 2 - 3 pm', 'Call, today 14:00, 60 min'],
    ['call 11-1pm', 'Call, today 11:00, 2 h'],
    ['call 14:00 to 15:30', 'Call, today 14:00, 90 min'],
    ['call 14:00-15:30', 'Call, today 14:00, 90 min'],
    ['call from 9 to 5', 'Call, today 09:00, 8 h'],
    ['call from 2 to 3', 'Call, today 14:00, 60 min'],
    ['call from 9 to 11 in the evening', 'Call, today 21:00, 2 h'],
    ['call 6:30-7:15', 'Call, today 06:30, 45 min'],
    ['call 10pm-1am', 'Call, today 22:00, 3 h'],
    ['call 11 to 1am', 'Call, today 23:00, 2 h'],
    ['call from 6 to 7', 'Call, today 18:00, 60 min'],
    ['call from 6:30 to 7:30', 'Call, today 18:30, 60 min'],
    ['call 6 to 7:30', 'Call, today 18:00, 90 min'],
    ['call 14:00 and mail', 'Call and mail, today 14:00'],
    ['call 14:00 and 15:00', 'Call and 15:00, today 14:00'],
  ])('%s', (text, line) => expect(read(text)).toEqual([line]))
})

describe('a length', () => {
  test.each([
    ['call 45 min', 'Call, today, 45 min'],
    ['call 45min', 'Call, today, 45 min'],
    ['call 90 minutes', 'Call, today, 90 min'],
    ['call 1h', 'Call, today, 60 min'],
    ['call 2 hours', 'Call, today, 2 h'],
    ['call 1.5 h', 'Call, today, 90 min'],
    ['call 1,5 h', 'Call, today, 90 min'],
    ['call 1h30', 'Call, today, 90 min'],
    ['call 2 h 15 min', 'Call, today, 2 h 15 min'],
    ['call 1:30 h', 'Call, today, 90 min'],
    ['call for 45 min', 'Call, today, 45 min'],
    ['call for an hour', 'Call, today, 60 min'],
    ['call half an hour', 'Call, today, 30 min'],
    ['call for half an hour at 6pm', 'Call, today 18:00, 30 min'],
    ['call an hour and a half', 'Call, today, 90 min'],
    ['an hour of piano', 'Piano, today, 60 min'],
    ['call 6pm 20 min', 'Call, today 18:00, 20 min'],
  ])('%s', (text, line) => expect(read(text)).toEqual([line]))
})

describe('a day', () => {
  test.each([
    ['call today', 'Call, today'],
    ['call tomorrow', 'Call, tomorrow'],
    ['call tomorrow at 6pm', 'Call, tomorrow 18:00'],
    ['tomorrow 18:00 call', 'Call, tomorrow 18:00'],
    ['call yesterday', 'Call, yesterday'],
    ['call the day after tomorrow', 'Call, Fri 12 Mar'],
    ['call friday', 'Call, Fri 12 Mar'],
    ['call on Friday at 5', 'Call, Fri 12 Mar 17:00'],
    ['fri call 18:00', 'Call, Fri 12 Mar 18:00'],
    ['call next monday', 'Call, Mon 15 Mar'],
    ['call sun', 'Call, Sun 14 Mar'],
    ['call 12 april 10:00', 'Call, Mon 12 Apr 10:00'],
    ['call on April 12th', 'Call, Mon 12 Apr'],
    ['call on the 12th of april', 'Call, Mon 12 Apr'],
    ['call 29 february', 'Call, Tue 29 Feb 2028'],
    ['call 3 march', 'Call, Fri 3 Mar 2028'],
  ])('%s', (text, line) => expect(read(text)).toEqual([line]))

  test('that is a weekday never means today', () => {
    expect(read('call wednesday')).toEqual(['Call, Wed 17 Mar'])
  })

  test('is the open one when nothing is said, but "today" is always the real one', () => {
    expect(read('call 18:00', startedWorld(), FRIDAY)).toEqual(['Call, Fri 12 Mar 18:00'])
    expect(read('call today', startedWorld(), FRIDAY)).toEqual(['Call, today'])
    expect(read('call tomorrow', startedWorld(), FRIDAY)).toEqual(['Call, tomorrow'])
  })

  test('at half past midnight is still the day before', () => {
    expect(read('call tomorrow', startedWorld({ now: '2027-03-11T00:30:00Z' }))).toEqual(['Call, tomorrow'])
    expect(item('call tomorrow', startedWorld({ now: '2027-03-11T00:30:00Z' })).day).toBe('2027-03-11')
  })

  test('can be several weekdays, and each one gets its own line', () => {
    const lines = ['Call, Fri 12 Mar 18:00', 'Call, Mon 15 Mar 18:00', 'Call, Wed 17 Mar 18:00']
    expect(read('call mon, wed and fri 18:00')).toEqual(lines)
    expect(read('call 18:00 Monday, Wednesday, Friday')).toEqual(lines)
    expect(read('call mon/wed/fri 18:00')).toEqual(lines)
    expect(read('call mon wed fri 18:00')).toEqual(lines)
    expect(read('mon, wed, fri call 18:00')).toEqual(lines)
  })

  test('after "by" or "due" is the day it has to be finished, not the one it is planned for', () => {
    expect(read('pay the rent by friday')).toEqual(['Pay the rent, due Fri 12 Mar'])
    expect(item('pay the rent by friday')).toMatchObject({ title: 'Pay the rent', day: null, due_day: FRIDAY })
    expect(read('report 90 min due 12 march')).toEqual(['Report, 90 min, due Fri 12 Mar'])
    expect(item('report tomorrow 10:00 by friday')).toMatchObject({ title: 'Report', day: '2027-03-11', start_min: h(10), due_day: FRIDAY })
    // A time after it belongs to that day too. It stays where it can be read.
    expect(item('hand in the form by friday 12:00')).toMatchObject({ title: 'Hand in the form 12:00', day: null, start_min: null, due_day: FRIDAY })
    expect(item('2 glasses by friday')).toMatchObject({ title: '2 glasses', due_day: FRIDAY })
    expect(read('call by 6 pm')).toEqual(read('call before 6 pm'))
    expect(read('sing stand by me')).toEqual(['Sing stand by me, today'])
  })

  test('is left out where things without a day have a place of their own', () => {
    expect(loose('buy milk, read 30 min').lines).toEqual(['Buy milk', 'Read, 30 min'])
    const [milk] = loose('buy milk').changes
    expect(milk).toMatchObject({ op: 'add', table: 'items', row: { title: 'Buy milk', day: null } })
    // Whatever says when, or was counted, is about the open day as always.
    expect(loose('call 18:00, stretch in the evening, call tomorrow').lines).toEqual(read('call 18:00, stretch in the evening, call tomorrow'))
    expect(loose('2 glasses').lines).toEqual(['Water, 2 glasses'])
    expect(loose('gym done').lines).toEqual(read('gym done'))
    expect(loose('gym every mon').lines).toEqual(read('gym every mon'))
  })

  test('inside other words is not a day', () => {
    expect(read('buy sun cream')).toEqual(['Buy sun cream, today'])
    expect(read('clean the monitor')).toEqual(['Clean the monitor, today'])
  })
})

describe('a part of the day', () => {
  test.each([
    ['call in the morning', 'Call, today 09:00, flexible'],
    ['call in the afternoon', 'Call, today 12:00, flexible'],
    ['call this evening', 'Call, today 18:00, flexible'],
    ['call tonight', 'Call, today 18:00, flexible'],
    ['call tomorrow morning', 'Call, tomorrow 08:00, flexible'],
    ['call friday afternoon for 45 min', 'Call, Fri 12 Mar 12:00, 45 min, flexible'],
    ['call between 14:00 and 16:00', 'Call, today 14:00, flexible'],
    ['call between 2 and 4 pm', 'Call, today 14:00, flexible'],
    ['call between 2-4pm', 'Call, today 14:00, flexible'],
    ['call tomorrow before 07:30', 'Call, tomorrow 05:30, flexible'],
    ['call tomorrow before 1am', 'Call, tomorrow 08:00, flexible'],
    ['call after 6pm', 'Call, today 18:00, flexible'],
    ['call before noon', 'Call, today 09:00, flexible'],
  ])('%s', (text, line) => expect(read(text)).toEqual([line]))

  test('becomes a window, and the first free gap in it', () => {
    const world = planned({ title: 'Lunch', start_min: h(12), length_min: 60 })
    expect(item('call in the afternoon', world)).toMatchObject({
      timing: 'flexible',
      start_min: h(13),
      window_from: h(12),
      window_to: h(18),
    })
  })

  test('at the start of a title stays there', () => {
    expect(read('evening close 22:30')).toEqual(['Evening close, today 22:30'])
  })
})

describe('several things at once', () => {
  test('are split at commas and new lines', () => {
    expect(read('call 18:00, read 20 pages\nbuy milk tomorrow,')).toEqual(['Call, today 18:00', 'Read 20 pages, today', 'Buy milk, tomorrow'])
  })

  test('are one step, so one Undo takes all of it back', () => {
    const world = startedWorld()
    const { changes } = understand(world, { text: 'gym 18:00, 2 glasses, buy milk', day: TODAY })
    const there = after(world, changes)
    expect([items(there).length, logs(there).length]).toEqual([2, 1])
    const back = after(there, undo(there, changes))
    expect(items(back).every((one) => one.deleted_at)).toBe(true)
    expect(logs(back)).toEqual([])
  })

  test('know about each other', () => {
    expect(read('call in the afternoon, mail in the afternoon')).toEqual(['Call, today 12:00, flexible', 'Mail, today 12:30, flexible'])
    expect(typed('6000 steps, 7000 steps').rows.logs.size).toBe(2)
    expect(new Set(logs(typed('6000 steps, 7000 steps')).map((log) => log.created_at)).size).toBe(2)
  })
})

const counts = (text: string) => {
  const world = typed(text)
  const { metric_id, length_min, amount } = items(world).at(-1)!
  return [metric_id && world.rows.metrics.get(metric_id)?.key, length_min, amount]
}

describe('what counts', () => {
  test.each([
    ['gym', ['workout_min', 60, null]],
    ['gym 6pm 90 min', ['workout_min', 90, null]],
    ['morning run', ['workout_min', 30, null]],
    ['yoga', ['workout_min', 30, null]],
    ['meditate', ['calm_min', 10, null]],
    ['deep work', ['focus_min', 90, null]],
    ['read 20 pages', ['pages', null, 20]],
    ['read', [null, null, null]],
    ['run errands', [null, null, null]],
    ['buy gym shoes', [null, null, null]],
    ['pay the gym', [null, null, null]],
    ['call mum', [null, null, null]],
  ])('%s', (text, expected) => expect(counts(text)).toEqual(expected))

  test('is said while typing', () => {
    expect(read('gym 6pm')).toEqual(['Gym, today 18:00, 60 min workout'])
    expect(read('read 20 pages')).toEqual(['Read 20 pages, today'])
  })

  test('has its life area', () => {
    const world = startedWorld()
    expect(item('gym').area_id).toBe(findArea(world.rows, 'body')!.id)
    expect(item('call the bank').area_id).toBeNull()
  })

  test('is remembered from the last time', () => {
    let world = typed('gym 60 min')
    world = after(world, changeItem(world, { id: items(world)[0]!.id, length_min: 75, metric_id: findMetric(world.rows, 'calm_min')!.id }))
    expect(read('GYM tomorrow', world)).toEqual(['GYM, tomorrow, 75 min calm'])
    expect(read('gym tomorrow 30 min', world)).toEqual(['Gym, tomorrow, 30 min calm'])
  })
})

describe('a log', () => {
  test.each([
    ['2 glasses', 'Water, 2 glasses'],
    ['a glass of water', 'Water, 1 glass'],
    ['drank 3 glasses', 'Water, 3 glasses'],
    ['1 bottle', 'Water, 2 glasses'],
    ['300 ml', 'Water, 300 ml'],
    ['0.5 l water', 'Water, 2 glasses'],
    ['water 2 glasses', 'Water, 2 glasses'],
    ['2 cups of water', 'Water, 2 glasses'],
    ['slept 7h30', 'Sleep, 7 h 30 min'],
    ['slept 7:30', 'Sleep, 7 h 30 min'],
    ['slept 5:30', 'Sleep, 5 h 30 min'],
    ['slept 8', 'Sleep, 8 h'],
    ['slept 7.5 hours', 'Sleep, 7 h 30 min'],
    ['slept 23:30 to 7', 'Sleep, 7 h 30 min'],
    ['slept from 11 to 7', 'Sleep, 8 h'],
    ['slept 12-8', 'Sleep, 8 h'],
    ['5000 steps', 'Steps, 5000'],
    ['10,000 steps', 'Steps, 10000'],
    ['8k steps', 'Steps, 8000'],
    ['walked 5000 steps', 'Steps, 5000'],
    ['steps 5000', 'Steps, 5000'],
    ['20 pages', 'Pages, 20'],
    ['2 glasses yesterday', 'Water, 2 glasses, yesterday'],
  ])('%s', (text, line) => {
    expect(read(text)).toEqual([line])
    expect(items(typed(text))).toEqual([])
  })

  test('is saved with where it came from', () => {
    expect(logs(typed('2 glasses'))).toMatchObject([{ value: 500, day: TODAY, source: 'text' }])
  })

  test('of a night knows when it began and ended, and belongs to the open day', () => {
    expect(logs(typed('slept 23:30 to 7', startedWorld(), '2027-03-09'))).toMatchObject([
      { value: 450, day: '2027-03-09', meta: { from: h(23, 30), to: h(7) } },
    ])
  })

  test('is not made for a day that has not come yet', () => {
    expect(problem('2 glasses tomorrow')).toBe('That day has not come yet.')
    expect(problem('2 glasses', startedWorld(), FRIDAY)).toBe('That day has not come yet.')
  })

  test('is not something to do', () => {
    expect(read('buy 2 glasses')).toEqual(['Buy 2 glasses, today'])
    expect(read('2 glasses of milk')).toEqual(['2 glasses of milk, today'])
    expect(read('2 cups')).toEqual(['2 cups, today'])
    expect(read('sleep at 23:00')).toEqual(['Sleep, today 23:00'])
    expect(read('slept 7h on the sofa')).toEqual(['Slept on the sofa, today, 7 h'])
    expect(read('slept 17')).toEqual(['Slept 17, today'])
  })
})

describe('changing something', () => {
  const world = planned(
    { title: 'Gym', start_min: h(14), length_min: 60 },
    { title: 'Call mum' },
    { title: 'Call the bank' },
    { title: 'Buy milk', day: null },
  )

  test.each([
    ['move gym to 6 pm', 'Gym moves to today 18:00'],
    ['move gym to 6', 'Gym moves to today 18:00'],
    ['move gym to 18:30', 'Gym moves to today 18:30'],
    ['move the gym to friday', 'Gym moves to Fri 12 Mar 14:00'],
    ['move gym to friday at 6pm', 'Gym moves to Fri 12 Mar 18:00'],
    ['move gym to tomorrow', 'Gym moves to tomorrow 14:00'],
    ['move gym to the evening', 'Gym moves to today 18:00, flexible'],
    ['move gym to the afternoon', 'Gym moves to today 14:00, flexible'],
    ['move gym to anytime', 'Gym moves to today'],
    ['move mum to 5pm', 'Call mum moves to today 17:00'],
    ['move buy milk to friday', 'Buy milk moves to Fri 12 Mar'],
    ['gym to 6pm', 'Gym moves to today 18:00'],
    ['Gym To 6PM', 'Gym moves to today 18:00'],
    ['gym to 5 to 7pm', 'Gym moves to today 17:00'],
    ['mum to friday', 'Call mum moves to Fri 12 Mar'],
    ['gym done', 'Gym, done'],
    ['done gym', 'Gym, done'],
    ['call mum done', 'Call mum, done'],
    ['buy milk done', 'Buy milk, done'],
  ])('%s', (text, line) => {
    expect(read(text, world)).toEqual([line])
    expect(items(typed(text, world))).toHaveLength(4)
  })

  test('really changes it', () => {
    expect(items(typed('move gym to 6 pm', world))[0]).toMatchObject({ day: TODAY, start_min: h(18), length_min: 60 })
    expect(items(typed('gym to 5 to 7pm', world))[0]).toMatchObject({ start_min: h(17), length_min: 120 })
    expect(items(typed('gym to friday 45 min', world))[0]).toMatchObject({ day: FRIDAY, start_min: h(14), length_min: 45 })
    expect(items(typed('gym done', world))[0]).toMatchObject({ status: 'done' })
  })

  test('that is not there says so', () => {
    expect(problem('move yoga to 6pm', world)).toBe('There is no "yoga" on this day.')
    expect(problem('move gym to 6pm', world, FRIDAY)).toBe('There is no "gym" on this day.')
  })

  test('without the word "move" is only meant when it is there', () => {
    expect(read('yoga to 6pm', world)).toEqual(['Yoga, today 18:00, 30 min workout'])
    expect(read('yoga to friday', world)).toEqual(['Yoga, Fri 12 Mar, 30 min workout'])
    expect(read('gym to', world)).toEqual(['Gym to, today, 60 min workout'])
    expect(read('mum to the doctor', world)).toEqual(['Mum to the doctor, today'])
    expect(read('gym 14:00 to 15:30', world)).toEqual(['Gym, today 14:00, 90 min'])
  })

  test('that could be two things asks which one', () => {
    expect(problem('move call to 6pm', world)).toBe('Which one: "Call mum" or "Call the bank"?')
    expect(problem('call done', world)).toBe('Which one: "Call mum" or "Call the bank"?')
  })

  test('means the one with exactly this title first', () => {
    const both = planned({ title: 'Gym with a friend' }, { title: 'Gym' })
    expect(read('gym done', both)).toEqual(['Gym, done'])
    expect(read('friend done', both)).toEqual(['Gym with a friend, done'])
  })

  test('that is done already says so', () => {
    expect(problem('gym done', typed('gym done', world))).toBe('"Gym" is done already.')
  })

  test('takes the open one when it is there twice', () => {
    const twice = planned({ title: 'Walk', start_min: h(8) }, { title: 'Walk', start_min: h(17) })
    const first = items(twice)[0]!
    const one = after(twice, finishItem(twice, { id: first.id }))
    expect(items(typed('walk done', one)).map(({ status }) => status)).toEqual(['done', 'done'])
  })

  test('that waited with the quick tasks was done on the day that is open', () => {
    for (const [day, done_at] of [
      [TODAY, '2027-03-10T09:00:00.000Z'],
      ['2027-03-08', '2027-03-08T12:00:00.000Z'],
    ] as const) {
      const milk = items(typed('buy milk done', world, day)).find(({ title }) => title === 'Buy milk')
      expect(milk).toMatchObject({ status: 'done', day, done_at })
    }
  })

  test('that was never planned but done is added and ticked', () => {
    expect(read('gym 45 min done')).toEqual(['Gym, today, 45 min workout, done'])
    expect(logs(typed('gym 45 min done'))).toMatchObject([{ value: 45, source: 'item' }])
    expect(logs(typed('read 20 pages done'))).toMatchObject([{ value: 20 }])
    expect(read('get taxes done')).toEqual(['Get taxes done, today'])
    expect(read('get taxes at 8am done')).toEqual(['Get taxes done, today 08:00'])
  })

  test('is only meant when a time or a day follows', () => {
    expect(read('move sofa to the garage', world)).toEqual(['Move sofa to the garage, today'])
    expect(read('put gym bag on the shelf', world)).toEqual(['Put gym bag on the shelf, today'])
  })
})

describe('when it is not clear', () => {
  test('a time alone is not enough', () => {
    expect(problem('6pm')).toBe('What do you want to do at 18:00?')
    expect(problem('tomorrow')).toBe('What do you want to do?')
    expect(problem('60 min')).toBe('What do you want to do?')
  })

  test('nothing at all is changed, also not the parts that were clear', () => {
    const { lines, changes } = understand(startedWorld(), { text: 'gym 18:00, 6pm', day: TODAY })
    expect([lines, changes]).toEqual([[], []])
  })

  test('nothing typed is no problem', () => {
    expect(understand(startedWorld(), { text: ' ,\n ', day: TODAY })).toEqual({ lines: [], changes: [], problem: null, couldRepeat: false })
  })
})

test('a glass and a bottle are as big as the owner says', () => {
  const world = startedWorld()
  const own = after(world, changeSettings(world, { key: 'food', settings: { glass: 300, bottle: 750 } }))
  expect(read('2 glasses, a bottle of water, 2 cups of water', own)).toEqual(['Water, 2 glasses', 'Water, 750 ml', 'Water, 2 glasses'])
  expect(logs(typed('2 glasses, a bottle of water', own)).map(({ value }) => value)).toEqual([600, 750])
})

const habits = (...all: NewHabit[]) => {
  let world = planned({ title: 'Call mum' })
  for (const habit of all) world = after(world, addHabit(world, { day: '2027-03-01', ...habit }))
  return world
}
const ticked = ({ rows }: World, day = TODAY) => habitsOf(rows, day).filter((habit) => habitDay(rows, habit, day).done).map(({ name }) => name)

describe('a habit', () => {
  const world = habits(
    { name: 'Vitamin D', card: 'supplements', at_min: h(7, 30) },
    { name: 'Omega-3', card: 'supplements' },
    { name: 'Gym', times_per_week: 3 },
    { name: 'Early night', counts: 'sleep_min' },
    { name: 'Sugar-free', kind: 'quit' },
  )

  test.each([
    ['vitamin d done', 'Vitamin D, done'],
    ['done vitamin', 'Vitamin D, done'],
    ['Omega-3 done', 'Omega-3, done'],
  ])('is ticked by "%s"', (text, line) => {
    expect(read(text, world)).toEqual([line])
    expect(ticked(typed(text, world))).toEqual([line.replace(', done', '')])
    expect(items(typed(text, world))).toHaveLength(1)
  })

  test('is ticked on another day too, but not on one that has not come yet', () => {
    expect(ticked(typed('vitamin d done yesterday', world), '2027-03-09')).toEqual(['Vitamin D'])
    expect(problem('vitamin d done', world, FRIDAY)).toBe('That day has not come yet.')
  })

  test('stays a plan without "done"', () => {
    expect(read('vitamin d', world)).toEqual(['Vitamin d, today'])
    expect(ticked(typed('vitamin d', world))).toEqual([])
    expect(ticked(typed('vitamin d done', typed('vitamin d', world)))).toEqual(['Vitamin D'])
  })

  test('that is done already says so', () => {
    expect(problem('vitamin d done', typed('vitamin d done', world))).toBe('"Vitamin D" is done already.')
  })

  test('that counts something is added as a line, so its minutes are there too', () => {
    expect(read('gym done', world)).toEqual(['Gym, today, 60 min workout, done'])
    expect(ticked(typed('gym done', world))).toEqual(['Gym'])
    expect(read('vitamin d at 8am done', world)).toEqual(['Vitamin D, today 08:00, done'])
    expect(ticked(typed('vitamin d at 8am done', world))).toEqual(['Vitamin D'])
  })

  test('gets no tick when it needs a number', () => {
    expect(problem('early night done', world)).toBe('"Early night" is done when its number is there.')
  })

  test('to quit has nothing that could be done', () => {
    expect(read('sugar-free done', world)).toEqual(['Sugar-free done, today'])
  })

  test('has to be meant when a line has the same words', () => {
    const both = habits({ name: 'Message mum' })
    expect(problem('mum done', both)).toBe('Which one: "Call mum" or "Message mum"?')
    expect(read('mum to 5pm', both)).toEqual(['Call mum moves to today 17:00'])
  })

  test('does not move, because its time counts for every day', () => {
    expect(problem('move vitamin d to 9am', world)).toBe('"Vitamin D" is a habit. Click on it to change its time.')
    expect(read('vitamin d to 9am', world)).toEqual(['Vitamin d, today 09:00'])
  })
})
