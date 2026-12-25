import { describe, expect, test } from 'vitest'
import { quoteOf, QUOTES, quotesFrom } from './quotes.ts'
import { addDays } from './time.ts'

const TODAY = '2027-03-10'
const LIST = ['One', 'Two', 'Three', 'Four']

describe('the quote of a day', () => {
  test('is the same one all day, and another one the next day', () => {
    for (let i = 0; i < 40; i++) {
      const day = addDays(TODAY, i)
      expect(quoteOf(day, LIST)).toBe(quoteOf(day, LIST))
      expect(quoteOf(addDays(day, 1), LIST)).not.toBe(quoteOf(day, LIST))
    }
  })

  test('goes through the whole list before one comes again', () => {
    const seen = LIST.map((_, i) => quoteOf(addDays(TODAY, i), LIST))
    expect(new Set(seen)).toEqual(new Set(LIST))
  })

  test('is one of our own lines as long as the owner has no list', () => {
    expect(QUOTES).toContain(quoteOf(TODAY, null))
    expect(QUOTES).toContain(quoteOf(TODAY, []))
  })

  test('works for a day long ago too', () => {
    expect(LIST).toContain(quoteOf('1999-12-30', LIST))
  })
})

describe('another quote', () => {
  test('is always a new one, until all of them were there', () => {
    const seen = LIST.map((_, turn) => quoteOf(TODAY, LIST, turn))
    expect(new Set(seen)).toEqual(new Set(LIST))
    expect(quoteOf(TODAY, LIST, LIST.length)).toBe(quoteOf(TODAY, LIST))
  })

  test('is not the one of tomorrow, that one comes last', () => {
    expect(quoteOf(TODAY, LIST, LIST.length - 1)).toBe(quoteOf(addDays(TODAY, 1), LIST))
  })

  test('is the same one when there is only one', () => {
    expect([0, 1, 2].map((turn) => quoteOf(TODAY, ['One'], turn))).toEqual(['One', 'One', 'One'])
  })
})

describe('the list of the owner', () => {
  test('has one quote in each line, without empty lines and doubles', () => {
    expect(quotesFrom('  One \n\n \t \nTwo  words\r\nOne\n')).toEqual(['One', 'Two words'])
  })

  test('is our own again when it is empty or says the same', () => {
    expect(quotesFrom(' \n ')).toBeNull()
    expect(quotesFrom(QUOTES.join('\n'))).toBeNull()
    expect(quotesFrom([...QUOTES, 'One'].join('\n'))).toHaveLength(QUOTES.length + 1)
    expect(quotesFrom(QUOTES.slice(1).join('\n'))).toEqual(QUOTES.slice(1))
  })

  test('never gets longer than a settings row should be', () => {
    expect(quotesFrom('x'.repeat(1000))![0]).toHaveLength(300)
    expect(quotesFrom(Array.from({ length: 900 }, (_, i) => `Quote ${i}`).join('\n'))).toHaveLength(500)
  })
})

test('our own lines are ten, short, and all different', () => {
  expect(new Set(QUOTES).size).toBe(10)
  expect(Math.max(...QUOTES.map(({ length }) => length))).toBeLessThan(45)
})
