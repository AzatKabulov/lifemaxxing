import { addItem } from '@lifemaxxxing/core'
import { startedWorld } from '@lifemaxxxing/core/testing'
import { expect, test } from 'vitest'
import type { Step } from './disk.ts'
import { openPocket } from './pocket.ts'
import { makeStorage } from './testing.ts'

const USER = 'made-up-user'
const world = startedWorld()
const step = (title: string): Step => ({ id: world.newId(), changes: addItem(world, { title }) })

test('what is put in is there at once, in its order, also for the next page', () => {
  const storage = makeStorage()
  const steps = Array.from({ length: 12 }, (_, i) => step(`Task ${i}`))
  const pocket = openPocket(USER, storage)
  for (const each of steps) pocket.put(each)
  expect(openPocket(USER, storage).read()).toEqual(steps)
  pocket.drop(steps[3]!.id)
  expect(openPocket(USER, storage).read()).toEqual(steps.filter((_, i) => i !== 3))
})

test('a tab hears that another one has taken a step out', () => {
  const storage = makeStorage()
  const [mine, other] = [openPocket(USER, storage), openPocket(USER, storage)]
  const [one, two] = [step('one'), step('two')]
  mine.put(one)
  mine.put(two)
  expect(mine.isTaken(one.id)).toBe(false)
  other.read()
  other.drop(one.id)
  mine.drop(two.id)
  expect([mine.isTaken(one.id), mine.isTaken(two.id)]).toEqual([true, false])
  expect([other.isTaken(one.id), other.isTaken(two.id)]).toEqual([false, true])
  expect(mine.isTaken(step('never seen').id)).toBe(false)
})

test('clearing it touches nothing else, and nobody else', () => {
  const storage = makeStorage()
  storage.setItem('look', '{}')
  const [mine, other] = [openPocket(USER, storage), openPocket('someone-else', storage)]
  const one = step('one')
  mine.put(step('two'))
  other.put(one)
  mine.clear()
  expect(mine.read()).toEqual([])
  expect(other.read()).toEqual([one])
  expect(storage.getItem('look')).toBe('{}')
})

test('a browser without room, and something that can not be read, do no harm', () => {
  const storage = makeStorage()
  const pocket = openPocket(USER, storage)
  pocket.put(step('one'))
  storage.setItem(storage.key(0)!, '{"broken')
  expect(pocket.read()).toEqual([])
  storage.setItem = () => {
    throw new DOMException('Full', 'QuotaExceededError')
  }
  expect(() => pocket.put(step('two'))).not.toThrow()
  expect(() => openPocket(USER, undefined).put(step('three'))).not.toThrow()
  expect(openPocket(USER, undefined).read()).toEqual([])
})
