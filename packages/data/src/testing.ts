import { addItem, apply, firstStart, NO_ROWS, TABLES, type Change, type Item, type Row, type Tables, type World } from '@lifemaxxxing/core'
import type { Server } from './server.ts'
import { openStore, type Store, type StoreOptions } from './store.ts'
import { makeTwin } from './twin.ts'

// Only for tests.

export { dice } from '@lifemaxxxing/core/testing'

const LAPTOP = { timezone: 'UTC', color: 'phthalo', sound: true, less_motion: false } as const

/** A `localStorage` of its own for each test. */
export function makeStorage(): Storage {
  const kept = new Map<string, string>()
  return {
    get length() {
      return kept.size
    },
    key: (index) => [...kept.keys()][index] ?? null,
    getItem: (name) => kept.get(name) ?? null,
    setItem: (name, text) => void kept.set(name, text),
    removeItem: (name) => void kept.delete(name),
    clear: () => kept.clear(),
  }
}

/** What a page does while it is being closed in Safari: it begins to write into its database, but that is never finished. */
export function whileClosing(act: () => void): void {
  const commit = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'commit')!
  Object.defineProperty(IDBTransaction.prototype, 'commit', {
    ...commit,
    value(this: IDBTransaction) {
      this.abort()
    },
  })
  try {
    act()
  } finally {
    Object.defineProperty(IDBTransaction.prototype, 'commit', commit)
  }
}

/** One browser with any number of tabs, its clock, its connection, and a server behind it. */
export interface Laptop {
  readonly userId: string
  readonly twin: Server
  /** Milliseconds, like `Date.now()`. */
  time: number
  online: boolean
  readonly storage: Storage
  /** What the stores said about failed tries. */
  readonly troubles: unknown[]
  open: (options?: Partial<StoreOptions>) => Store
  close: (store: Store) => void
  closeAll: () => void
}

export function makeLaptop(): Laptop {
  const tabs = new Set<Store>()
  const userId = crypto.randomUUID()
  const laptop: Laptop = {
    userId,
    twin: makeTwin({ userId, isOnline: () => laptop.online, now: () => new Date(laptop.time) }),
    time: Date.parse('2027-03-10T09:00:00Z'),
    online: true,
    storage: makeStorage(),
    troubles: [],
    open(options) {
      const store = openStore({
        userId,
        server: laptop.twin,
        timezone: () => 'UTC',
        now: () => new Date(laptop.time),
        begin: (world) => firstStart(world, LAPTOP),
        pause: () => 5,
        storage: laptop.storage,
        onTrouble: (error) => laptop.troubles.push(error),
        ...options,
      })
      tabs.add(store)
      return store
    },
    close(store) {
      store.close()
      tabs.delete(store)
    },
    closeAll() {
      for (const store of tabs) store.close()
      tabs.clear()
    },
  }
  return laptop
}

export const DAY = '2027-03-10'

export const moment = (ms = 20): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Waits until this is true, and says what is there instead when it never gets true.
 * It waits as long as something moves, because a busy laptop is slow. It gives up after 2 seconds without any change.
 */
export async function until(check: () => boolean, found: () => unknown = () => ''): Promise<void> {
  let there = ''
  let last = 0
  while (!check()) {
    const news = JSON.stringify(found())
    if (news !== there) last = performance.now() + 2000
    there = news
    if (performance.now() > last) throw new Error(`This never came true: ${String(check)}\n${there}`)
    await moment(1)
  }
}

export async function ready(store: Store): Promise<Store> {
  await until(() => store.read().rows !== null, store.read)
  return store
}

/** Everything is on the server. */
export async function settled(store: Store): Promise<Store> {
  await ready(store)
  await until(() => store.read().waiting === 0 && store.read().failed === 0, () => ({ ...store.read(), rows: '' }))
  return store
}

export const itemsOf = (rows: Tables | null): Item[] => [...(rows?.items.values() ?? [])].filter((item) => !item.deleted_at)
export const titles = (store: Store): string[] => itemsOf(store.read().rows).map(({ title }) => title)
export const find = (store: Store, title: string): Item => itemsOf(store.read().rows).find((item) => item.title === title)!
export const add =
  (title: string) =>
  (world: World): Change[] =>
    addItem(world, { title, day: DAY })

/** All rows of the server, as a new laptop would load them. */
export async function onServer(laptop: Laptop): Promise<Tables> {
  const wasOnline = laptop.online
  laptop.online = true
  const found = await laptop.twin.load({})
  laptop.online = wasOnline
  return apply(
    NO_ROWS,
    found.map(({ table, row }) => ({ op: 'add', table, row }) as Change),
  )
}

/** Rows as plain objects by their id, without the time of the server. */
export const plain = (rows: Tables | null): Record<string, Record<string, Row>> =>
  Object.fromEntries(
    TABLES.map((table) => [
      table,
      Object.fromEntries([...(rows?.[table].values() ?? [])].map((row): [string, Row] => [row.id, { ...row, updated_at: '' }])),
    ]),
  )
