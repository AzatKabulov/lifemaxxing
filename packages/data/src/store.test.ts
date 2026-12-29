import 'fake-indexeddb/auto'
import {
  addItem,
  changeItem,
  finishItem,
  firstStart,
  logMetric,
  NO_ROWS,
  noteError,
  type Change,
  type Item,
  type World,
} from '@lifemaxxxing/core'
import { openDB } from 'idb'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Step } from './disk.ts'
import { openPocket } from './pocket.ts'
import { NoAnswer, Refused, type Server } from './server.ts'
import { waitAfter, type Store, type StoreOptions } from './store.ts'
import { add, find, itemsOf, makeLaptop, moment, onServer, plain, ready, settled, titles, until, whileClosing, type Laptop } from './testing.ts'

const LAPTOP = { timezone: 'UTC', color: 'phthalo', sound: true, less_motion: false } as const

let laptop: Laptop
beforeEach(() => {
  laptop = makeLaptop()
})
afterEach(() => {
  laptop.closeAll()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const opened = (options?: Partial<StoreOptions>) => settled(laptop.open(options))
const tick = (store: Store, title: string) => store.act((world) => finishItem(world, { id: find(store, title).id }))
const serverTitles = async () => itemsOf(await onServer(laptop)).map(({ title }) => title)
const worldOf = (rows: World['rows']): World => ({
  rows,
  now: new Date(laptop.time),
  timezone: 'UTC',
  userId: laptop.userId,
  newId: () => crypto.randomUUID(),
})
const withSave = (save: Server['save']): Server => ({ load: laptop.twin.load, save })
const closeBefore = (store: Store, act: () => void) =>
  whileClosing(() => {
    act()
    laptop.close(store)
  })

describe('a visit', () => {
  test('the very first one waits for the server, and begins with the start values', async () => {
    laptop.online = false
    const store = laptop.open()
    await until(() => store.read().failed > 2)
    expect(store.read().rows).toBeNull()
    expect(store.act(add('Too early'))).toBeNull()
    laptop.online = true
    await settled(store)
    expect((await onServer(laptop)).profiles.size).toBe(1)
    expect(plain(store.read().rows)).toEqual(plain(await onServer(laptop)))
  })

  test('a click shows at once, and a moment later the server has it', async () => {
    const store = await opened()
    store.act(add('Gym'))
    expect(titles(store)).toEqual(['Gym'])
    expect(store.read().waiting).toBe(1)
    await settled(store)
    expect(await serverTitles()).toEqual(['Gym'])
  })

  test('without any change nothing happens', async () => {
    const store = await opened()
    const before = store.read()
    expect(store.act(() => [])).toBeNull()
    expect(store.read()).toBe(before)
  })

  test('the answer of the server changes nothing that can be seen', async () => {
    const store = await opened()
    store.act(add('Gym'))
    const { rows } = store.read()
    await settled(store)
    expect(store.read().rows).toBe(rows)
  })

  test('looking for news that are not there changes nothing but the time of the last look', async () => {
    const load = vi.fn<Server['load']>(laptop.twin.load)
    const store = await opened({ server: { ...laptop.twin, load } })
    store.act(add('Gym'))
    await settled(store)
    for (const calls of [2, 3]) {
      laptop.time += 30_000
      store.wake()
      await until(() => load.mock.calls.length === calls)
      await moment()
    }
    const before = store.read()
    const tell = vi.fn<() => void>()
    store.subscribe(tell)
    const put = vi.spyOn(IDBObjectStore.prototype, 'put')
    laptop.time += 30_000
    store.wake()
    await until(() => load.mock.calls.length === 4)
    await moment()
    expect(store.read()).toEqual({ ...before, loadedAt: laptop.time })
    expect(store.read().rows).toBe(before.rows)
    expect(tell).toHaveBeenCalledOnce()
    expect(put).not.toHaveBeenCalled()
  })

  test('the next one shows the copy at once, also without a connection', async () => {
    const before = await opened()
    before.act(add('Gym'))
    await settled(before)
    laptop.close(before)
    laptop.online = false
    const store = await ready(laptop.open())
    expect(titles(store)).toEqual(['Gym'])
    expect(store.read().waiting).toBe(0)
    await until(() => store.read().failed > 1)
    laptop.online = true
    store.wake()
    await until(() => store.read().failed === 0)
  })

  test('says how often the server could not be reached, and stops saying so', async () => {
    const store = await opened()
    laptop.online = false
    store.act(add('Gym'))
    await until(() => store.read().failed > 3)
    expect(store.read().waiting).toBe(1)
    expect(new Set(laptop.troubles.map(String))).toEqual(new Set(['NoAnswer: Failed to fetch']))
    laptop.online = true
    await settled(store)
    expect(await serverTitles()).toEqual(['Gym'])
  })

  test('what a new version of the site brings along is added at the next visit, but only once', async () => {
    laptop.close(await opened())
    const begin = vi.fn<(world: World) => Change[]>((world) => (world.rows.cards.size > 1 ? [] : firstStart({ ...world, rows: NO_ROWS }, LAPTOP)))
    const store = await opened({ begin })
    expect(begin).toHaveBeenCalledTimes(1)
    expect(store.undo()).toBeNull()
    expect((await onServer(laptop)).areas.size).toBe(8)
  })

  test('goes on when the start values have a mistake, and says so', async () => {
    const begin = vi.fn<() => Change[]>().mockImplementation(() => {
      throw new Error('A mistake in the start values')
    })
    laptop.close(await opened())
    const store = await ready(laptop.open({ begin }))
    store.act(add('Gym'))
    await settled(store)
    expect(await serverTitles()).toEqual(['Gym'])
    expect(laptop.troubles.map(String)).toEqual(['Error: A mistake in the start values'])
  })

  test('that ends while the page still opens does nothing any more', async () => {
    const close = vi.spyOn(IDBDatabase.prototype, 'close')
    const load = vi.fn<Server['load']>(laptop.twin.load)
    laptop.close(laptop.open({ server: { ...laptop.twin, load } }))
    await until(() => close.mock.calls.length > 0)
    await moment()
    expect(load).not.toHaveBeenCalled()
    expect(laptop.troubles).toEqual([])
  })

  test('that is over takes nothing and says nothing', async () => {
    const store = await opened()
    const tell = vi.fn<() => void>()
    store.subscribe(tell)
    store.act(add('Gym'))
    expect(tell).toHaveBeenCalledTimes(1)
    laptop.close(store)
    expect(store.act(add('Too late'))).toBeNull()
    await moment()
    expect(tell).toHaveBeenCalledTimes(1)
    expect(laptop.troubles).toEqual([])
    expect(titles(await opened())).toEqual(['Gym'])
  })
})

describe('without a connection', () => {
  test('nothing is lost, also not when the page is opened again', async () => {
    let store = await opened()
    laptop.online = false
    const wanted = Array.from({ length: 30 }, (_, i) => `Task ${i + 1}`)
    for (const title of wanted.slice(0, 20)) store.act(add(title))
    laptop.close(store)
    store = await ready(laptop.open())
    for (const title of wanted.slice(20)) store.act(add(title))
    tick(store, 'Task 3')
    tick(store, 'Task 25')
    expect(store.read().waiting).toBe(32)
    laptop.online = true
    store.wake()
    await settled(store)
    const items = itemsOf(await onServer(laptop))
    expect(items.map(({ title }) => title).toSorted()).toEqual(wanted.toSorted())
    expect(items.filter(({ status }) => status === 'done').map(({ title }) => title)).toEqual(['Task 3', 'Task 25'])
  })

  test('it tries again at once when it is woken up', async () => {
    const store = await opened({ pause: () => 60_000 })
    laptop.online = false
    store.act(add('Gym'))
    await until(() => store.read().failed === 1)
    laptop.online = true
    store.wake()
    await settled(store)
    expect(await serverTitles()).toEqual(['Gym'])
  })
})

describe('a page that is closed in the middle of something', () => {
  test('loses nothing: the next one goes on with every step, in their order', async () => {
    const store = await opened()
    closeBefore(store, () => {
      store.act(add('Gym'))
      tick(store, 'Gym')
    })
    const next = await settled(laptop.open())
    expect(find(next, 'Gym').status).toBe('done')
    expect(itemsOf(await onServer(laptop))).toMatchObject([{ title: 'Gym', status: 'done' }])
    expect(laptop.storage).toHaveLength(0)
  })

  test('also not without a connection, however often it happens', async () => {
    laptop.close(await opened())
    laptop.online = false
    for (const title of ['One', 'Two', 'Three']) {
      const store = await ready(laptop.open())
      closeBefore(store, () => store.act(add(title)))
    }
    const store = await ready(laptop.open())
    expect(titles(store)).toEqual(['One', 'Two', 'Three'])
    laptop.online = true
    store.wake()
    await settled(store)
    expect(await serverTitles()).toEqual(['One', 'Two', 'Three'])
  })

  test('leaves its last step to a tab that is still open', async () => {
    const [store, other] = [await opened(), await opened()]
    closeBefore(store, () => store.act(add('Gym')))
    expect(titles(other)).toEqual([])
    other.takeOver()
    await until(() => titles(other).includes('Gym'))
    await settled(other)
    expect(await serverTitles()).toEqual(['Gym'])
    expect(laptop.storage).toHaveLength(0)
  })

  test('and a step that was written down in time is not sent a second time, over something newer', async () => {
    const store = await opened()
    laptop.online = false
    const step = store.act(add('Gym'))!
    await until(() => laptop.storage.length === 0)
    // The page was closed before it heard that its step is safe.
    openPocket(laptop.userId, laptop.storage).put(step)
    laptop.close(store)
    const arrived: string[] = []
    const save: Server['save'] = async (changes) => {
      const found = await laptop.twin.save(changes)
      arrived.push(JSON.stringify(changes))
      return found
    }
    const next = await ready(laptop.open({ server: withSave(save) }))
    expect(titles(next)).toEqual(['Gym'])
    laptop.online = true
    next.wake()
    await settled(next)
    expect(arrived.filter((changes) => changes === JSON.stringify(step.changes))).toHaveLength(1)
    expect(laptop.storage).toHaveLength(0)
  })

  test('when the browser has no database, a step stays in the pocket until the server has it', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('Not allowed here', 'SecurityError')
    })
    const store = await opened()
    laptop.online = false
    store.act(add('Gym'))
    await moment()
    laptop.close(store)
    expect(laptop.storage).toHaveLength(1)
    laptop.online = true
    expect(titles(await opened())).toEqual(['Gym'])
    expect(await serverTitles()).toEqual(['Gym'])
    expect(laptop.storage).toHaveLength(0)
  })

  test('and of two such tabs only one sends it, so nothing newer is lost', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('Not allowed here', 'SecurityError')
    })
    const store = await opened()
    store.act(add('Gym'))
    await settled(store)
    laptop.online = false
    store.act((world) => changeItem(world, { id: find(store, 'Gym').id, title: 'Swim' }))
    // The second one is opened while the step still waits, so it goes on with it too.
    let [isOnline, tries] = [false, 0]
    const other = laptop.open({
      server: {
        load: laptop.twin.load,
        async save(changes) {
          tries += 1
          if (!isOnline) throw new NoAnswer('Failed to fetch')
          return laptop.twin.save(changes)
        },
      },
    })
    await until(() => tries > 0)
    laptop.online = true
    store.wake()
    await settled(store)
    store.act((world) => changeItem(world, { id: find(store, 'Swim').id, title: 'Run' }))
    await settled(store)
    expect(await serverTitles()).toEqual(['Run'])
    isOnline = true
    laptop.time += 60_000
    other.wake()
    await settled(other)
    expect(await serverTitles()).toEqual(['Run'])
    await until(() => titles(other).includes('Run'), () => titles(other))
    expect(laptop.storage).toHaveLength(0)
  })

  test('signing out empties the pocket too', async () => {
    const store = await opened()
    laptop.online = false
    store.act(add('Gym'))
    expect(laptop.storage).toHaveLength(1)
    await store.forget()
    expect(laptop.storage).toHaveLength(0)
  })
})

