import { describe, expect, test } from 'vitest'
import {
  addDays,
  clockOrder,
  daysBetween,
  formatClock,
  formatDay,
  formatLength,
  greeting,
  isDay,
  lifeDay,
  minutesOfDay,
  momentOf,
  partOfDay,
  weekdayOf,
  weekOf,
} from './time.ts'

const at = (iso: string) => new Date(iso)
const h = (hours: number, minutes = 0) => hours * 60 + minutes

describe('lifeDay', () => {
  test('an afternoon belongs to its own date', () => {
    expect(lifeDay(at('2027-03-10T06:00:00Z'), 'Asia/Tokyo')).toBe('2027-03-10')
  })

  test('01:30 at night still counts as the day before', () => {
    // 01:30 in Tokyo on the 11th
    expect(lifeDay(at('2027-03-10T16:30:00Z'), 'Asia/Tokyo')).toBe('2027-03-10')
  })

  test('the new day starts at exactly 04:00', () => {
    expect(lifeDay(at('2027-03-10T18:59:59Z'), 'Asia/Tokyo')).toBe('2027-03-10')
    expect(lifeDay(at('2027-03-10T19:00:00Z'), 'Asia/Tokyo')).toBe('2027-03-11')
  })

  test('goes back over a month and a year', () => {
    expect(lifeDay(at('2027-01-01T02:00:00Z'), 'UTC')).toBe('2026-12-31')
  })

  test('another start of the day can be chosen', () => {
    expect(lifeDay(at('2027-03-10T05:30:00Z'), 'UTC', 6 * 60)).toBe('2027-03-09')
    expect(lifeDay(at('2027-03-10T00:10:00Z'), 'UTC', 0)).toBe('2027-03-10')
  })

  test('is right on the night the clocks change', () => {
    // New York jumps from 02:00 to 03:00 on 14 March 2027. 03:30 there is 07:30 UTC.
    expect(lifeDay(at('2027-03-14T07:30:00Z'), 'America/New_York')).toBe('2027-03-13')
    expect(lifeDay(at('2027-03-14T08:00:00Z'), 'America/New_York')).toBe('2027-03-14')
  })
})

describe('momentOf', () => {
  test('is the moment of a time on a life day', () => {
    expect(momentOf('2027-03-10', h(14), 'Asia/Tokyo')).toEqual(at('2027-03-10T05:00:00Z'))
    expect(momentOf('2027-03-10', h(4), 'UTC')).toEqual(at('2027-03-10T04:00:00Z'))
  })

  test('01:30 at night lies on the next date', () => {
    expect(momentOf('2027-03-10', h(1, 30), 'UTC')).toEqual(at('2027-03-11T01:30:00Z'))
    expect(momentOf('2027-03-10', h(5), 'UTC', h(6))).toEqual(at('2027-03-11T05:00:00Z'))
  })

  // On 14 March 2027 New York jumps from 02:00 to 03:00, on 7 November it goes back from 02:00 to 01:00.
  test('a time that is skipped when the clocks jump moves on by that hour', () => {
    expect(momentOf('2027-03-13', h(2, 30), 'America/New_York')).toEqual(at('2027-03-14T07:30:00Z'))
  })

  test('a time that comes twice means the first one', () => {
    expect(momentOf('2027-11-06', h(1, 30), 'America/New_York')).toEqual(at('2027-11-07T05:30:00Z'))
  })

  test.each(['UTC', 'Asia/Tokyo', 'Asia/Kathmandu', 'America/New_York', 'Australia/Lord_Howe', 'Pacific/Apia'])(
    'every quarter of an hour in %s finds its day and time back',
    (zone) => {
      const lost: string[] = []
      for (const day of ['2027-03-10', '2027-03-14', '2027-04-04', '2027-10-03', '2027-11-07', '2027-12-31']) {
        for (let minutes = 0; minutes < 24 * 60; minutes += 15) {
          const moment = momentOf(day, minutes, zone)
          if (lifeDay(moment, zone) !== day || minutesOfDay(moment, zone) !== minutes) lost.push(`${day} ${minutes}`)
        }
      }
      expect(lost).toEqual([])
    },
  )
})

