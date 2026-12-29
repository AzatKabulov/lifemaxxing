import { addDays, dayRowOf, finishCheckIn, logMetric, removeLog, type Change, type World } from '@lifemaxxxing/core'
import { Refused, type Store } from '@lifemaxxxing/data'
import { DAY, makeLaptop, moment, ready, settled, until, type Laptop } from '@lifemaxxxing/data/testing'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { sealKeeper } from './seal.ts'

let laptop: Laptop
beforeEach(() => {
  laptop = makeLaptop()
})
afterEach(() => laptop.closeAll())

const daysAgo = (days: number) => addDays(DAY, -days)
const drink = (day: string) => (world: World) => logMetric(world, { metric: 'water_ml', value: 750, day })
const sealed = (store: Store) => [...(store.read().rows?.days.values() ?? [])].filter(({ sealed_at }) => sealed_at).map(({ day }) => day)

/** What another laptop has logged, before this one opens the planner. */
async function loggedBefore(...days: string[]) {
  const store = await ready(laptop.open())
  for (const day of days) store.act(drink(day))
  await settled(store)
  laptop.closeAll()
}

function keep(store: Store, isHidden = () => false, isBusy = () => false, every = 20) {
  const keeper = sealKeeper({ isHidden, isBusy, wait: 5, every })
  return { ...keeper, stop: keeper.tieTo(store) }
}

test('every day that is over is sealed by itself, however many there are, and Undo leaves them alone', async () => {
  await loggedBefore(...Array.from({ length: 40 }, (_, i) => daysAgo(i)))
  const store = await ready(laptop.open())
  // It begins at once and goes on by itself, not only once a minute.
  keep(store, undefined, undefined, 60_000)
  await until(() => sealed(store).length === 39, () => sealed(store).length)
  await settled(store)
  expect(sealed(store)).not.toContain(DAY)
  expect(store.undo()).toBeNull()
})

test('nothing is sealed from an old copy: first the server has to give its news', async () => {
  await loggedBefore(daysAgo(1))
  const store = await settled(laptop.open())
  let isFresh = false
  keep({ ...store, read: () => ({ ...store.read(), loadedAt: isFresh ? laptop.time : null }) })
  store.act(drink(daysAgo(2)))
  await moment(60)
  expect(sealed(store)).toEqual([])
  isFresh = true
  await until(() => sealed(store).length === 2, () => sealed(store))
})

test('a change on an old day is sealed again, also when it is taken back', async () => {
  await loggedBefore(daysAgo(1))
  const store = await ready(laptop.open())
  keep(store)
  const score = () => dayRowOf(store.read().rows!, daysAgo(1))?.score
  await until(() => score() === 50, store.read)
  store.act(drink(daysAgo(1)))
  await until(() => score() === 100, store.read)
  store.undo()
  await until(() => score() === 50, store.read)
  store.act((world) => [...world.rows.logs.keys()].flatMap((id) => removeLog(world, { id })))
  await until(() => score() === null, store.read)
  expect(sealed(store)).toEqual([])
})

test('a page that stays open seals the day when it is over', async () => {
  const store = await settled(laptop.open())
  keep(store)
  store.act(drink(DAY))
  store.act((world) => finishCheckIn(world, { which: 'evening', day: DAY }))
  await moment(60)
  expect(sealed(store)).toEqual([])
  laptop.time = Date.parse('2027-03-11T04:00:30Z')
  await until(() => sealed(store).join() === DAY, () => sealed(store))
})

test('a page that nobody sees does nothing, and neither does one that was closed', async () => {
  await loggedBefore(daysAgo(1))
  const store = await settled(laptop.open())
  let isHidden = true
  const { stop } = keep(store, () => isHidden)
  await moment(60)
  expect(sealed(store)).toEqual([])
  isHidden = false
  await until(() => sealed(store).length === 1)
  stop()
  store.act(drink(daysAgo(2)))
  await moment(60)
  expect(sealed(store)).toHaveLength(1)
})

test('as long as somebody types or drags, nothing is looked through, but right after it', async () => {
  await loggedBefore(daysAgo(1))
  const store = await settled(laptop.open())
  let isBusy = true
  const world = vi.spyOn(store, 'quietly')
  // It doesn't have to wait for the next minute.
  const { stop } = keep(store, () => false, () => isBusy, 60_000)
  store.act(drink(daysAgo(2)))
  await moment(60)
  expect(world).not.toHaveBeenCalled()
  isBusy = false
  await until(() => sealed(store).length === 2, () => sealed(store))
  stop()
})

test('when the server says no to a seal, it is not tried again and again', async () => {
  await loggedBefore(daysAgo(1), daysAgo(2))
  const save = vi.fn<(changes: readonly Change[]) => Promise<never[]>>(() => Promise.reject(new Refused('No', '23514')))
  const said: boolean[] = []
  const keeper = sealKeeper({ isHidden: () => false, isBusy: () => false, wait: 5, every: 20 })
  const store = laptop.open({ server: { ...laptop.twin, save }, onRefused: ({ changes }) => said.push(keeper.refused(changes)) })
  keeper.tieTo(store)
  await until(() => said.length > 0, () => said)
  await moment(80)
  expect(save).toHaveBeenCalledOnce()
  expect(said).toEqual([true])
  expect(sealed(store)).toEqual([])
})

test('only a seal is a seal', async () => {
  const store = await settled(laptop.open())
  const keeper = sealKeeper({ isHidden: () => false, isBusy: () => false })
  store.act(drink(DAY))
  const evening = store.act((world) => finishCheckIn(world, { which: 'evening', day: DAY }))!
  expect(keeper.refused(evening.changes)).toBe(false)
  expect(keeper.refused(store.act(drink(DAY))!.changes)).toBe(false)
})
