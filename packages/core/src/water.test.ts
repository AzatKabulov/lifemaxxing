import { describe, expect, it } from 'vitest'
import { logMetric, removeLog } from './actions.ts'
import { changeSettings } from './cards.ts'
import { rowId } from './changes.ts'
import { after, startedWorld } from './testing.ts'
import { drinksOn, glassesOf, isTimeKnown, litres, mlFrom, stepMl, waterWords } from './water.ts'

const TODAY = '2027-03-10'

describe('mlFrom', () => {
  it.each([
    ['250', 250],
    ['250 ml', 250],
    ['250ml', 250],
    [' 330 ML ', 330],
    ['33 cl', 330],
    ['1.5 l', 1500],
    ['1,5 L', 1500],
    ['2 liters', 2000],
    ['1 litre', 1000],
    ['0.25 l', 250],
    // Nobody drinks a glass of 2 ml.
    ['2', 2000],
    ['1.5', 1500],
    ['0,3', 300],
    ['20', 20],
    ['10', 10_000],
    ['1500', 1500],
  ])('reads "%s"', (text, ml) => {
    expect(mlFrom(text)).toBe(ml)
  })

  it.each(['', ' ', 'much', '0', '0 ml', '-250', '1.5.2', '250 g', '20 l', '20000', '11', '1e3', '5 ml', '2 iters', '1 l 5'])('does not take "%s"', (text) => {
    expect(mlFrom(text)).toBeNull()
  })
})

describe('stepMl', () => {
  it('goes from one round number to the next', () => {
    expect(stepMl(250, 1, 50)).toBe(300)
    expect(stepMl(250, -1, 50)).toBe(200)
    expect(stepMl(330, 1, 50)).toBe(350)
    expect(stepMl(330, -1, 50)).toBe(300)
    expect(stepMl(1500, 1, 250)).toBe(1750)
  })

  it('stays between the smallest and the biggest amount', () => {
    expect(stepMl(50, -1, 50)).toBe(50)
    expect(stepMl(30, -1, 50)).toBe(50)
    expect(stepMl(250, -1, 250)).toBe(250)
    expect(stepMl(10_000, 1, 250)).toBe(10_000)
  })
})

describe('words', () => {
  it('say liters without needless zeros', () => {
    expect(litres(1000)).toBe('1')
    expect(litres(1500)).toBe('1.5')
    expect(litres(1250)).toBe('1.25')
    expect(litres(0)).toBe('0')
    expect(litres(333)).toBe('0.33')
  })

  it('say how many glasses that is, like the ring does', () => {
    const { rows } = startedWorld()
    expect(glassesOf(rows, 1000)).toBe(4)
    expect(glassesOf(rows, 1100)).toBe(4.4)
    expect(glassesOf(rows, 0)).toBe(0)
  })

  it('know a glass and a bottle by their size', () => {
    const start = startedWorld()
    expect(waterWords(start.rows, 250)).toBe('1 glass')
    expect(waterWords(start.rows, 500)).toBe('1 bottle')
    expect(waterWords(start.rows, 750)).toBe('750 ml')
    const { rows } = after(start, changeSettings(start, { key: 'food', settings: { glass: 330, bottle: 1000 } }))
    expect(waterWords(rows, 330)).toBe('1 glass')
    expect(waterWords(rows, 250)).toBe('250 ml')
    expect(waterWords(rows, 1000)).toBe('1 bottle')
  })
})

describe('drinksOn', () => {
  it('gives the water of one day in the order in which it was drunk', () => {
    let world = startedWorld()
    const drink = (now: string, value: number, day = TODAY) => {
      world = { ...world, now: new Date(now) }
      const changes = logMetric(world, { metric: 'water_ml', value, day })
      world = after(world, changes)
      return rowId(changes[0]!)
    }
    const late = drink('2027-03-10T15:00:00.000Z', 500)
    const early = drink('2027-03-10T08:00:00.000Z', 250)
    const gone = drink('2027-03-10T09:00:00.000Z', 300)
    drink('2027-03-10T09:30:00.000Z', 750, '2027-03-09')
    world = after(world, removeLog(world, { id: gone }))
    world = after(world, logMetric(world, { metric: 'steps', value: 5000 }))
    expect(drinksOn(world.rows, TODAY).map(({ id }) => id)).toEqual([early, late])
  })

  it('puts a drink where it was drunk, also when it was entered later', () => {
    const world = startedWorld()
    const [first, second] = [500, 250].map((value) => logMetric(world, { metric: 'water_ml', value })[0]!)
    const drinks = { ...world.rows, logs: new Map(after(world, [first!, second!]).rows.logs) }
    const log = drinks.logs.get(rowId(second!))!
    drinks.logs.set(log.id, { ...log, at: '2027-03-10T07:00:00.000Z', created_at: '2027-03-10T10:00:00.000Z', source: 'item' })
    expect(drinksOn(drinks, TODAY).map(({ value }) => value)).toEqual([250, 500])
    // A line of the day knows when it was, although it was ticked later.
    expect(isTimeKnown(drinksOn(drinks, TODAY)[0]!)).toBe(true)
  })

  it('knows no time for what was written down on another day', () => {
    const world = startedWorld()
    const { rows } = after(world, [
      ...logMetric(world, { metric: 'water_ml', value: 250 }),
      ...logMetric(world, { metric: 'water_ml', value: 250, day: '2027-03-09' }),
    ])
    expect(isTimeKnown(drinksOn(rows, TODAY)[0]!)).toBe(true)
    expect(isTimeKnown(drinksOn(rows, '2027-03-09')[0]!)).toBe(false)
  })
})
