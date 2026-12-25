import { describe, expect, test } from 'vitest'
import { logMetric } from './actions.ts'
import { CARDS, cardsOf, changeSettings, glassOf, gridOf, settingsOf, type CardKey } from './cards.ts'
import { apply, undo } from './changes.ts'
import { ringsOf } from './rings.ts'
import { firstStart } from './start.ts'
import { after, startedWorld } from './testing.ts'

const LAPTOP = { timezone: 'UTC', color: 'phthalo', sound: true, less_motion: false } as const
const small = (...keys: string[]) => keys.map((key) => ({ key, size: 'small' as const }))
const wide = (key: string) => ({ key, size: 'wide' as const })

describe('the order of the cards', () => {
  test('at the start is the one of the plan', () => {
    expect(cardsOf(startedWorld().rows).map(({ key }) => key)).toEqual([
      'quick_tasks', 'food', 'sleep', 'quit', 'move', 'supplements', 'habits', 'reading', 'people', 'calm', 'projects', 'quote',
    ])
  })

  test('leaves out what is hidden, and what this version does not know', () => {
    const { rows } = startedWorld()
    const cards = new Map([...rows.cards].map(([id, card]) => [id, { ...card, visible: card.key !== 'sleep', key: card.key === 'quote' ? 'later' : card.key }]))
    const keys = cardsOf({ ...rows, cards }).map(({ key }) => key)
    expect(keys).toHaveLength(CARDS.length - 2)
    expect(keys).not.toContain('sleep')
  })

  test('is the same on every laptop when two cards have the same place', () => {
    const { rows } = startedWorld()
    const same = [...rows.cards].map(([id, card]) => [id, { ...card, sort: 10 }] as const)
    const keys = [same, same.toReversed()].map((cards) => cardsOf({ ...rows, cards: new Map(cards) }).map(({ key }) => key))
    expect(keys[0]).toEqual(keys[1])
  })

  test('has room between two cards, and a card that is new comes with the next visit', () => {
    const { rows } = startedWorld()
    const sorts = [...rows.cards.values()].map(({ sort }) => sort)
    expect(sorts).toEqual(CARDS.map((_, i) => (i + 1) * 10))
    const cards = new Map([...rows.cards].slice(0, 1))
    const world = { ...startedWorld(), rows: { ...rows, cards } }
    expect(apply(world.rows, firstStart(world, LAPTOP)).cards.size).toBe(CARDS.length)
  })
})

const spans = (cards: Parameters<typeof gridOf>[0]) => gridOf(cards).map(({ wide: laptop, half }) => [laptop, half])

describe('the rows of the grid', () => {
  test('three small cards share a row, and a wide one takes two parts of it', () => {
    expect(spans(small('a', 'b', 'c'))).toEqual([[2, 3], [2, 3], [2, 6]])
    expect(spans([wide('a'), ...small('b')])).toEqual([[4, 6], [2, 6]])
    expect(spans([...small('a'), wide('b')])).toEqual([[2, 6], [4, 6]])
  })

  test('what is left over in a row is shared by its cards', () => {
    expect(spans(small('a'))).toEqual([[6, 6]])
    expect(spans(small('a', 'b'))).toEqual([[3, 3], [3, 3]])
    expect(spans([wide('a'), wide('b')])).toEqual([[6, 6], [6, 6]])
    expect(spans([...small('a', 'b'), wide('c')])).toEqual([[3, 3], [3, 3], [6, 6]])
  })

  test('quick tasks always have a row of their own', () => {
    expect(spans([...small('a'), { key: 'quick_tasks', size: 'small' }, ...small('b', 'c')])).toEqual([[6, 6], [6, 6], [3, 3], [3, 3]])
  })

  test('has no holes and keeps the order, whatever is shown', () => {
    const keys = CARDS.map(({ key }) => key)
    for (let mask = 0; mask < 2 ** keys.length; mask += 7) {
      const cards = CARDS.filter((_, i) => mask & (1 << i)).map(({ key }, i) => ({ key, size: (mask >> i) & 1 ? ('wide' as const) : ('small' as const) }))
      const grid = gridOf(cards)
      expect(grid.map(({ key }) => key)).toEqual(cards.map(({ key }) => key))
      for (const name of ['wide', 'half'] as const) {
        let used = 0
        for (const card of grid) {
          used += card[name]
          expect(used).toBeLessThanOrEqual(6)
          if (used === 6) used = 0
        }
        expect(used).toBe(0)
      }
    }
  })
})

describe('the settings of a card', () => {
  test('are the start values until the owner changes one, and only that one is saved', () => {
    const world = startedWorld()
    expect(settingsOf(world.rows, 'food')).toEqual({ glass: 250, bottle: 500 })
    const next = after(world, changeSettings(world, { key: 'food', settings: { glass: 300 } }))
    expect(settingsOf(next.rows, 'food')).toEqual({ glass: 300, bottle: 500 })
    expect([...next.rows.cards.values()].find(({ key }) => key === 'food')?.settings).toEqual({ glass: 300 })
  })

  test('that are back at the start value are not saved any more, and Undo works', () => {
    const world = startedWorld()
    const changes = changeSettings(world, { key: 'food', settings: { glass: 300 } })
    const next = after(world, changes)
    const back = after(next, changeSettings(next, { key: 'food', settings: { glass: 250 } }))
    expect([...back.rows.cards.values()].find(({ key }) => key === 'food')?.settings).toEqual({})
    expect(settingsOf(after(next, undo(next, changes)).rows, 'food').glass).toBe(250)
    expect(changeSettings(world, { key: 'food', settings: { glass: 250 } })).toEqual([])
  })

  test('that make no sense are read as the start values', () => {
    const { rows } = startedWorld()
    const cards = new Map([...rows.cards].map(([id, card]) => [id, { ...card, settings: { glass: 'big', bottle: 0, list: ['One thing', 5] } }]))
    expect(settingsOf({ ...rows, cards }, 'food')).toEqual({ glass: 250, bottle: 500 })
    expect(settingsOf({ ...rows, cards }, 'quote')).toEqual({ list: null })
  })

  test('are kept when another one changes', () => {
    const world = startedWorld()
    const first = after(world, changeSettings(world, { key: 'food', settings: { glass: 300 } }))
    const next = after(first, changeSettings(first, { key: 'food', settings: { bottle: 750 } }))
    expect(settingsOf(next.rows, 'food')).toEqual({ glass: 300, bottle: 750 })
  })

  test('the size of the glass counts for the water ring too', () => {
    const world = startedWorld()
    const next = after(world, [...changeSettings(world, { key: 'food', settings: { glass: 300 } }), ...logMetric(world, { metric: 'water_ml', value: 600 })])
    expect(glassOf(next.rows)).toBe(300)
    expect(ringsOf(next.rows, '2027-03-10')).toEqual([{ key: 'water', have: 2, of: 5, part: 0.4 }])
  })
})

test('every card has a name', () => {
  const names: Record<CardKey, string> = Object.fromEntries(CARDS.map(({ key, name }) => [key, name])) as Record<CardKey, string>
  expect(new Set(Object.values(names)).size).toBe(CARDS.length)
})
