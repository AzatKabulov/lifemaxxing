import { describe, expect, it } from 'vitest'
import { advance, energyOf, heightAt, isStill, makeWater, POINTS, POUR, push, settle, STIR, stir, type Water } from './waves.ts'

const FRAME = 1 / 60
const DAY = 24 * 60 * 60
/** The drawn glass is 160 high, and above a full one there is a little room. */
const MOST_HIGH = 13

const total = (water: Water) => water.heights.reduce((sum, height) => sum + height, 0)
const highest = (water: Water) => Math.max(...water.heights.map(Math.abs))
/** How much the surface moves in this time, at its highest point. */
const peakIn = (water: Water, seconds: number) => {
  let peak = 0
  for (let time = 0; time < seconds; time += FRAME) {
    advance(water, FRAME)
    peak = Math.max(peak, highest(water))
  }
  return peak
}
const poured = (at = 0.4) => {
  const water = makeWater(100)
  push(water, at, -POUR)
  return water
}

/** The same chance every time. */
const dice = (start: number) => () => {
  start = (start * 16807) % 2147483647
  return start / 2147483647
}

describe('the surface', () => {
  it('is flat and still at first', () => {
    const water = makeWater(100)
    expect(water.heights).toHaveLength(POINTS)
    expect(water.level).toBe(100)
    expect(isStill(water)).toBe(true)
    expect(highest(water)).toBe(0)
  })

  it('goes down where it is pushed, and the water next to it goes up', () => {
    const water = poured(0.25)
    advance(water, 0.02)
    expect(heightAt(water, 0.25)).toBeLessThan(-1)
    expect(Math.max(...water.heights)).toBeGreaterThan(0)
    expect(water.heights.indexOf(Math.min(...water.heights))).toBeCloseTo(0.25 * (POINTS - 1), -1)
  })

  it('takes the wave to the other side of the glass', () => {
    const water = poured(0)
    const far: number[] = []
    for (let i = 0; i < 40; i++) {
      advance(water, FRAME)
      far.push(Math.abs(heightAt(water, 1)))
    }
    expect(Math.max(...far)).toBeGreaterThan(2.5)
    // It needs time for that. At first the other side only goes up a little, because the water has to be somewhere.
    expect(far.indexOf(Math.max(...far)) * FRAME).toBeGreaterThan(0.25)
    expect(far[3]).toBeLessThan(2.5)
  })

  it('is the same on both sides', () => {
    const [left, right] = [poured(0.2), poured(0.8)]
    advance(left, 0.4)
    advance(right, 0.4)
    for (const place of [0, 0.2, 0.5, 0.9]) expect(heightAt(left, place)).toBeCloseTo(heightAt(right, 1 - place), 9)
  })

  it('swings from one side to the other in less than half a second', () => {
    const water = makeWater(100)
    for (let i = 0; i < POINTS; i++) water.heights[i] = 6 * Math.cos((Math.PI * i) / (POINTS - 1))
    let time = 0
    while (heightAt(water, 0) > 0 && time < 2) {
      advance(water, 1 / 240)
      time += 1 / 240
    }
    expect(heightAt(water, 1)).toBeGreaterThan(-0.5)
    expect(time * 2).toBeGreaterThan(0.33)
    expect(time * 2).toBeLessThan(0.46)
  })

  it('stays round, because small ripples are gone first', () => {
    const water = makeWater(100)
    // Every other point is up: the smallest ripples there can be.
    for (let i = 0; i < POINTS; i++) water.heights[i] = i % 2 ? 2 : -2
    peakIn(water, 0.15)
    expect(highest(water)).toBeLessThan(0.4)
  })

  it('can be seen', () => {
    expect(peakIn(poured(), 0.5)).toBeGreaterThan(4)
  })

  it('is not still at the top of a wave, where it stops for a moment', () => {
    const water = makeWater(100)
    water.heights[3] = 2
    water.heights[4] = -2
    expect(isStill(water)).toBe(false)
  })

  it('comes to rest', () => {
    const water = poured()
    // Still flat, but on its way.
    expect(isStill(water)).toBe(false)
    advance(water, FRAME)
    expect(isStill(water)).toBe(false)
    peakIn(water, 4)
    expect(isStill(water)).toBe(true)
  })

  it('never grows by itself', () => {
    const water = poured()
    let before = energyOf(water)
    while (!isStill(water)) {
      // It swings between moving and being bent, so one step can look like a bit more. Over a tenth of a second it can't.
      advance(water, 0.1)
      const now = energyOf(water)
      expect(now).toBeLessThan(before)
      before = now
    }
  })

  it('keeps the same amount of water', () => {
    const chance = dice(7)
    const water = makeWater(100)
    for (let i = 0; i < 2000; i++) {
      if (chance() < 0.1) push(water, chance(), (chance() - 0.5) * 2 * POUR)
      advance(water, chance() * 0.05)
      expect(Math.abs(total(water))).toBeLessThan(1e-6)
    }
    expect(water.level).toBe(100)
  })

  it('stays in the glass, also after a hundred glasses at the same moment', () => {
    const one = peakIn(poured(), 1)
    const water = makeWater(100)
    for (let i = 0; i < 100; i++) push(water, 0.4, -POUR)
    const all = peakIn(water, 1)
    expect(all).toBeGreaterThan(one)
    expect(all).toBeLessThanOrEqual(MOST_HIGH)
  })

  it('stays in the glass however fast it is pushed again and again', () => {
    const chance = dice(3)
    const water = makeWater(100)
    let peak = 0
    for (let i = 0; i < 3000; i++) {
      push(water, chance(), (chance() - 0.5) * 2 * POUR)
      advance(water, chance() * 0.03)
      peak = Math.max(peak, highest(water))
    }
    expect(peak).toBeLessThanOrEqual(MOST_HIGH)
  })

  it('makes only small waves for the mouse, however wild it is', () => {
    const water = makeWater(100)
    let peak = 0
    for (let i = 0; i < 600; i++) {
      stir(water, 0.5 + 0.5 * Math.sin(i / 7), i % 2 ? 9000 : -9000)
      advance(water, FRAME)
      peak = Math.max(peak, highest(water))
    }
    expect(peak).toBeGreaterThan(0.5)
    expect(peak).toBeLessThan(6)
  })

  it('does not stop a big wave when the mouse comes along', () => {
    const [big, stirred] = [poured(), poured()]
    advance(big, 0.1)
    advance(stirred, 0.1)
    stir(stirred, 0.7, -STIR)
    expect(stirred).toEqual(big)
  })

  it('ignores a push from nowhere', () => {
    const water = makeWater(100)
    push(water, Number.NaN, -POUR)
    push(water, 0.5, Number.NaN)
    advance(water, 0.1)
    expect(highest(water)).toBe(0)
  })

  it('takes a push at the very edge, or outside of it', () => {
    for (const at of [-3, 0, 1, 4]) {
      const water = makeWater(100)
      push(water, at, -POUR)
      advance(water, 0.3)
      expect(Math.abs(total(water))).toBeLessThan(1e-6)
      expect(highest(water)).toBeLessThanOrEqual(MOST_HIGH)
    }
  })
})