describe('sending', () => {
  test('many clicks lead to one try after the other, not to many at the same time', async () => {
    const save = vi.fn<Server['save']>(async () => {
      await moment(10)
      throw new NoAnswer('Failed to fetch')
    })
    laptop.close(await opened())
    const store = await ready(laptop.open({ server: withSave(save), pause: () => 60_000 }))
    for (let i = 0; i < 20; i++) store.act(add(`Task ${i}`))
    await until(() => store.read().failed === 1)
    await moment(30)
    expect(save).toHaveBeenCalledTimes(1)
  })

  test('the breaks start short again as soon as something arrived', async () => {
    let calls = 0
    const pause = vi.fn<(failed: number) => number>(() => 1)
    const store = await opened({
      pause,
      server: withSave((changes) => (calls++ % 2 === 0 ? Promise.reject(new NoAnswer('Failed to fetch')) : laptop.twin.save(changes))),
    })
    for (let i = 0; i < 5; i++) store.act(add(`Task ${i}`))
    await settled(store)
    expect(new Set(pause.mock.calls.map(([failed]) => failed))).toEqual(new Set([1]))
  })

  test('goes one step after the other, and nothing overtakes a step that failed', async () => {
    let broken = 0
    const sent: string[] = []
    const store = await opened({
      server: withSave(async (changes) => {
        const { title } = (changes[0] as unknown as { row: Item }).row
        if (title === 'Two' && broken++ < 3) throw new NoAnswer('Failed to fetch')
        await moment(2)
        sent.push(title)
        return laptop.twin.save(changes)
      }),
    })
    sent.length = 0
    for (const title of ['One', 'Two', 'Three']) store.act(add(title))
    await settled(store)
    expect(sent).toEqual(['One', 'Two', 'Three'])
  })

  test('an answer that got lost makes no doubles', async () => {
    let lost = 0
    const store = await opened({
      server: withSave(async (changes) => {
        const rows = await laptop.twin.save(changes)
        if (lost++ < 2) throw new NoAnswer('Failed to fetch')
        return rows
      }),
    })
    store.act((world) => logMetric(world, { metric: 'water_ml', value: 250 }))
    await settled(store)
    expect((await onServer(laptop)).logs.size).toBe(1)
    expect(plain(store.read().rows)).toEqual(plain(await onServer(laptop)))
  })

  test('a step that is refused is taken back and set aside, and the rest goes on', async () => {
    const onRefused = vi.fn<(step: Step, error: Refused) => void>()
    const store = await opened({ onRefused })
    store.act(add('Gym'))
    const wrong = store.act((world) => {
      const changes = [...finishItem(world, { id: find(store, 'Gym').id }), ...addItem(world, { title: 'Too long' })]
      ;(changes.at(-1) as unknown as { row: Item }).row.length_min = 5000
      return changes
    })
    expect(titles(store)).toEqual(['Gym', 'Too long'])
    store.act(add('Read'))
    await settled(store)
    expect(titles(store)).toEqual(['Gym', 'Read'])
    expect(onRefused).toHaveBeenCalledTimes(1)
    expect(onRefused).toHaveBeenCalledWith(wrong, expect.any(Refused))
    // The part of it that the server took before it said no is shown too: the screen says what the server has.
    await until(() => find(store, 'Gym').status === 'done')
    expect(plain(store.read().rows)).toEqual(plain(await onServer(laptop)))
    const db = await openDB(`lifemaxxxing-${laptop.userId}`)
    expect(await db.getAll('aside')).toMatchObject([{ step: wrong }])
    db.close()
  })

  test('works even when loading does not', async () => {
    laptop.close(await opened())
    const load = vi.fn<Server['load']>().mockRejectedValue(new Error('This table is broken'))
    const store = await ready(laptop.open({ server: { ...laptop.twin, load } }))
    store.act(add('Gym'))
    await until(() => store.read().waiting === 0)
    expect(await serverTitles()).toEqual(['Gym'])
  })

  test('what went wrong on the laptop is sent, but not kept', async () => {
    const store = await opened()
    store.quietly((world) => noteError(world, { message: 'Oops', stack: '', place: '/', version: '1' }))
    await settled(store)
    expect((await onServer(laptop)).client_errors.size).toBe(1)
    laptop.time += 30_000
    store.wake()
    await moment()
    expect(store.read().rows!.client_errors.size).toBe(0)
  })
})

