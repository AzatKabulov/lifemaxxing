import { describe, expect, test } from 'vitest'
import { addItem, changeItem, finishItem, logMetric, type ItemFields } from './actions.ts'
import { undo, type World } from './changes.ts'
import { profileOf, todayOf } from './day.ts'
import { changeDayStart, changeName } from './profile.ts'
import { after, startedWorld } from './testing.ts'

// Wednesday, 10 March 2027, 09:00. The day starts at 04:00.
const TODAY = '2027-03-10'
const TOMORROW = '2027-03-11'
const h = (hours: number, minutes = 0) => hours * 60 + minutes

const at = (world: World, moment: string): World => ({ ...world, now: new Date(moment) })
const planned = (world: World, ...lines: (ItemFields & { title: string })[]) => lines.reduce((now, line) => after(now, addItem(now, line)), world)
const days = (world: World) => Object.fromEntries([...world.rows.items.values()].map(({ title, day }) => [title, day]))

describe('when the day starts', () => {
  test('later, an early line stays on the same morning', () => {
    const world = planned(startedWorld(), { title: 'Flight', day: TOMORROW, start_min: h(4, 30) }, { title: 'Call', day: TOMORROW, start_min: h(9) })
    const changes = changeDayStart(world, { day_start: h(5) })
    const next = after(world, changes)
    expect(profileOf(next.rows)?.day_start).toBe(h(5))
    expect(days(next)).toEqual({ Flight: TODAY, Call: TOMORROW })
    expect(days(after(next, undo(next, changes)))).toEqual({ Flight: TOMORROW, Call: TOMORROW })
  })

  test('earlier, a late line stays in the same night', () => {
    const world = planned(startedWorld(), { title: 'Party', day: TODAY, start_min: h(1) }, { title: 'Late call', day: TODAY, start_min: h(23) })
    expect(days(after(world, changeDayStart(world, { day_start: 0 })))).toEqual({ Party: TOMORROW, 'Late call': TODAY })
  })

  test('there and back again changes nothing', () => {
    const world = planned(startedWorld(), { title: 'Flight', day: TOMORROW, start_min: h(4, 30) }, { title: 'Party', day: TODAY, start_min: h(1) })
    for (const day_start of [0, h(1), h(4, 30), h(6), h(12)]) {
      const there = after(world, changeDayStart(world, { day_start }))
      expect(days(after(there, changeDayStart(there, { day_start: h(4) })))).toEqual(days(world))
    }
  })

  test('leaves alone what is over, what is done, what was removed, and what has no day or no time', () => {
    let world = planned(
      startedWorld(),
      { title: 'Early', day: TODAY, start_min: h(4, 30) },
      { title: 'Any time', day: TOMORROW },
      { title: 'Some day' },
      { title: 'Done', day: TOMORROW, start_min: h(4, 30) },
      { title: 'Gone', day: TOMORROW, start_min: h(4, 30) },
    )
    const id = (title: string) => [...world.rows.items.values()].find((item) => item.title === title)!.id
    world = after(world, finishItem(world, { id: id('Done') }))
    const gone = world.rows.items.get(id('Gone'))!
    world = { ...world, rows: { ...world.rows, items: new Map(world.rows.items).set(gone.id, { ...gone, deleted_at: '2027-03-10T08:00:00.000Z' }) } }
    const before = days(world)
    expect(days(after(world, changeDayStart(world, { day_start: h(6) })))).toEqual(before)
  })

  test('goes by the clock of the owner, also in the night', () => {
    // 02:00 in the night belongs to the day before.
    const night = at(startedWorld(), '2027-03-11T02:00:00.000Z')
    const world = planned(night, { title: 'Taxi', day: TODAY, start_min: h(3) }, { title: 'Snack', day: TODAY, start_min: h(1) })
    const next = after(world, changeDayStart(world, { day_start: 0 }))
    expect([todayOf(world), todayOf(next)]).toEqual([TODAY, TOMORROW])
    // The taxi is still to come, at three on the 11th. The snack is over and stays in its day.
    expect(days(next)).toEqual({ Taxi: TOMORROW, Snack: TODAY })
  })

  test('a line that begins right now stays on the open day', () => {
    const morning = planned(at(startedWorld(), '2027-03-10T04:30:00.000Z'), { title: 'Early bus', day: TODAY, start_min: h(4, 30) })
    const next = after(morning, changeDayStart(morning, { day_start: h(5) }))
    expect(todayOf(next)).toBe('2027-03-09')
    expect(days(next)).toEqual({ 'Early bus': '2027-03-09' })
  })

  test('moves no log', () => {
    const world = after(startedWorld(), logMetric(startedWorld(), { metric: 'water_ml', value: 250 }))
    const next = after(world, changeDayStart(world, { day_start: h(12) }))
    expect([...next.rows.logs.values()].map(({ day }) => day)).toEqual([TODAY])
  })

  test('is between midnight and noon, and the same again is no change', () => {
    const world = startedWorld()
    for (const day_start of [-5, h(12) + 1, Number.NaN, 4.5, h(4)]) expect(changeDayStart(world, { day_start })).toEqual([])
    for (const day_start of [0, h(6), 720]) {
      expect(profileOf(after(world, changeDayStart(world, { day_start })).rows)?.day_start).toBe(day_start)
    }
  })

  test('keeps a flexible line in its night too', () => {
    let world = planned(startedWorld(), { title: 'Night walk', day: TOMORROW, start_min: h(5), timing: 'flexible', window_from: h(4), window_to: h(7) })
    world = after(world, changeItem(world, { id: [...world.rows.items.keys()][0]!, length_min: 30 }))
    expect(days(after(world, changeDayStart(world, { day_start: h(6) })))).toEqual({ 'Night walk': TODAY })
  })
})

const named = (name: string, world = startedWorld()) => after(world, changeName(world, { name }))
const nameIn = (world: World) => profileOf(world.rows)?.name

describe('the name', () => {
  test('is one tidy line of at most 80 letters', () => {
    expect(nameIn(named('  Sam \n Smith '))).toBe('Sam Smith')
    expect(nameIn(named('x'.repeat(200)))).toHaveLength(80)
  })

  test('can be taken away again', () => {
    expect(nameIn(named('', named('Sam')))).toBe('')
    expect(changeName(startedWorld(), { name: '  ' })).toEqual([])
  })
})