describe('time', () => {
  it('gives the same waves on a fast and on a slow screen', () => {
    const [fast, slow] = [poured(), poured()]
    for (const water of [fast, slow]) water.goal = 130
    for (let i = 0; i < 120; i++) advance(fast, 1 / 120)
    for (let i = 0; i < 30; i++) advance(slow, 1 / 30)
    expect(fast.level).toBeCloseTo(slow.level, 1)
    for (const place of [0, 0.3, 0.6, 1]) expect(heightAt(fast, place)).toBeCloseTo(heightAt(slow, place), 0)
  })

  it('survives a long pause', () => {
    const water = poured()
    water.goal = 140
    advance(water, FRAME)
    advance(water, DAY)
    expect(highest(water)).toBeLessThanOrEqual(MOST_HIGH)
    expect(water.level).toBeGreaterThan(100)
    expect(water.level).toBeLessThan(140)
    peakIn(water, 5)
    expect(isStill(water)).toBe(true)
    expect(water.level).toBe(140)
  })

  it('does not count a long pause as work to catch up on', () => {
    const [paused, short] = [poured(), poured()]
    advance(paused, DAY)
    advance(short, 0.1)
    expect(paused.heights).toEqual(short.heights)
    const next = [paused, short].map((water) => (advance(water, 0), heightAt(water, 0.5)))
    expect(next[0]).toBe(next[1])
  })

  it('does not run backwards', () => {
    const water = poured()
    advance(water, FRAME)
    const before = [...water.heights]
    advance(water, -5)
    advance(water, Number.NaN)
    expect([...water.heights]).toEqual(before)
    // And it goes on after that.
    advance(water, FRAME)
    expect([...water.heights]).not.toEqual(before)
  })
})

describe('the level', () => {
  it('rises to its goal and stays there', () => {
    const water = makeWater(40)
    water.goal = 80
    expect(isStill(water)).toBe(false)
    advance(water, 0.1)
    expect(water.level).toBeGreaterThan(40)
    expect(water.level).toBeLessThan(80)
    let highestLevel = 0
    for (let time = 0; time < 3; time += FRAME) {
      advance(water, FRAME)
      highestLevel = Math.max(highestLevel, water.level)
    }
    // Like a spring: a little too far, then back.
    expect(highestLevel).toBeGreaterThan(80)
    expect(highestLevel).toBeLessThan(83)
    expect(water.level).toBe(80)
    expect(isStill(water)).toBe(true)
  })

  it('is almost there as long as the sound of a glass lasts', () => {
    const water = makeWater(0)
    water.goal = 25
    peakIn(water, 0.6)
    expect(water.level).toBeGreaterThan(23)
  })

  it('takes a new goal on its way', () => {
    const water = makeWater(40)
    water.goal = 80
    advance(water, 0.1)
    water.goal = 10
    peakIn(water, 3)
    expect(water.level).toBe(10)
  })

  it('never goes below the bottom', () => {
    const water = makeWater(150)
    water.goal = 0
    for (let time = 0; time < 3; time += FRAME) {
      advance(water, FRAME)
      expect(water.level).toBeGreaterThanOrEqual(0)
    }
    expect(water.level).toBe(0)
  })

  it('can be there at once, without any waves', () => {
    const water = poured()
    water.goal = 60
    advance(water, FRAME)
    settle(water)
    expect(water.level).toBe(60)
    expect(highest(water)).toBe(0)
    expect(isStill(water)).toBe(true)
    advance(water, 1)
    expect(water.level).toBe(60)
  })
})
