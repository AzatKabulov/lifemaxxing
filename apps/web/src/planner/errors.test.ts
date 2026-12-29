import { makeLaptop, onServer, ready, settled, type Laptop } from '@lifemaxxxing/data/testing'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { errorNotes } from './errors.ts'

let laptop: Laptop
beforeEach(() => {
  laptop = makeLaptop()
})
afterEach(() => laptop.closeAll())

const twice = () => new Error('Again and again')
const written = async () => [...(await onServer(laptop)).client_errors.values()]

async function opened() {
  const store = await ready(laptop.open())
  const { note, writeTo } = errorNotes('abc1234', () => '/week')
  const stop = writeTo(store)
  return { store, note, stop }
}

test('a mistake is written down with where it happened and in which version', async () => {
  const { store, note } = await opened()
  const mistake = new TypeError('This is not a function')
  note(mistake)
  await settled(store)
  expect(await written()).toMatchObject([
    { message: 'TypeError: This is not a function', stack: mistake.stack, place: '/week', version: 'abc1234' },
  ])
  expect(store.undo()).toBeNull()
})

test('what happens before the rows are there is written down later', async () => {
  const store = laptop.open()
  const { note, writeTo } = errorNotes('abc1234', () => '/')
  note(new Error('Early'))
  writeTo(store)
  note(new Error('A little later'))
  await settled(store)
  expect((await written()).map(({ message }) => message).toSorted()).toEqual(['Error: A little later', 'Error: Early'])
})

test('the same one is written down once, and never more than twenty in all', async () => {
  const { store, note } = await opened()
  for (let i = 0; i < 5; i += 1) note(twice())
  await settled(store)
  expect(await written()).toHaveLength(1)
  // The same words from another place in the code are another mistake.
  note(new Error('Again and again'))
  for (let i = 0; i < 30; i += 1) note(new Error(`Number ${i}`))
  await settled(store)
  const messages = (await written()).map(({ message }) => message)
  expect(messages).toHaveLength(20)
  expect(messages.filter((message) => message === 'Error: Again and again')).toHaveLength(2)
})

test('anything can be thrown', async () => {
  const { store, note } = await opened()
  const itself: { me?: unknown } = {}
  itself.me = itself
  for (const thrown of ['Just words', undefined, null, { code: 7 }, 12n, itself, Symbol('odd')]) note(thrown)
  await settled(store)
  expect((await written()).map(({ message }) => message).toSorted()).toEqual([
    'Just words',
    'bigint',
    'null',
    'object',
    'symbol',
    'undefined',
    '{"code":7}',
  ])
})

test('nothing is written any more after it was stopped', async () => {
  const { store, note, stop } = await opened()
  stop()
  note(new Error('Too late'))
  await settled(store)
  expect(await written()).toEqual([])
})
