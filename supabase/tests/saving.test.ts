import { addItem, changeItem, finishItem, firstStart, logMetric, type Change, type Item, type Log, type World } from '@lifemaxxing/core'
import { after, makeWorld, startedWorld } from '@lifemaxxing/core/testing'
import { NOT_THERE, Refused, supabaseServer, type Server } from '@lifemaxxing/data'
import { createClient } from '@supabase/supabase-js'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import { openDatabase, type Someone, type TestDatabase } from './database.ts'
import { restOf } from './rest.ts'

const LAPTOP = { timezone: 'UTC', color: 'phthalo', sound: true, less_motion: false } as const

const serverWith = (fetch: typeof globalThis.fetch): Server =>
  supabaseServer(
    createClient('http://made-up.test', 'a-made-up-public-value', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch },
    }),
  )

const world: World = { ...startedWorld(), newId: () => crypto.randomUUID() }
const owner: Someone = { sub: world.userId }

let db: TestDatabase
let server: Server

// All tests share one database, and each one looks only at its own rows.
beforeAll(async () => {
  db = await openDatabase()
  await db.admin('insert into auth.users (id, email) values ($1, $2)', [world.userId, 'owner@example.com'])
  server = serverWith(restOf(db, owner))
  await server.save(firstStart(makeWorld(), LAPTOP))
}, 30_000)

const gym = () => addItem(world, { title: 'Gym', day: '2027-03-10', start_min: 18 * 60, length_min: 60 })
const itemOf = (changes: Change[]) => (changes[0] as unknown as { row: Item }).row

/** The item of these changes, as a new device would get it. */
const loaded = async (changes: Change[]) =>
  (await server.load({})).flatMap(({ table, row }) => (table === 'items' && row.id === itemOf(changes).id ? [row] : []))

const problemOf = (saving: Promise<unknown>) =>
  saving.then(
    () => null,
    (error: unknown) => error as Error,
  )

/** A server that always gives this answer. */
const always = (status: number, body: string) => serverWith(async () => new Response(body, { status }))

describe('saving to Supabase', () => {
  test('gives back the rows exactly as the app made them, with the time of the server', async () => {
    const changes = gym()
    const [saved] = await server.save(changes)
    expect(saved).toEqual({ table: 'items', row: { ...itemOf(changes), updated_at: expect.stringMatching(/\+00:00$/) } })
    expect(await loaded(changes)).toEqual([saved!.row])
  })

  test('sending a step twice does no harm, and the answer is what is there now', async () => {
    const changes = gym()
    const { id } = itemOf(changes)
    await server.save(changes)
    await server.save(changeItem(after(world, changes), { id, title: 'Swim' }))
    const [again] = await server.save(changes)
    expect(again!.row).toMatchObject({ id, title: 'Swim', start_min: 18 * 60 })
    expect(await loaded(changes)).toHaveLength(1)
  })

  test('only the fields that changed are sent, so two devices can change different ones', async () => {
    const changes = gym()
    const { id } = itemOf(changes)
    await server.save(changes)
    const before = after(world, changes)
    await server.save(changeItem(before, { id, title: 'Swim' }))
    await server.save(finishItem(before, { id }))
    expect(await loaded(changes)).toMatchObject([{ title: 'Swim', status: 'done', length_min: 60 }])
  })

  test('a step can add a row and change it at once', async () => {
    const changes = gym()
    const { id } = itemOf(changes)
    const found = await server.save([...changes, ...finishItem(after(world, changes), { id })])
    expect(found.findLast(({ table }) => table === 'items')?.row).toMatchObject({ id, status: 'done' })
    expect(await loaded(changes)).toMatchObject([{ status: 'done' }])
  })

  test('nobody else can read or change it', async () => {
    const changes = gym()
    await server.save(changes)
    const stranger = serverWith(restOf(db, { sub: '00000000-0000-4000-8000-000000000002' }))
    expect(await stranger.load({})).toEqual([])
    expect(await problemOf(stranger.save(changes))).toBeInstanceOf(Refused)
    expect(await problemOf(stranger.save(finishItem(after(world, changes), { id: itemOf(changes).id })))).toBeInstanceOf(Refused)
    expect(await loaded(changes)).toMatchObject([{ status: 'open' }])
  })
})

