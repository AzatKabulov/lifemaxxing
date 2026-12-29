import {
  addDays,
  addHabit,
  addItem,
  changeItem,
  changeNight,
  dayScoreOf,
  daysToSeal,
  factsOf,
  finishCheckIn,
  finishItem,
  logMetric,
  placeLeftovers,
  removeItem,
  removeLog,
  reopenItem,
  saveFeeling,
  tickHabit,
  type Change,
  type LeftoverPlace,
  type Tables,
  type World,
} from '@lifemaxxxing/core'
import { NoAnswer, type Server, type Store } from '@lifemaxxxing/data'
import { DAY, dice, itemsOf, makeLaptop, makeStorage, moment, onServer, plain, ready, settled, until, type Laptop } from '@lifemaxxxing/data/testing'
import { afterEach, expect, test } from 'vitest'
import { sealKeeper } from './seal.ts'

// Two laptops with a connection of their own. Both change the same few days and both seal them, so their seals cross
// all the time. In the end every seal has to say what the rows say, on both laptops and on the server.
// There is no database of a browser here, so each one has a copy of its own. What was not sent waits in its pocket.

let shared: Laptop
afterEach(() => shared.closeAll())

type Roll = (sides: number) => number

/** One of the two, with everything that belongs to it alone. */
function makeOwn(roll: Roll) {
  const refused: unknown[] = []
  let stop: (() => void) | undefined
  let looks = 0
  const storage = makeStorage()
  const own = {
    online: true,
    refused,
    store: null as unknown as Store,
    /** Opens the planner, also again after a reload. Without a copy it needs the server for that. */
    async open() {
      own.online = true
      stop?.()
      if (own.store) shared.close(own.store)
      const keeper = sealKeeper({ isHidden: () => false, isBusy: () => ++looks % 3 === 0, wait: 3, every: 15 })
      const connect = async () => {
        await moment(roll(3))
        if (!own.online) throw new NoAnswer('Failed to fetch')
      }
      const server: Server = {
        async load(since) {
          await connect()
          return shared.twin.load(since)
        },
        async save(changes) {
          await connect()
          const rows = await shared.twin.save(changes)
          // It has arrived, but nobody hears about it.
          if (roll(8) === 0) throw new NoAnswer('Failed to fetch')
          return rows
        },
      }
      own.store = shared.open({ server, storage, onRefused: ({ changes }, error) => refused.push([error.message, changes]) })
      await ready(own.store)
      stop = keeper.tieTo(own.store)
    },
  }
  return own
}

/** Something that changes one of the last days, picked by chance. */
function something({ rows }: { rows: Tables }, today: string, roll: Roll): (world: World) => Change[] {
  const pick = <Kind>(from: readonly Kind[]): Kind => from[roll(from.length)]!
  const day = addDays(today, -roll(4))
  const id = pick(itemsOf(rows))?.id ?? ''
  const log = pick([...rows.logs.values()])?.id ?? ''
  const habit = pick([...rows.habits.values()]).id
  const which = pick(['morning', 'evening'] as const)
  return pick<(world: World) => Change[]>([
    (world) => addItem(world, { title: `Line ${roll(100)}`, day, start_min: pick([null, roll(1440)]) }),
    (world) => addItem(world, { title: 'Read 20 pages', day }),
    (world) => finishItem(world, { id }),
    (world) => finishItem(world, { id }),
    (world) => reopenItem(world, { id }),
    (world) => changeItem(world, { id, day, start_min: roll(1440) }),
    (world) => removeItem(world, { id }),
    (world) => logMetric(world, { metric: 'water_ml', value: 250, day }),
    (world) => logMetric(world, { metric: 'water_ml', value: 750, day }),
    (world) => removeLog(world, { id: log }),
    (world) => changeNight(world, { day, from: 1380 + roll(4) * 15, to: 420, source: 'check_in' }),
    (world) => saveFeeling(world, { which, day, metric: pick(['mood', 'energy']), value: pick([null, 1, 5]) }),
    (world) => tickHabit(world, { id: habit, day, done: roll(2) === 0 }),
    (world) => finishCheckIn(world, { which, day }),
    (world) =>
      placeLeftovers(
        world,
        itemsOf(rows).flatMap((item) => (item.day === day ? [{ id: item.id, day, to: pick<LeftoverPlace>([{ day: addDays(day, 1) }, 'later', 'drop']) }] : [])),
      ),
  ])
}

test.each(Array.from({ length: 8 }, (_, i) => i + 1))('whatever two laptops do without each other, every seal says what the rows say (%i)', async (start) => {
  shared = makeLaptop()
  const roll = dice(start)
  const [one, two] = [makeOwn(roll), makeOwn(roll)]
  await one.open()
  // Undo never reaches these two. Without them an old day would rightly keep a ring that is not there any more.
  for (const name of ['Stretch', 'Vegetables']) one.store.quietly((world) => addHabit(world, { name, start_day: addDays(DAY, -30) }))
  await settled(one.store)
  await two.open()
  await until(() => two.store.read().rows!.habits.size === 2)

  for (let i = 0; i < 90; i++) {
    const own = roll(2) === 0 ? one : two
    const what = roll(16)
    if (what === 0) own.online = !own.online
    else if (what === 1) await own.open()
    else if (what === 2) await moment(roll(12))
    else if (what === 3) {
      shared.time += 40_000
      own.store.wake()
    } else if (what === 4 && roll(4) === 0) shared.time += 86_400_000
    else if (what === 5) own.store.undo()
    else {
      const today = new Date(shared.time).toISOString().slice(0, 10)
      own.store.act(something({ rows: own.store.read().rows! }, today, roll))
    }
  }

  // Both have a connection again. What one of them seals the other one hears later, so that takes a few times.
  const both = [one, two]
  for (const own of both) own.online = true
  const world = (rows: Tables): World => ({ rows, now: new Date(shared.time), timezone: 'UTC', userId: shared.userId, newId: () => '' })
  const same = (rows: Tables) => JSON.stringify(both.map(({ store }) => plain(store.read().rows))) === JSON.stringify([plain(rows), plain(rows)])
  let rows = await onServer(shared)
  for (let round = 0; round < 12; round++) {
    shared.time += 40_000
    for (const { store } of both) store.wake()
    await moment(30)
    for (const { store } of both) await settled(store)
    rows = await onServer(shared)
    if (same(rows) && daysToSeal(world(rows)).length === 0) break
  }
  expect(both.flatMap(({ refused }) => refused)).toEqual([])
  for (const { store } of both) expect(plain(store.read().rows)).toEqual(plain(rows))
  expect(daysToSeal(world(rows))).toEqual([])

  const seals = [...rows.days.values()].filter(({ sealed_at }) => sealed_at)
  expect(seals.length).toBeGreaterThan(0)
  for (const { day, facts, score } of seals) {
    expect(facts).toEqual(factsOf(rows, day))
    // Without its row a day has only the score that its logs and lines give.
    expect(score).toBe(dayScoreOf({ ...world(rows), rows: { ...rows, days: new Map() } }, day))
  }
}, 30_000)
