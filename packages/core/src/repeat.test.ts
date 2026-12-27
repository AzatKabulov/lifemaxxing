import { describe, expect, test } from 'vitest'
import { fallsOn, firstDayOf, nextDays, occurrenceId, readRepeat, repeatOf, type Repeat } from './repeat.ts'
import { BLANK, type Item, type JsonObject } from './rows.ts'
import { isDay } from './time.ts'

const ID = '6f0c1d52-3a4b-4c5d-8e6f-708192a3b4c5'
/** Something that repeats, beginning on that day. */
const series = (day: string, repeat: JsonObject): Item => ({ ...BLANK.items, id: ID, title: 'Gym', day, repeat })
const first = (day: string, repeat: JsonObject) => firstDayOf(readRepeat(repeat, day)!, day)
const read = (value: JsonObject | null): Repeat | null => readRepeat(value, '2027-03-31')
const days = (day: string, repeat: JsonObject, count: number, from = day) => nextDays(series(day, repeat), from, count)

describe('a rule', () => {
  test('every day, or every few days', () => {
    expect(days('2027-03-10', { every: 'day' }, 3)).toEqual(['2027-03-10', '2027-03-11', '2027-03-12'])
    expect(days('2027-03-10', { every: 'day', step: 3 }, 3)).toEqual(['2027-03-10', '2027-03-13', '2027-03-16'])
    expect(days('2027-03-10', { every: 'day', step: 3 }, 2, '2027-03-11')).toEqual(['2027-03-13', '2027-03-16'])
  })

  test('on some days of the week', () => {
    const rule = { every: 'week', step: 1, weekdays: [1, 3, 5] }
    expect(days('2027-03-10', rule, 4)).toEqual(['2027-03-10', '2027-03-12', '2027-03-15', '2027-03-17'])
  })

  test('every second week counts weeks from Monday, also over the end of a year', () => {
    const rule = { every: 'week', step: 2, weekdays: [3, 7] }
    expect(days('2026-12-23', rule, 5)).toEqual(['2026-12-23', '2026-12-27', '2027-01-06', '2027-01-10', '2027-01-20'])
  })

  test('every month on the 31st takes the last day of a shorter month, and comes back to the 31st', () => {
    const rule = { every: 'month', step: 1, date: 31 }
    expect(days('2027-01-31', rule, 5)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31'])
    expect(days('2028-01-31', rule, 2)).toEqual(['2028-01-31', '2028-02-29'])
  })

  test('every third month', () => {
    expect(days('2026-11-30', { every: 'month', step: 3, date: 30 }, 4)).toEqual(['2026-11-30', '2027-02-28', '2027-05-30', '2027-08-30'])
  })

  test('29 February comes every year, on the 28th when there is no 29th', () => {
    expect(days('2028-02-29', { every: 'year', step: 1 }, 5)).toEqual(['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29'])
    expect(days('2028-02-29', { every: 'year', step: 4 }, 2)).toEqual(['2028-02-29', '2032-02-29'])
  })

  test('ends with its last day, and that one still counts', () => {
    expect(days('2027-03-10', { every: 'day', until: '2027-03-12' }, 9)).toEqual(['2027-03-10', '2027-03-11', '2027-03-12'])
    expect(days('2027-03-10', { every: 'week', weekdays: [1], until: '2027-03-14' }, 9)).toEqual([])
  })

  test('never falls on a day before it begins', () => {
    expect(fallsOn(series('2027-03-10', { every: 'day' }), '2027-03-09')).toBe(false)
  })

  test('begins on the first day that fits', () => {
    expect(first('2027-03-10', { every: 'week', step: 2, weekdays: [1] })).toBe('2027-03-15')
    expect(first('2027-03-10', { every: 'week', weekdays: [3] })).toBe('2027-03-10')
    expect(first('2027-02-10', { every: 'month', date: 31 })).toBe('2027-02-28')
    expect(first('2027-03-10', { every: 'month', date: 1 })).toBe('2027-04-01')
    expect(first('2027-03-10', { every: 'day', step: 9 })).toBe('2027-03-10')
  })
})

describe('reading a rule', () => {
  test('fills in what is not said from the day', () => {
    expect(read({ every: 'day' })).toEqual({ every: 'day', step: 1, until: null })
    expect(read({ every: 'week' })).toEqual({ every: 'week', step: 1, weekdays: [3], until: null })
    expect(read({ every: 'month' })).toEqual({ every: 'month', step: 1, date: 31, until: null })
  })

  test('puts weekdays in order, each one once, and leaves out nonsense', () => {
    expect(read({ every: 'week', weekdays: [5, 1, 5, 9, 'x'], step: 0, until: 'soon' })).toEqual({
      every: 'week',
      step: 1,
      weekdays: [1, 5],
      until: null,
    })
    expect(read({ every: 'month', date: 40 })).toMatchObject({ date: 31 })
  })

  test('what nobody understands is no rule', () => {
    expect(read(null)).toBeNull()
    expect(read({ every: 'hour' })).toBeNull()
    expect(repeatOf(series('2027-03-10', { every: 'moon' }))).toBeNull()
    expect(repeatOf({ ...BLANK.items, repeat: { every: 'day' } })).toBeNull()
  })
})

describe('the id of one day', () => {
  test('is another one for every day, and always the same', () => {
    const ids = nextDays(series('2027-03-10', { every: 'day' }), '2027-03-10', 400).map((day) => occurrenceId(ID, day))
    expect(new Set([...ids, ID]).size).toBe(401)
    expect(occurrenceId(ID, '2027-03-10')).toBe(ids[0])
  })

  test('is an id like any other', () => {
    expect(occurrenceId(ID, '2027-03-10')).toMatch(/^[0-9a-f]{8}-3a4b-4c5d-8e6f-708192a3b4c5$/)
    expect(occurrenceId('ffffffff-3a4b-4c5d-8e6f-708192a3b4c5', '2027-03-10')).toMatch(/^[0-9a-f]{8}-/)
  })

  test('leads back with the same day', () => {
    expect(occurrenceId(occurrenceId(ID, '2027-03-10'), '2027-03-10')).toBe(ID)
    expect(isDay('2027-03-10')).toBe(true)
  })
})
