import { changeProfile, profileOf, type Profile } from '@lifemaxxxing/core'
import { Refused, type Store } from '@lifemaxxxing/data'
import { makeLaptop, onServer, ready, settled, type Laptop } from '@lifemaxxxing/data/testing'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

let laptop: Laptop
let kept: Map<string, string>
beforeEach(() => {
  laptop = makeLaptop()
  kept = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, value: string) => void kept.set(name, value),
    removeItem: (name: string) => void kept.delete(name),
  })
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener: () => {} }) })
  vi.stubGlobal('document', { documentElement: { dataset: {} } })
})
afterEach(() => {
  laptop.closeAll()
  vi.unstubAllGlobals()
})

/** A planner that is still waiting for its rows. */
const waiting = { read: () => ({ rows: null, waiting: 0 }), subscribe: () => () => {}, close: () => {} } as unknown as Store

/** Opens the page, in a tab of its own that knows nothing but what this browser remembers. */
async function visit(early?: Store, server = laptop.twin) {
  vi.resetModules()
  const page = await import('../look/look.ts')
  const { lookKeeper } = await import('./look.ts')
  const keeper = lookKeeper(laptop.userId)
  const store = early ?? laptop.open({ server, begin: (world) => keeper.begin(world) })
  const stop = keeper.tieTo(store)
  const leave = () => {
    stop()
    laptop.close(store)
  }
  return { ...page, keeper, store, leave }
}
const saved = async () => profileOf(await onServer(laptop)) as Profile

/** This person was here before, on any laptop. */
async function wasHere(fields: Partial<Profile> = {}) {
  const store = await settled(laptop.open())
  store.quietly((world) => changeProfile(world, fields))
  await settled(store)
  laptop.close(store)
}

test('what is picked before the rows are there is not lost when the page is reloaded', async () => {
  await wasHere()
  const early = await visit(waiting)
  early.setLook({ lessMotion: true })
  early.setLook({ color: 'midnight' })
  early.leave()

  const { store, getLook } = await visit()
  await settled(store)
  expect(getLook()).toMatchObject({ lessMotion: true, color: 'midnight', sound: true })
  expect(await saved()).toMatchObject({ less_motion: true, color: 'midnight', sound: true })
})

test('only what was picked is newer than the server', async () => {
  await wasHere({ color: 'violet', sound: false })
  const early = await visit(waiting)
  early.setLook({ lessMotion: true })
  early.leave()

  const { store, getLook } = await visit()
  await settled(store)
  expect(getLook()).toEqual({ lessMotion: true, color: 'violet', sound: false })
})

test('as soon as the server has it, a newer choice from another laptop counts', async () => {
  await wasHere()
  for (const isEarly of [true, false]) {
    const here = await visit()
    if (!isEarly) await ready(here.store)
    here.setLook({ color: 'midnight' })
    await settled(here.store)
    here.leave()
    await wasHere({ color: 'violet' })

    const again = await visit()
    await settled(again.store)
    expect(again.getLook().color).toBe('violet')
    again.leave()
  }
})

test('another tab that has everything saved does not forget it', async () => {
  await wasHere()
  const other = await visit()
  await settled(other.store)
  const early = await visit(waiting)
  early.setLook({ lessMotion: true })
  other.setLook({ sound: false })
  await settled(other.store)
  early.leave()

  const { store, getLook } = await visit()
  await settled(store)
  expect(getLook()).toMatchObject({ lessMotion: true, sound: false })
})

test('what the server refuses is not tried again on every visit', async () => {
  await wasHere()
  const refusing = { ...laptop.twin, save: () => Promise.reject(new Refused('23514', 'No')) }
  const here = await visit(undefined, refusing)
  await ready(here.store)
  here.setLook({ color: 'midnight' })
  await settled(here.store)
  expect(here.getLook().color).toBe('phthalo')
  here.leave()
  expect([...kept.keys()]).toEqual(['look'])
})

test('what never reached the server wins once, like everything that waits, and then newer choices count', async () => {
  await wasHere()
  const here = await visit()
  await settled(here.store)
  laptop.online = false
  here.setLook({ color: 'midnight' })
  here.leave()
  laptop.online = true
  for (const color of ['midnight', 'violet']) {
    await wasHere({ color: 'violet' })
    const again = await visit()
    await settled(again.store)
    expect(again.getLook().color).toBe(color)
    again.leave()
  }
})

test('it belongs to one person, and signing out forgets it', async () => {
  const early = await visit(waiting)
  early.setLook({ color: 'midnight' })
  expect([...kept.keys()]).toEqual(['look', `look-${laptop.userId}`])
  early.keeper.forget()
  expect([...kept.keys()]).toEqual(['look'])
})
