import { describe, expect, it } from 'vitest'
import { BUBBLES, makeBubbles, riseBubbles, type Bubble } from './bubbles.ts'

const FRAME = 1 / 60
const dice = (start: number) => () => {
  start = (start * 16807) % 2147483647
  return start / 2147483647
}
const pour = (level = 100, at = 0.4) => makeBubbles(at, level, dice(5))

describe('bubbles', () => {
  it('come about a dozen at a time, below the surface and near the pour', () => {
    const bubbles = pour()
    expect(bubbles).toHaveLength(BUBBLES)
    for (const { height, place, size } of bubbles) {
      expect(height).toBeGreaterThan(0)
      expect(height + size).toBeLessThan(100)
      expect(Math.abs(place - 0.4)).toBeLessThan(0.35)
    }
  })

  it('stay between the sides of the glass', () => {
    for (const at of [0, 1]) for (const { place } of pour(100, at)) {
      expect(place).toBeGreaterThan(0)
      expect(place).toBeLessThan(1)
    }
  })

  it('go up, reach the surface and are gone', () => {
    let bubbles = pour()
    const popped: number[] = []
    let time = 0
    while (bubbles.length > 0 && time < 10) {
      const before = new Map(bubbles.map((bubble) => [bubble, bubble.height]))
      bubbles = riseBubbles(bubbles, FRAME, () => 100, (bubble: Bubble) => popped.push(bubble.place))
      for (const bubble of bubbles) expect(bubble.height).toBeGreaterThanOrEqual(before.get(bubble)!)
      // One pops when its top is there, so it never looks out of the water.
      expect(bubbles.filter(({ height, size, wait }) => wait <= 0 && height + size >= 100)).toEqual([])
      time += FRAME
    }
    expect(popped).toHaveLength(BUBBLES)
    expect(time).toBeGreaterThan(0.5)
    expect(time).toBeLessThan(2.5)
  })

  it('do not all start at the same moment', () => {
    const bubbles = pour()
    const before = bubbles.map(({ height }) => height)
    riseBubbles(bubbles, FRAME, () => 100, () => {})
    const started = bubbles.filter(({ height }, i) => height > before[i]!).length
    expect(started).toBeGreaterThan(0)
    expect(started).toBeLessThan(BUBBLES)
  })

  it('wait for the water that is still on its way up', () => {
    const bubbles = pour()
    expect(riseBubbles(bubbles, FRAME, () => 0, () => {}).length).toBeGreaterThan(BUBBLES / 2)
  })

  it('are gone when the water goes down below them', () => {
    expect(riseBubbles(pour(), 1, () => 0, () => {})).toEqual([])
  })

  it('have no place in an empty glass', () => {
    expect(pour(0)).toEqual([])
    expect(pour(4)).toEqual([])
  })
})