describe('undo', () => {
  test('the words can say what came out of it', async () => {
    const store = await opened()
    store.act(add('Gym'), (before, after) => `From ${before.rows.items.size} to ${after.rows.items.size}`)
    expect(store.undo()).toBe('From 0 to 1')
  })

  test('takes back one step after the other, and says which one', async () => {
    const store = await opened()
    store.act(add('Gym'), 'Gym, today')
    store.act((world) => finishItem(world, { id: find(store, 'Gym').id }), 'Gym, done')
    expect(find(store, 'Gym').status).toBe('done')
    expect(store.undo()).toBe('Gym, done')
    expect(find(store, 'Gym').status).toBe('open')
    expect(store.undo()).toBe('Gym, today')
    expect(titles(store)).toEqual([])
    expect(store.undo()).toBeNull()
    await settled(store)
    expect(await serverTitles()).toEqual([])
  })

  test('can take back a step that is not the last one', async () => {
    const store = await opened()
    const gym = store.act(add('Gym'), 'Gym, today')!
    store.act(add('Read'), 'Read, today')
    expect(store.undo(gym)).toBe('Gym, today')
    expect(titles(store)).toEqual(['Read'])
    expect(store.undo(gym)).toBeNull()
    expect(store.undo()).toBe('Read, today')
  })

  test('goes back a hundred steps', async () => {
    const store = await opened()
    for (let i = 0; i < 101; i++) store.act(add(`Task ${i}`), `Task ${i}`)
    const undone = Array.from({ length: 101 }, () => store.undo())
    expect(undone.slice(-2)).toEqual(['Task 1', null])
    expect(titles(store)).toEqual(['Task 0'])
  })

  test('skips a step that has nothing left to take back', async () => {
    const store = await opened()
    store.act(add('Gym'), 'Gym, today')
    store.act((world) => changeItem(world, { id: find(store, 'Gym').id, title: 'Swim' }), 'Swim')
    const { id } = find(store, 'Swim')
    store.quietly((world) => changeItem(world, { id, title: 'Run' }))
    // The title was changed again since then, so taking back "Swim" would destroy something newer.
    expect(store.undo()).toBe('Gym, today')
  })
})

