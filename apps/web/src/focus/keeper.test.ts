import { addTask, pauseFocus, startFocus, stopFocus, sumOn, type Change, type World } from '@lifemaxxing/core'
import { Refused, type Store } from '@lifemaxxing/data'
import { DAY, makeLaptop, moment, ready, settled, until, type Laptop } from '@lifemaxxing/data/testing'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { focusKeeper } from './keeper.ts'

const MINUTE = 60_000

let laptop: Laptop
beforeEach(() => {
  laptop = makeLaptop()
})
afterEach(() => laptop.closeAll())

const classic = (world: World) => startFocus(world, { work_min: 25, break_min: 5 })
const total = (store: Store) => sumOn(store.read().rows!, 'focus_min', DAY)
const logs = (store: Store) => [...store.read().rows!.logs.values()].filter(({ deleted_at }) => !deleted_at)

function keep(store: Store, isHidden = () => false) {
  const ring = vi.fn<() => void>()
  const said: string[] = []
  const undos: (() => void)[] = []
  const names: (string | null)[] = []
  const keeper = focusKeeper({
    isHidden,
    ring,
    say: (text, undo) => {
      said.push(text)
      if (undo) undos.push(undo)
    },
    name: (words) => names.push(words),
    wait: 5,
    every: 10,
  })
  return { ...keeper, ring, said, undos, names, stop: keeper.tieTo(store) }
}

test('a round counts when its work is over, with a sound and words, and the end of the break is heard too', async () => {
  const store = await settled(laptop.open())
  const { ring, said, undos, names } = keep(store)
  store.act(classic)
  await until(() => names.at(-1) === 'Focus until 09:25', () => names)
  laptop.time += 24.9 * MINUTE
  await moment(40)
  expect([total(store), said]).toEqual([0, []])
  laptop.time += 0.1 * MINUTE
  await until(() => said.length > 0)
  await until(() => names.at(-1) === 'Break until 09:30', () => names)
  expect([total(store), said]).toEqual([25, ['25 focus minutes']])
  laptop.time += 5 * MINUTE
  await until(() => said.length > 1)
  expect([said.at(-1), names.at(-1)]).toEqual(['The break is over.', null])
  expect(ring).toHaveBeenCalledTimes(2)
  undos[0]!()
  await moment(40)
  expect([total(store), said.length]).toEqual([0, 2])
})

test('one that ended while the laptop was closed counts at the next visit: once, in full and without a sound', async () => {
  const before = await ready(laptop.open())
  const task = before.act((world) => addTask(world, { title: 'Write the letter' }))!.changes[0]!
  const item_id = task.op === 'add' ? task.row.id : task.id
  before.act((world) => startFocus(world, { work_min: 50, break_min: 10, item_id }))
  await settled(before)
  laptop.closeAll()
  laptop.time += 9 * 60 * MINUTE

  const store = laptop.open()
  const { ring, said, stop } = keep(store)
  await until(() => said.length > 0)
  expect([total(store), said]).toEqual([50, ['Write the letter: 50 focus minutes']])
  expect(ring).not.toHaveBeenCalled()
  await settled(store)
  stop()
  laptop.closeAll()

  const again = await settled(laptop.open())
  const { said: more } = keep(again)
  await moment(40)
  expect([total(again), logs(again).length, more]).toEqual([50, 1, []])
})

test('a round that was stopped on another laptop while this one slept only counts what was done', async () => {
  const store = await settled(laptop.open())
  const { said } = keep(store)
  store.act(classic)
  await settled(store)
  laptop.time += 10 * MINUTE
  const stops: Change[] = []
  store.quietly((world) => {
    stops.push(...stopFocus(world))
    return []
  })
  await laptop.twin.save(stops)
  laptop.time += 3 * 60 * MINUTE
  await until(() => total(store) === 10, () => total(store))
  await moment(40)
  expect([total(store), logs(store).length, said]).toEqual([10, 1, []])
})

test('without a connection it counts too', async () => {
  const store = await settled(laptop.open())
  store.act(classic)
  await settled(store)
  const { said } = keep(store)
  laptop.online = false
  laptop.time += 60 * MINUTE
  await until(() => said.length > 0)
  expect([total(store), said]).toEqual([25, ['25 focus minutes']])
})

test('two laptops that both see its end count it once', async () => {
  const one = await settled(laptop.open())
  one.act(classic)
  await settled(one)
  const two = await settled(laptop.open())
  const [first, second] = [keep(one), keep(two, () => true)]
  await until(() => first.isRunning() && second.isRunning())
  laptop.time += 25 * MINUTE
  await until(() => total(one) === 25 && total(two) === 25, () => [total(one), total(two)])
  await Promise.all([settled(one), settled(two)])
  const later = await settled(laptop.open())
  expect([total(later), logs(later).length]).toEqual([25, 1])
})

test('words wait until somebody looks', async () => {
  const store = await settled(laptop.open())
  let isHidden = true
  const { ring, said, wake } = keep(store, () => isHidden)
  store.act(classic)
  laptop.time += 25 * MINUTE
  await until(() => total(store) === 25)
  expect([ring.mock.calls.length, said]).toEqual([1, []])
  isHidden = false
  wake()
  expect(said).toEqual(['25 focus minutes'])
})

test('it is heard on the second, not at the next look', async () => {
  const store = await settled(laptop.open())
  const ring = vi.fn<() => void>()
  const keeper = focusKeeper({ isHidden: () => false, ring, say: () => {}, name: () => {}, every: 60_000 })
  store.act(classic)
  laptop.time += 25 * MINUTE - 30
  const stop = keeper.tieTo(store)
  await moment(10)
  expect(ring).not.toHaveBeenCalled()
  laptop.time += 30
  await until(() => ring.mock.calls.length === 1)
  stop()
})

test('a round that waits does not end, and a page that is closed does nothing', async () => {
  const store = await settled(laptop.open())
  const { said, stop, names } = keep(store)
  store.act(classic)
  laptop.time += 10 * MINUTE
  store.act(pauseFocus)
  laptop.time += 90 * MINUTE
  await until(() => names.at(-1) === 'Focus paused')
  await moment(40)
  expect([total(store), said]).toEqual([0, []])
  stop()
  // The one that waited ends here with its 10 minutes.
  store.act(classic)
  laptop.time += 90 * MINUTE
  await moment(40)
  expect([total(store), said, names.at(-1)]).toEqual([10, [], null])
})

test('when the server says no, it is not tried again and again', async () => {
  const store = await settled(laptop.open())
  store.act(classic)
  await settled(store)
  laptop.closeAll()
  laptop.time += 60 * MINUTE
  const save = vi.fn<(changes: readonly Change[]) => Promise<never[]>>(() => Promise.reject(new Refused('No', '23514')))
  const refusing = laptop.open({ server: { ...laptop.twin, save }, onRefused: () => {} })
  keep(refusing)
  await until(() => save.mock.calls.length > 0)
  await moment(80)
  expect(save).toHaveBeenCalledOnce()
  expect(total(refusing)).toBe(0)
})