/** The values of all logs, the smallest first. */
async function valuesOf(from: Server): Promise<number[]> {
  const found = await from.load({})
  return found.flatMap(({ table, row }) => (table === 'logs' ? [(row as Log).value] : [])).toSorted((a, b) => a - b)
}

describe('loading from Supabase', () => {
  test('brings only what changed since then', async () => {
    await server.save(gym())
    const [now] = await db.admin(`select clock_timestamp() as now`)
    const since = (now!.now as Date).toISOString()
    await new Promise((resolve) => setTimeout(resolve, 5))
    const [saved] = await server.save(gym())
    const found = await server.load({ items: since, metrics: since })
    expect(found.filter(({ table }) => table === 'items')).toEqual([saved])
    expect(found.some(({ table }) => table === 'metrics')).toBe(false)
    expect(found.some(({ table }) => table === 'areas')).toBe(true)
  })

  test('gets everything in pages, also many rows from the same moment, and with a server that gives fewer', async () => {
    const [metric] = await db.admin(`select id from public.metrics where key = 'water_ml'`)
    // All in one go, so all of them have the same `updated_at`.
    await db.admin(
      `insert into public.logs (user_id, metric_id, day, at, value, source)
       select $1, $2, '2027-03-10', now(), n, 'tap' from generate_series(1, 2300) n`,
      [world.userId, metric!.id],
    )
    await server.save(logMetric(world, { metric: 'water_ml', value: 5000 }))
    const wanted = [...Array.from({ length: 2300 }, (_, i) => i + 1), 5000]
    expect(await valuesOf(server)).toEqual(wanted)
    expect(await valuesOf(serverWith(restOf(db, owner, { mostRows: 700 })))).toEqual(wanted)
  })

  test('leaves out what went wrong on the laptop, because the app only writes that', async () => {
    await db.admin(`insert into public.client_errors (user_id, message) values ($1, 'Oops')`, [world.userId])
    expect((await server.load({})).some(({ table }) => table === 'client_errors')).toBe(false)
  })
})

describe('what is worth another try, and what is not', () => {
  test('a value that the database refuses is not', async () => {
    const [change] = gym()
    const wrong = { ...change, row: { ...itemOf([change!]), title: '' } } as Change
    const problem = await problemOf(server.save([wrong]))
    expect(problem).toBeInstanceOf(Refused)
    expect((problem as Refused).code).toBe('23514')
  })

  test('changing a row that is not there is not', async () => {
    const changes = gym()
    const problem = await problemOf(server.save(finishItem(after(world, changes), { id: itemOf(changes).id })))
    expect((problem as Refused).code).toBe(NOT_THERE)
  })

  test.each([
    ['no connection', serverWith(() => Promise.reject(new TypeError('Failed to fetch')))],
    ['a login that has to be renewed', always(401, '{"code":"PGRST303","message":"JWT expired"}')],
    ['a request without a login', always(401, '{"code":"42501","message":"permission denied for table items"}')],
    ['a server in trouble', always(503, '{"code":"PGRST001","message":"Could not connect with the database"}')],
    ['too many requests', always(429, 'slow down')],
    ['a site that is newer than its database', always(400, `{"code":"PGRST204","message":"Could not find the 'new' column"}`)],
    ['the page of a hotel wifi', always(200, '<html>Please sign in</html>')],
    ['an empty answer', always(404, '')],
    ['an answer without rows', always(204, '')],
  ])('%s is', async (_, broken) => {
    const saving = await problemOf(broken.save(gym()))
    expect(saving).toBeInstanceOf(Error)
    expect(saving).not.toBeInstanceOf(Refused)
    const loading = await problemOf(broken.load({}))
    expect(loading).toBeInstanceOf(Error)
    expect(loading).not.toBeInstanceOf(Refused)
  })

  test('an answer that stops halfway is given up after a while', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const signals: AbortSignal[] = []
    const stuck = serverWith((_, init) => {
      signals.push(init!.signal!)
      const { signal } = init!
      const body = new ReadableStream({ start: (stream) => signal!.addEventListener('abort', () => stream.error(signal!.reason)) })
      return Promise.resolve(new Response(body, { status: 200 }))
    })
    const problem = problemOf(stuck.save(gym()))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await problem).toBeInstanceOf(Error)
    expect(signals).toHaveLength(1)
    vi.useRealTimers()
  })
})