describe('two tabs', () => {
  test('show the same after a click in one of them', async () => {
    const [one, two] = [await opened(), await opened()]
    one.act(add('Gym'))
    await until(() => titles(two).join() === 'Gym')
    tick(two, 'Gym')
    await until(() => find(one, 'Gym').status === 'done')
    await settled(one)
    await settled(two)
    expect(plain(one.read().rows)).toEqual(plain(await onServer(laptop)))
  })

  test('draw only what is different when the other one changed something', async () => {
    const [one, two] = [await opened(), await opened()]
    one.act(add('Gym'))
    await until(() => titles(two).join() === 'Gym')
    await settled(one)
    await moment()
    const before = two.read().rows!
    const gym = find(two, 'Gym')
    one.act(add('Read'))
    await until(() => titles(two).join() === 'Gym,Read')
    expect(find(two, 'Gym')).toBe(gym)
    expect(two.read().rows!.areas).toBe(before.areas)
    expect(two.read().rows!.items).not.toBe(before.items)
  })

  test('both take back a step that is refused', async () => {
    const [one, two] = [await opened(), await opened()]
    laptop.online = false
    one.act((world) => {
      const changes = addItem(world, { title: 'Too long' })
      ;(changes[0] as unknown as { row: Item }).row.length_min = 5000
      return changes
    })
    await until(() => titles(two).join() === 'Too long')
    laptop.online = true
    one.wake()
    await until(() => titles(one).length === 0)
    await until(() => titles(two).length === 0)
    expect(two.read().rows!.areas.size).toBe(8)
  })

  test('a click is never gone for a moment while something comes from the other one', async () => {
    const [one, two] = [await opened(), await opened()]
    const mine: string[] = []
    let gone = 0
    two.subscribe(() => {
      const there = new Set(titles(two))
      if (mine.some((title) => !there.has(title))) gone += 1
    })
    for (let i = 0; i < 24; i++) {
      one.act(add(`One ${i}`))
      await moment(i % 8)
      mine.push(`Two ${i}`)
      two.act(add(`Two ${i}`))
    }
    await until(() => titles(two).length === 48)
    expect(gone).toBe(0)
  })

  test('one that slept and missed the news reads them when it is looked at', async () => {
    const [one, two] = [await opened(), await opened()]
    vi.spyOn(BroadcastChannel.prototype, 'postMessage').mockImplementation(() => undefined)
    laptop.online = false
    one.act(add('Gym'))
    await moment()
    expect(titles(two)).toEqual([])
    laptop.time += 30_000
    two.wake()
    await until(() => titles(two).join() === 'Gym')
  })

  test('never send at the same time', async () => {
    let now = 0
    let most = 0
    const server = withSave(async (changes) => {
      now += 1
      most = Math.max(most, now)
      await moment(1)
      const rows = await laptop.twin.save(changes)
      now -= 1
      return rows
    })
    const [one, two] = [await opened({ server }), await opened({ server })]
    for (let i = 0; i < 10; i++) {
      one.act(add(`One ${i}`))
      two.act(add(`Two ${i}`))
    }
    await until(() => titles(one).length === 20)
    await until(() => titles(two).length === 20)
    await settled(one)
    await settled(two)
    expect(most).toBe(1)
    expect(await serverTitles()).toHaveLength(20)
  })

  test('one goes on with what the other could not send any more', async () => {
    const stuck = withSave(() => Promise.reject(new NoAnswer('Failed to fetch')))
    const [one, two] = [await opened(), await opened()]
    laptop.close(one)
    const closing = await opened({ server: stuck, pause: () => 60_000 })
    closing.act(add('Gym'))
    await until(() => closing.read().failed === 1)
    // It waits a minute before the next try. The other tab doesn't.
    await until(() => titles(two).join() === 'Gym')
    await settled(two)
    await until(() => closing.read().waiting === 0)
    expect(await serverTitles()).toEqual(['Gym'])
  })

  test('that are opened together at the very first visit get everything once', async () => {
    const [one, two] = [laptop.open(), laptop.open()]
    await settled(one)
    await settled(two)
    expect(plain(one.read().rows)).toEqual(plain(await onServer(laptop)))
    expect(plain(two.read().rows)).toEqual(plain(await onServer(laptop)))
  })

  test('that are opened together on a new laptop load everything only once', async () => {
    await laptop.twin.save(firstStart(worldOf(NO_ROWS), LAPTOP))
    const load = vi.fn<Server['load']>(laptop.twin.load)
    const server = { ...laptop.twin, load }
    const [one, two] = [laptop.open({ server }), laptop.open({ server })]
    await settled(one)
    await settled(two)
    await until(() => load.mock.calls.length === 2)
    expect(load.mock.calls.map(([since]) => since.areas !== undefined)).toEqual([false, true])
  })

  test('many clicks in one are read by the other in a few goes', async () => {
    const [one, two] = [await opened(), await opened()]
    await moment()
    const read = vi.spyOn(IDBObjectStore.prototype, 'getAll')
    for (let i = 0; i < 30; i++) one.act(add(`Task ${i}`))
    await settled(one)
    await until(() => titles(two).length === 30 && two.read().waiting === 0)
    // Every click is written twice, when it is made and when it is saved. One reading asks two shelves.
    expect(read.mock.calls.length / 2).toBeLessThan(35)
  })

  test('a hidden one waits with reading until it is looked at', async () => {
    let hidden = true
    const load = vi.fn<Server['load']>(laptop.twin.load)
    const [one, two] = [await opened(), await opened({ isHidden: () => hidden, server: { ...laptop.twin, load } })]
    await until(() => load.mock.settledResults.length === 1)
    await moment()
    one.act(add('Gym'))
    await settled(one)
    await moment()
    expect(titles(two)).toEqual([])
    hidden = false
    two.wake()
    await until(() => titles(two).join() === 'Gym')
  })
})

