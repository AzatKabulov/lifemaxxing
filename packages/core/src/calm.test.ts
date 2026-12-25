import { describe, expect, test } from 'vitest'
import { removeLog } from './actions.ts'
import { BREATH_IN, BREATH_OUT, breathAt, goOnCalm, logCalm, pauseCalm, spentOn, startCalm, wholeMinutes } from './calm.ts'
import { undo, type World } from './changes.ts'
import { amountOn } from './logged.ts'
import { findMetric } from './start.ts'
import { after, makeWorld, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const MINUTE = 60_000

/** How far it moves in the next moment. */
const speed = (ms: number) => Math.abs(breathAt(ms + 50).size - breathAt(ms).size)

describe('a breath', () => {
  test('goes in for 4 seconds and out for 6', () => {
    expect([BREATH_IN, BREATH_OUT]).toEqual([4000, 6000])
    const words = [0, 3999, 4000, 9999, 10_000, 13_999, 14_000].map((ms) => breathAt(ms).is)
    expect(words).toEqual(['in', 'in', 'out', 'out', 'in', 'in', 'out'])
  })

  test('is empty at the start, full after 4 seconds and empty again after 10', () => {
    const sizes = [0, 2000, 4000, 7000, 10_000, 14_000, 20_000].map((ms) => breathAt(ms).size)
    expect(sizes.map((size) => Math.round(size * 1000) / 1000)).toEqual([0, 0.5, 1, 0.5, 0, 1, 0])
  })

  test('always grows while it goes in, and always shrinks while it goes out', () => {
    for (let ms = 0; ms < 10_000; ms += 100) {
      const [now, next] = [breathAt(ms), breathAt(ms + 100)]
      expect(Math.sign(next.size - now.size), `after ${ms} ms`).toBe(now.is === 'in' ? 1 : -1)
    }
  })

  test('turns softly: it hardly moves at the top and at the bottom', () => {
    for (const turn of [0, 3950, 4000, 9950]) expect(speed(turn)).toBeLessThan(speed(2000) / 10)
  })

  test('is the same one after an hour, so nothing can drift', () => {
    for (const ms of [0, 1300, 4000, 8200]) {
      const [first, late] = [breathAt(ms), breathAt(60 * MINUTE + ms)]
      expect(late.is).toBe(first.is)
      expect(late.size).toBeCloseTo(first.size, 9)
    }
  })

  test('says how long it takes until the words change', () => {
    expect([0, 1500, 4000, 9999, 10_000].map((ms) => breathAt(ms).left)).toEqual([4000, 2500, 6000, 1, 4000])
  })
})

const at = (seconds: number) => new Date(Date.parse('2027-03-10T09:00:00.000Z') + seconds * 1000)

describe('an exercise', () => {
  test('runs with the clock, and never longer than it was meant to', () => {
    const calm = startCalm(at(0), 3)
    expect([0, 1, 90, 180, 500].map((seconds) => spentOn(calm, at(seconds)))).toEqual([0, 1000, 90_000, 180_000, 180_000])
  })

  test('waits, and goes on from the same place', () => {
    const waiting = pauseCalm(startCalm(at(0), 3), at(70))
    expect(spentOn(waiting, at(4000))).toBe(70_000)
    expect(pauseCalm(waiting, at(5000))).toBe(waiting)
    const again = goOnCalm(waiting, at(5000))
    expect(spentOn(again, at(5000))).toBe(70_000)
    expect(spentOn(again, at(5010))).toBe(80_000)
    expect(goOnCalm(again, at(5010))).toBe(again)
    expect(spentOn(pauseCalm(again, at(5010)), at(9000))).toBe(80_000)
    expect(again.startedAt).toEqual(at(0))
  })

  test('never goes back, also when somebody sets the clock back', () => {
    expect(spentOn(startCalm(at(0), 3), at(-60))).toBe(0)
    expect(spentOn(goOnCalm(pauseCalm(startCalm(at(0), 3), at(70)), at(80)), at(-60))).toBe(70_000)
  })

  test('counts only whole minutes', () => {
    expect([0, 59_999, 60_000, 119_999, 180_000].map(wholeMinutes)).toEqual([0, 0, 1, 1, 3])
  })
})

const STARTED = at(0)
const log = (world: World, minutes: number, startedAt = STARTED) => after(world, logCalm(world, { startedAt, minutes }))
const minutes = (world: World, day = TODAY) => amountOn(world.rows, 'calm_min', day)

describe('logging an exercise', () => {
  test('makes one log that says when it began and that a timer made it', () => {
    const world = log({ ...startedWorld(), now: at(200) }, 3)
    expect([...world.rows.logs.values()]).toMatchObject([
      { metric_id: findMetric(world.rows, 'calm_min')!.id, day: TODAY, at: STARTED.toISOString(), value: 3, source: 'timer', deleted_at: null },
    ])
  })

  test('grows while it runs, and never doubles', () => {
    let world = startedWorld()
    for (const whole of [1, 2, 3]) world = log(world, whole)
    expect(world.rows.logs.size).toBe(1)
    expect(minutes(world)).toBe(3)
    expect(logCalm(world, { startedAt: STARTED, minutes: 3 })).toEqual([])
    // Another tab that is behind takes nothing away.
    expect(logCalm(world, { startedAt: STARTED, minutes: 2 })).toEqual([])
  })

  test('counts only whole minutes, and nothing below one', () => {
    for (const none of [0, 0.9, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(logCalm(startedWorld(), { startedAt: STARTED, minutes: none })).toEqual([])
    }
    expect(minutes(log(startedWorld(), 2.9))).toBe(2)
  })

  test('adds up with other exercises of the day', () => {
    expect(minutes(log(log(startedWorld(), 3), 5, at(600)))).toBe(8)
  })

  test('belongs to the day on which it began, also after midnight and with a day that ends in the middle of it', () => {
    const night = new Date('2027-03-11T01:30:00.000Z')
    expect(minutes(log({ ...startedWorld(), now: new Date('2027-03-11T01:33:00.000Z') }, 3, night))).toBe(3)
    const late = new Date('2027-03-11T03:58:00.000Z')
    const world = log({ ...startedWorld(), now: new Date('2027-03-11T04:03:00.000Z') }, 5, late)
    expect([minutes(world), minutes(world, '2027-03-11')]).toEqual([5, null])
  })

  test('can be taken back, and comes back only when it goes on', () => {
    const world = startedWorld()
    const step = logCalm(world, { startedAt: STARTED, minutes: 1 })
    const next = after(world, step)
    const back = after(next, undo(next, step))
    expect(minutes(back)).toBeNull()
    expect(logCalm(back, { startedAt: STARTED, minutes: 1 })).toEqual([])
    expect(minutes(log(back, 2))).toBe(2)
    expect(log(back, 2).rows.logs.size).toBe(1)
  })

  test('taking back a later minute after the first one was taken back leaves nothing', () => {
    let world = log(startedWorld(), 1)
    world = after(world, removeLog(world, { id: [...world.rows.logs.keys()][0]! }))
    const step = logCalm(world, { startedAt: STARTED, minutes: 2 })
    const next = after(world, step)
    expect(minutes(next)).toBe(2)
    expect(minutes(after(next, undo(next, step)))).toBeNull()
  })

  test('needs a planner that knows calm minutes', () => {
    expect(logCalm(makeWorld(), { startedAt: STARTED, minutes: 3 })).toEqual([])
  })
})
