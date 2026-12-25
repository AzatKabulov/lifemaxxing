import { describe, expect, test } from 'vitest'
import { changeProfile } from './actions.ts'
import { clockFrom, lengthFrom } from './fields.ts'
import { after, startedWorld } from './testing.ts'
import { formatClock, formatLength } from './time.ts'

const h = (hours: number, minutes = 0) => hours * 60 + minutes

describe('a time typed into a field', () => {
  const { rows } = startedWorld()
  const world = startedWorld()
  const casual = after(world, changeProfile(world, { clock_24h: false })).rows

  test.each([
    ['18:00', h(18)],
    ['18.30', h(18, 30)],
    ['1830', h(18, 30)],
    ['630', h(6, 30)],
    ['18', h(18)],
    ['6', h(6)],
    [' 07:05 ', h(7, 5)],
    ['6pm', h(18)],
    ['6p', h(18)],
    ['6:30 PM', h(18, 30)],
    ['12 am', 0],
    ['12p.m.', h(12)],
    ['24:00', 0],
    ['noon', h(12)],
    ['Midnight', 0],
  ])('%s', (text, minutes) => {
    expect(clockFrom(rows, text, null)).toBe(minutes)
  })

  test.each(['', 'later', '25', '18:60', '13pm', '0am', '1:5', '18:00 to 19:00', '-6', '12345'])('"%s" is not a time', (text) => {
    expect(clockFrom(rows, text, null)).toBe(null)
  })

  test('with a 12-hour clock, stays in the same half of the day', () => {
    expect(clockFrom(casual, '6', h(14))).toBe(h(18))
    expect(clockFrom(casual, '6', h(9))).toBe(h(6))
    expect(clockFrom(casual, '12:30', h(9))).toBe(h(0, 30))
    expect(clockFrom(casual, '12:30', h(14))).toBe(h(12, 30))
    expect(clockFrom(casual, '13', h(9))).toBe(h(13))
    expect(clockFrom(casual, '0:30', h(14))).toBe(h(0, 30))
    expect(clockFrom(casual, '06:15', h(14))).toBe(h(6, 15))
  })

  test('with a 12-hour clock and nothing before, is the one people mostly mean', () => {
    expect(clockFrom(casual, '6', null)).toBe(h(18))
    expect(clockFrom(casual, '12', null)).toBe(h(12))
    expect(clockFrom(casual, '9', null)).toBe(h(9))
  })

  test('reads back what it wrote', () => {
    for (let minutes = 0; minutes < 24 * 60; minutes += 5) {
      expect(clockFrom(rows, formatClock(minutes), null)).toBe(minutes)
      expect(clockFrom(casual, formatClock(minutes, false), h(9))).toBe(minutes)
    }
  })
})

describe('a length typed into a field', () => {
  test.each([
    ['45', 45],
    ['45 min', 45],
    [' 45  min ', 45],
    ['1h30', 90],
    ['1:30', 90],
    ['1.5 h', 90],
    ['2 hours', 120],
    ['half an hour', 30],
    ['1 h 5 min', 65],
    ['24h', 24 * 60],
  ])('%s', (text, minutes) => {
    expect(lengthFrom(text)).toBe(minutes)
  })

  test.each(['', '0', 'long', '25h', '1441', '45 apples', '45 min apples', '1:75'])('"%s" is not a length', (text) => {
    expect(lengthFrom(text)).toBe(null)
  })

  test('reads back what it wrote', () => {
    for (let minutes = 1; minutes <= 24 * 60; minutes += 1) expect(lengthFrom(formatLength(minutes))).toBe(minutes)
  })
})