describe('another laptop', () => {
  test('the page knows when it has heard from the server, and has its news by then', async () => {
    const first = await settled(laptop.open())
    first.act(add('Gym'))
    await settled(first)
    laptop.closeAll()
    const { id } = find(first, 'Gym')
    await laptop.twin.save([{ op: 'set', table: 'items', id, before: {}, after: { title: 'Swim' } }])

    laptop.online = false
    const store = await ready(laptop.open())
    await until(() => store.read().failed > 0)
    expect(titles(store)).toEqual(['Gym'])
    expect(store.read().loadedAt).toBeNull()

    const seen: (string[] | null)[] = []
    store.subscribe(() => store.read().loadedAt !== null && seen.push(titles(store)))
    laptop.online = true
    await until(() => store.read().loadedAt !== null, store.read)
    expect(store.read().loadedAt).toBe(laptop.time)
    expect(seen[0]).toEqual(['Swim'])

    laptop.time += 60_000
    store.wake()
    await until(() => store.read().loadedAt === laptop.time, store.read)
  })

  test('its changes come when the owner is back after a while', async () => {
    const store = await opened()
    store.act(add('Gym'))
    await settled(store)
    const gym = find(store, 'Gym')
    laptop.time += 10_000
    await laptop.twin.save([{ op: 'set', table: 'items', id: gym.id, before: {}, after: { title: 'Swim' } }])
    store.wake()
    await moment()
    expect(titles(store)).toEqual(['Gym'])
    laptop.time += 30_000
    store.wake()
    await until(() => titles(store).join() === 'Swim')
  })

  test('both can change different fields of the same row', async () => {
    const store = await opened()
    store.act(add('Gym'))
    await settled(store)
    const { id } = find(store, 'Gym')
    laptop.online = false
    tick(store, 'Gym')
    laptop.online = true
    await laptop.twin.save([{ op: 'set', table: 'items', id, before: {}, after: { title: 'Swim' } }])
    store.wake()
    await settled(store)
    expect(find(store, 'Swim')).toMatchObject({ status: 'done' })
    expect(itemsOf(await onServer(laptop))).toMatchObject([{ title: 'Swim', status: 'done' }])
  })

  test('only rows that changed are loaded again', async () => {
    // In any order, because a server may give them as it likes.
    const load = vi.fn<Server['load']>(async (since) => (await laptop.twin.load(since)).toReversed())
    const server = { ...laptop.twin, load }
    const store = await opened({ server })
    store.act(add('Early'))
    await settled(store)
    laptop.time += 3_600_000
    store.act(add('Gym'))
    await settled(store)
    laptop.time += 30_000
    store.wake()
    await until(() => load.mock.calls.length === 2)
    expect(load.mock.calls[0]).toEqual([{}])
    // One minute before the newest one that was loaded, because two changes can cross on their way.
    expect(load.mock.calls[1]![0].items).toBeUndefined()
    expect(load.mock.calls[1]![0].areas).toBeUndefined()
    laptop.time += 30_000
    store.wake()
    await until(() => load.mock.calls.length === 3)
    expect(load.mock.calls[2]![0].items).toBe('2027-03-10T09:59:00.000Z')
    expect(load.mock.calls[2]![0].areas).toBe('2027-03-10T08:59:00.000Z')
    // At the next visit too.
    laptop.close(store)
    laptop.open({ server })
    await until(() => load.mock.calls.length === 4)
    expect(load.mock.calls[3]).toEqual(load.mock.calls[2])
  })
})

