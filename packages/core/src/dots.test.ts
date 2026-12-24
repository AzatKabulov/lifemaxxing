import { describe, expect, test } from 'vitest'
import { DOT_ROWS, GLYPHS, dotText } from './dots.ts'

describe('the dot numbers', () => {
  test.each(Object.entries(GLYPHS))('"%s" is seven rows of the same width', (_sign, rows) => {
    expect(rows).toHaveLength(DOT_ROWS)
    expect(new Set(rows.map((row) => row.length)).size).toBe(1)
    expect(rows.join('')).toMatch(/^[01]+$/)
  })

  test('all ten digits exist and look different', () => {
    const digits = '0123456789'.split('').map((digit) => GLYPHS[digit]?.join('|'))
    expect(digits).not.toContain(undefined)
    expect(new Set(digits).size).toBe(10)
  })

  test('signs stand next to each other with one empty column between them', () => {
    const text = dotText('7:30')
    expect(text.signs.map(({ sign, x }) => [sign, x])).toEqual([
      ['7', 0],
      [':', 6],
      ['3', 8],
      ['0', 14],
    ])
    expect(text.columns).toBe(19)
  })

  test('a sign without dots leaves a gap instead of breaking', () => {
    expect(dotText('1 2').columns).toBe(5 + 1 + 3 + 1 + 5)
    expect(dotText('?').signs).toHaveLength(1)
    expect(dotText('')).toEqual({ signs: [], columns: 0 })
  })
})
