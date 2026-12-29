import 'fake-indexeddb/auto'
import {
  apply,
  changeItem,
  changeProfile,
  finishItem,
  logMetric,
  removeItem,
  reopenItem,
  type Change,
  type World,
} from '@lifemaxxxing/core'
import { afterEach, expect, test } from 'vitest'
import type { Step } from './disk.ts'
import { NoAnswer, type Server } from './server.ts'
import type { Store } from './store.ts'
import { add, dice, itemsOf, makeLaptop, moment, onServer, plain, ready, settled, until, whileClosing, type Laptop } from './testing.ts'

// Two tabs, clicks, reloads, a connection that comes and goes and answers that get lost, all mixed by chance.
// In the end, everything has to be there exactly once, in every tab and on the server.

let laptop: Laptop
afterEach(() => laptop.closeAll())

/** The same things in the same order, so they can be compared as text. */
const sorted = (value: unknown): unknown =>
  typeof value === 'object' && value && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value)
          .toSorted(([a], [b]) => (a < b ? -1 : 1))
          .map(([name, inner]) => [name, sorted(inner)]),
      )
    : value

const COLORS = ['violet', 'gold', 'red'] as const

/** Something that can be done in a tab, picked by chance. */
function something(roll: (sides: number) => number, store: Store, name: string): Step | null {
  const items = itemsOf(store.read().rows)
  const id = items[roll(Math.max(1, items.length))]?.id ?? ''
  const actions: ((world: World) => Change[])[] = [
    add(name),
    (world) => logMetric(world, { metric: 'water_ml', value: 250 }),
    (world) => finishItem(world, { id }),
    (world) => finishItem(world, { id }),
    (world) => reopenItem(world, { id }),
    (world) => changeItem(world, { id, title: `${name} changed`, start_min: roll(1440) }),
    (world) => removeItem(world, { id }),
    (world) => changeProfile(world, { color: COLORS[roll(COLORS.length)]! }),
  ]
  return store.act(actions[roll(actions.length)]!)
}

test.each(Array.from({ length: 8 }, (_, i) => i + 1))('whatever happens, nothing gets lost or mixed up (%i)', async (start) => {
  laptop = makeLaptop()
  const { twin } = laptop
  const roll = dice(start)
  const shaky: Server = {
    load: async (since) => {
      await moment(roll(3))
      return twin.load(since)
    },
    save: async (changes) => {
      await moment(roll(3))
      const rows = await twin.save(changes)
      if (roll(6) === 0) throw new NoAnswer('Failed to fetch')
      return rows
    },
  }
  const open = [await settled(laptop.open({ server: shaky })), await settled(laptop.open({ server: shaky }))]
  let model = await onServer(laptop)
  for (let i = 0; i < 120; i++) {
    const at = roll(open.length)
    const store = open[at]!
    const what = roll(20)
    if (what === 0) laptop.online = !laptop.online
    else if (what === 1) {
      if (roll(2) === 0) {
        whileClosing(() => {
          model = apply(model, something(roll, store, `Task ${i}`)?.changes ?? [])
          laptop.close(store)
        })
      } else laptop.close(store)
      open[at] = await ready(laptop.open({ server: shaky }))
    } else if (what === 2) await moment(roll(8))
    else if (what === 3) store.wake()
    else if (what === 4) laptop.time += 20_000
    else {
      const step = something(roll, store, `Task ${i}`)
      model = apply(model, step?.changes ?? [])
    }
  }
  laptop.online = true
  for (const store of open) store.wake()
  for (const store of open) await settled(store)
  expect(plain(await onServer(laptop))).toEqual(plain(model))
  const wanted = JSON.stringify(sorted(plain(model)))
  for (const store of open) await until(() => JSON.stringify(sorted(plain(store.read().rows))) === wanted)
  // Nothing else than the lost connection ever stopped it.
  expect(new Set(laptop.troubles.map(String))).toEqual(new Set(['NoAnswer: Failed to fetch']))
}, 30_000)
