import { describe, expect, test } from 'vitest'
import { DIAL_MAX, dialMinutes, dialPlace, sleepWord } from './sleep.ts'

const goal = { from: 7 * 60, to: 9 * 60 }
const h = (hours: number, minutes = 0) => hours * 60 + minutes

describe('the word for a night', () => {
  test.each([
    [h(5, 29), 'Poor'],
    [h(5, 30), 'Fair'],
    [h(6, 59), 'Fair'],
    [h(7), 'Good'],
    [h(7, 59), 'Good'],
    [h(8), 'Great'],
    [h(9), 'Great'],
    [h(9, 15), 'Good'],
  ])('%i minutes is %s', (minutes, word) => {
    expect(sleepWord(minutes, goal).word).toBe(word)
  })

  test('more than the goal is marked as a long night', () => {
    expect(sleepWord(h(9), goal).long).toBe(false)
    expect(sleepWord(h(9, 15), goal).long).toBe(true)
  })
})

describe('the place on the dial', () => {
  test('each word has a quarter of the dial', () => {
    expect(dialPlace(0, goal)).toBe(0)
    expect(dialPlace(h(5, 30), goal)).toBeCloseTo(0.25)
    expect(dialPlace(h(7), goal)).toBeCloseTo(0.5)
    expect(dialPlace(h(8), goal)).toBeCloseTo(0.75)
    expect(dialPlace(DIAL_MAX, goal)).toBe(1)
  })

  test('long nights share the short end after the goal', () => {
    expect(dialPlace(h(9), goal)).toBeGreaterThan(0.85)
    expect(dialPlace(h(9), goal)).toBeLessThan(1)
    expect(dialPlace(h(15), goal)).toBe(1)
  })

  test('dragging moves in steps of 15 minutes and finds every step back', () => {
    for (let minutes = 0; minutes <= DIAL_MAX; minutes += 15) {
      expect(dialMinutes(dialPlace(minutes, goal), goal)).toBe(minutes)
    }
  })

  test('dragging past the ends stops there', () => {
    expect(dialMinutes(-0.2, goal)).toBe(0)
    expect(dialMinutes(1.4, goal)).toBe(DIAL_MAX)
  })

  test('a goal of one hour or less still works', () => {
    const narrow = { from: h(8), to: h(8, 30) }
    let last = -1
    for (let minutes = 0; minutes <= DIAL_MAX; minutes += 15) {
      const place = dialPlace(minutes, narrow)
      expect(place).toBeGreaterThan(last)
      last = place
      expect(dialMinutes(place, narrow)).toBe(minutes)
    }
  })
})