/** What a new visit without a connection shows. */
async function afterReload(): Promise<Store> {
  laptop.closeAll()
  laptop.online = false
  const store = laptop.open()
  await until(() => store.read().rows !== null || store.read().failed > 1)
  return store
}

describe('the copy never has only a part of the rows', () => {
  test('also when the owner looks at the page before it is open', async () => {
    laptop.close(await opened())
    await laptop.twin.save(firstStart(worldOf(NO_ROWS), LAPTOP))
    const store = laptop.open()
    store.wake()
    await settled(store)
    store.act(add('Gym'))
    await settled(store)
    laptop.time += 30_000
    store.wake()
    await moment()
    const again = await afterReload()
    expect(plain(again.read().rows)).toEqual(plain(await onServer(laptop)))
  })

  test('also when something was sent before everything was loaded', async () => {
    // A closed page has left a step, and there is no copy: it is a new version of the site that loads it again.
    openPocket(laptop.userId, laptop.storage).put({ id: crypto.randomUUID(), changes: add('Gym')(worldOf(NO_ROWS)) })
    const store = await opened()
    expect(titles(store)).toEqual(['Gym'])
    laptop.close(store)
    laptop.online = false
    expect(titles(await ready(laptop.open()))).toEqual(['Gym'])
  })

  test('also when another tab signed out in the meantime', async () => {
    const [one, two] = [await opened(), await opened()]
    one.act(add('Gym'))
    await settled(one)
    await one.forget()
    laptop.time += 3_600_000
    two.wake()
    await moment()
    laptop.time += 3_600_000
    await laptop.twin.save([{ op: 'set', table: 'items', id: find(two, 'Gym').id, before: {}, after: { title: 'Swim' } }])
    two.wake()
    await until(() => titles(two).join() === 'Swim')
    await moment()
    const again = await afterReload()
    expect(again.read().rows).toBeNull()
  })
})

