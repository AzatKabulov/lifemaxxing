import { describe, expect, it } from 'vitest'
import { BOTTOM, FULL, heightOf, placeOf, wallsAt } from './glass.ts'

/** The water in the drawing, slice by slice. */
const areaTo = (height: number) => {
  let area = 0
  for (let at = 0; at < height; at += 0.1) {
    const [left, right] = wallsAt(at + 0.05)
    area += (right - left) * 0.1
  }
  return area
}

describe('the glass', () => {
  it('is empty without water and full at the goal', () => {
    expect(heightOf(0)).toBe(0)
    expect(heightOf(1)).toBeCloseTo(FULL, 9)
  })

  it('looks like the preview with 4 of 6 glasses', () => {
    // There its surface is a wave between 64 and 62 at the sides.
    expect(BOTTOM - heightOf(4 / 6)).toBeGreaterThan(62)
    expect(BOTTOM - heightOf(4 / 6)).toBeLessThan(64)
  })

  it('has the same amount in it for each glass, although it is wider at the top', () => {
    const whole = areaTo(FULL)
    for (const part of [1 / 6, 0.5, 5 / 6]) expect(areaTo(heightOf(part)) / whole).toBeCloseTo(part, 2)
    expect(heightOf(1 / 6)).toBeGreaterThan(FULL / 6)
  })

  it('never runs over, and is never less than empty', () => {
    expect(heightOf(3)).toBeCloseTo(FULL, 9)
    expect(heightOf(-1)).toBe(0)
    expect(heightOf(Number.NaN)).toBe(0)
  })

  it('knows its sides', () => {
    expect(wallsAt(12)).toEqual([20, 98])
    expect(wallsAt(160)).toEqual([8, 110])
  })

  it('knows where on the surface a click was', () => {
    const [left, right] = wallsAt(100)
    expect(placeOf(left, 100)).toBe(0)
    expect(placeOf(right, 100)).toBe(1)
    expect(placeOf((left + right) / 2, 100)).toBeCloseTo(0.5, 9)
    expect(placeOf(-40, 100)).toBe(0)
    expect(placeOf(400, 100)).toBe(1)
  })
})
