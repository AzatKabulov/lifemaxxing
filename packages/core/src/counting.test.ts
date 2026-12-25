import { expect, test } from 'vitest'
import { addItem, finishItem, reopenItem } from './actions.ts'
import { rowId, undo, type World } from './changes.ts'
import { countMore, numberFrom } from './counting.ts'
import { usualOf } from './known.ts'
import { amountOn } from './logged.ts'
import { after, startedWorld } from './testing.ts'

const TODAY = '2027-03-10'
const YESTERDAY = '2027-03-09'
const pages = (world: World, day = TODAY) => amountOn(world.rows, 'pages', day)
const count = (world: World, by: number, day = TODAY) => after(world, countMore(world, { metric: 'pages', by, day }))

test('one log for each time, and Undo takes away only that one', () => {
  const world = count(count(startedWorld(), 3), 10)
  expect(pages(world)).toBe(13)
  const changes = countMore(world, { metric: 'pages', by: -2, day: TODAY })
  const next = after(world, changes)
  expect([changes.length, pages(next), pages(after(next, undo(next, changes)))]).toEqual([1, 11, 13])
})

test('it never goes below 0', () => {
  expect(countMore(startedWorld(), { metric: 'pages', by: -1, day: TODAY })).toEqual([])
  expect(pages(count(count(startedWorld(), 3), -10))).toBe(0)
})

test('what a line had counted can be taken back, and after that it still counts from 0', () => {
  const world = startedWorld()
  const added = addItem(world, { title: 'Read 20 pages', day: TODAY, ...usualOf(world.rows, 'Read 20 pages') })
  const id = rowId(added[0]!)
  const planned = after(world, added)
  const read = after(planned, finishItem(planned, { id }))
  const less = count(read, -5)
  expect(pages(less)).toBe(15)
  // Now only the 5 that were taken away are left.
  const open = after(less, reopenItem(less, { id }))
  expect(pages(count(open, 1))).toBe(1)
  expect(countMore(open, { metric: 'pages', by: -1, day: TODAY })).toMatchObject([{ row: { value: 5 } }])
})

test('it belongs to the day it was given for, and never to one that has not come yet', () => {
  const world = count(startedWorld(), 4, YESTERDAY)
  expect([pages(world, YESTERDAY), pages(world)]).toEqual([4, null])
  expect(countMore(world, { metric: 'pages', by: 4, day: '2027-03-11' })).toEqual([])
  expect(countMore(world, { metric: 'pages', by: Number.NaN, day: TODAY })).toEqual([])
})

test.each([
  ['8000', 8000],
  [' 8,000 ', 8000],
  ['8.000', 8000],
  ['12 500', 12_500],
  ['8k', 8000],
  ['7.5k', 7500],
  ['20 pages', 20],
  ['0', 0],
  ['', null],
  ['many', null],
  ['-5', null],
  ['3.5', null],
  ['1000001', null],
])('a whole number in a field: "%s"', (text, number) => expect(numberFrom(text)).toBe(number))