describe('when the copy in the browser is broken', () => {
  test('a browser that never opens it is given up after a while', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.spyOn(indexedDB, 'open').mockImplementation(() => new IDBOpenDBRequest())
    const store = laptop.open()
    await vi.advanceTimersByTimeAsync(9900)
    expect(store.read().rows).toBeNull()
    await vi.advanceTimersByTimeAsync(200)
    vi.useRealTimers()
    await settled(store)
    expect(store.read().kept).toBe(false)
    expect(laptop.troubles.map(String)).toEqual(["Error: The browser's database never opened"])
  })

  test('everything works without it, as long as the page is open', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('Not allowed here', 'SecurityError')
    })
    const store = await opened()
    store.act(add('Gym'))
    await settled(store)
    expect(await serverTitles()).toEqual(['Gym'])
    expect(store.read().kept).toBe(false)
    expect(laptop.troubles.map(String)).toEqual(['SecurityError: Not allowed here'])
  })

  test('nothing is lost when it is suddenly full', async () => {
    const store = await opened()
    store.act(add('Early'))
    await settled(store)
    laptop.time += 3_600_000
    store.act(add('Late'))
    store.wake()
    await settled(store)
    await moment()
    expect(store.read().kept).toBe(true)
    laptop.online = false
    store.act(add('One'))
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(() => {
      throw new DOMException('The disk is full', 'QuotaExceededError')
    })
    store.act(add('Two'))
    store.act(add('Three'))
    await until(() => !store.read().kept)
    // It says why, but not for every step after that.
    expect(laptop.troubles.map(String).filter((text) => text.startsWith('Quota'))).toEqual(['QuotaExceededError: The disk is full'])
    laptop.online = true
    laptop.time += 30_000
    store.wake()
    await settled(store)
    await moment()
    expect(titles(store)).toEqual(['Early', 'Late', 'One', 'Two', 'Three'])
    expect((await serverTitles()).toSorted()).toEqual(['Early', 'Late', 'One', 'Three', 'Two'])
    // The first step was on the disk already. If it stayed there, the next visit would send it again, over newer changes.
    vi.restoreAllMocks()
    laptop.closeAll()
    laptop.online = false
    expect((await ready(laptop.open())).read().waiting).toBe(0)
  })
})

test('signing out leaves nothing on the laptop', async () => {
  const store = await opened()
  store.act(add('Gym'))
  await settled(store)
  await store.forget()
  laptop.close(store)
  laptop.online = false
  const next = laptop.open()
  await until(() => next.read().failed > 1)
  expect(next.read().rows).toBeNull()
})

test('signing out also empties a copy that was too full', async () => {
  const store = await opened()
  store.act(add('Gym'))
  await settled(store)
  vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(() => {
    throw new DOMException('The disk is full', 'QuotaExceededError')
  })
  store.act(add('Read'))
  await until(() => !store.read().kept)
  await store.forget()
  const db = await openDB(`lifemaxxxing-${laptop.userId}`)
  expect(await db.getAll('rows')).toEqual([])
  db.close()
})

test('the breaks between two tries get longer, up to half a minute', () => {
  expect([1, 2, 3, 4, 5, 6, 7, 60].map(waitAfter)).toEqual([1000, 2000, 4000, 8000, 16_000, 30_000, 30_000, 30_000])
})