describe('days', () => {
  test('addDays crosses months, years and leap days', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
  })

  test('daysBetween counts forwards and backwards', () => {
    expect(daysBetween('2027-03-01', '2027-03-15')).toBe(14)
    expect(daysBetween('2027-03-15', '2027-03-01')).toBe(-14)
    expect(daysBetween('2027-03-13', '2027-03-15')).toBe(2)
  })

  test('weekdayOf uses 1 for Monday and 7 for Sunday', () => {
    expect(weekdayOf('2027-03-15')).toBe(1)
    expect(weekdayOf('2027-03-21')).toBe(7)
  })

  test('weekOf gives seven days from the chosen first weekday', () => {
    expect(weekOf('2027-03-17')).toEqual([
      '2027-03-15',
      '2027-03-16',
      '2027-03-17',
      '2027-03-18',
      '2027-03-19',
      '2027-03-20',
      '2027-03-21',
    ])
    expect(weekOf('2027-03-17', 7)[0]).toBe('2027-03-14')
    expect(weekOf('2027-03-15')[0]).toBe('2027-03-15')
  })

  test('isDay only accepts real dates', () => {
    expect(isDay('2027-02-28')).toBe(true)
    expect(isDay('2027-02-30')).toBe(false)
    expect(isDay('2027-2-3')).toBe(false)
    expect(isDay('soon')).toBe(false)
  })
})

describe('clock', () => {
  test('minutesOfDay reads the wall clock of the timezone', () => {
    expect(minutesOfDay(at('2027-03-10T06:05:00Z'), 'Asia/Tokyo')).toBe(15 * 60 + 5)
    expect(minutesOfDay(at('2027-03-10T15:00:00Z'), 'Asia/Tokyo')).toBe(0)
  })

  test('formatClock writes 24 hours by default and 12 hours when asked', () => {
    expect(formatClock(0)).toBe('00:00')
    expect(formatClock(7 * 60 + 5)).toBe('07:05')
    expect(formatClock(18 * 60, false)).toBe('6:00 pm')
    expect(formatClock(0, false)).toBe('12:00 am')
    expect(formatClock(12 * 60 + 30, false)).toBe('12:30 pm')
  })

  test('formatLength is short and readable', () => {
    expect(formatLength(20)).toBe('20 min')
    expect(formatLength(60)).toBe('1 h')
    expect(formatLength(95)).toBe('1 h 35 min')
  })

  test('clockOrder puts the hours after midnight at the end of the life day', () => {
    const times = [1 * 60, 23 * 60, 4 * 60, 12 * 60]
    expect(times.toSorted((a, b) => clockOrder(a) - clockOrder(b))).toEqual([4 * 60, 12 * 60, 23 * 60, 1 * 60])
  })

  test('partOfDay splits a life day into morning, afternoon and evening', () => {
    expect(partOfDay(4 * 60)).toBe('morning')
    expect(partOfDay(11 * 60 + 59)).toBe('morning')
    expect(partOfDay(12 * 60)).toBe('afternoon')
    expect(partOfDay(18 * 60)).toBe('evening')
    expect(partOfDay(2 * 60)).toBe('evening')
  })
})

describe('days and greetings in words', () => {
  test('a day reads like on a calendar', () => {
    expect(formatDay('2027-09-10')).toBe('Friday, 10 September')
    expect(formatDay('2027-01-01', 'short')).toBe('Fri 1 Jan')
  })

  test('the greeting follows the clock, and 01:00 is still evening', () => {
    expect([h(4), h(11, 59), h(12), h(17, 59), h(18), h(1)].map((at) => greeting(at))).toEqual([
      'Good morning',
      'Good morning',
      'Good afternoon',
      'Good afternoon',
      'Good evening',
      'Good evening',
    ])
  })
})
