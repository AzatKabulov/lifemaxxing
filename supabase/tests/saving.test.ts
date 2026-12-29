import { addItem, changeItem, finishItem, firstStart, logMetric, type Change, type Item, type Log, type World } from '@lifemaxxxing/core'
import { after, makeWorld, startedWorld } from '@lifemaxxxing/core/testing'
import { NOT_THERE, Refused, supabaseServer, type Server } from '@lifemaxxxing/data'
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

/** The real answers, but changed a little on their way. */
const through = (change: (answer: Response) => Response | Promise<Response>) =>
  serverWith(async (input, init) => change(await restOf(db, owner)(input, init)))

describe('saving to Supabase', () => {
  test('gives back the rows exactly as the app made them, with the time of the server', async () => {
    const changes = gym()
    const [saved] = await server.save(changes)
    expect(saved).toEqual({ table: 'items', row: { ...itemOf(changes), updated_at: expect.stringMatching(/\+00:00$/) } })
    expect(await loaded(changes)).toEqual([saved!.row])
    const [log] = logMetric(world, { metric: 'water_ml', value: 250 }) as unknown as [{ row: Log }]
    const [again] = await server.save([log as unknown as Change])
    expect(again!.row).toEqual({ ...log.row, updated_at: expect.any(String) })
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
    const there = after(world, changes)
    const found = await server.save([...changes, ...finishItem(there, { id }), ...changeItem(there, { id, title: 'Swim' })])
    expect(found.findLast(({ table }) => table === 'items')?.row).toMatchObject({ id, status: 'done', title: 'Swim' })
    expect(await loaded(changes)).toMatchObject([{ status: 'done', title: 'Swim' }])
  })

  test('a step can have very many rows, also when it is sent twice', async () => {
    const changes = Array.from({ length: 250 }, (_, i) => addItem(world, { title: `Task ${i}` })).flat()
    await server.save(changes)
    const again = await server.save(changes)
    expect(new Set(again.map(({ row }) => row.id)).size).toBe(250)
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

/** A day that only one test uses. */
const BUSY = '2027-04-01'

/** The values of all logs of that day, the smallest first. */
async function valuesOf(from: Server): Promise<number[]> {
  const logs = (await from.load({})).flatMap(({ table, row }) => (table === 'logs' ? [row as Log] : []))
  return logs.flatMap(({ day, value }) => (day === BUSY ? [value] : [])).toSorted((a, b) => a - b)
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
    // Exactly from this moment on, so nothing is missed.
    expect(await server.load({ items: saved!.row.updated_at })).toContainEqual(saved)
  })

  test('fills in what an older database does not have yet', async () => {
    const [saved] = await server.save(gym())
    const older = through(async (answer) => {
      const rows = (await answer.json()) as Partial<Item>[]
      for (const row of rows) {
        delete row.note
        delete row.created_at
      }
      return Response.json(rows, { status: answer.status, headers: answer.headers })
    })
    const found = (await older.load({})).find(({ row }) => row.id === saved!.row.id)
    expect(found!.row).toEqual({ ...saved!.row, created_at: '' })
  })

  test('gets everything in pages, also many rows from the same moment, and with a server that gives fewer', async () => {
    const [metric] = await db.admin(`select id from public.metrics where key = 'water_ml'`)
    // All in one go, so all of them have the same `updated_at`.
    await db.admin(
      `insert into public.logs (user_id, metric_id, day, at, value, source)
       select $1, $2, $3, now(), n, 'tap' from generate_series(1, 2300) n`,
      [world.userId, metric!.id, BUSY],
    )
    await server.save(logMetric(world, { metric: 'water_ml', value: 5000, day: BUSY }))
    const wanted = [...Array.from({ length: 2300 }, (_, i) => i + 1), 5000]
    expect(await valuesOf(server)).toEqual(wanted)
    expect(await valuesOf(serverWith(restOf(db, owner, { mostRows: 700 })))).toEqual(wanted)
    const saysNoNumber = through(({ body, status }) => new Response(body, { status }))
    expect(await valuesOf(saysNoNumber)).toEqual(wanted)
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

  test('a number that is too big for its column is not', async () => {
    const [change] = gym()
    const wrong = { ...change, row: { ...itemOf([change!]), length_min: 40_000 } } as Change
    expect(await problemOf(server.save([wrong]))).toMatchObject({ name: 'Refused', code: '22003' })
  })

  test('a rule of the database that says no is not', async () => {
    const strict = always(400, '{"code":"P0001","message":"Not like this"}')
    expect(await problemOf(strict.save(gym()))).toMatchObject({ name: 'Refused', code: 'P0001' })
  })

  test('changing a row that is not there is not', async () => {
    const changes = gym()
    const problem = await problemOf(server.save(finishItem(after(world, changes), { id: itemOf(changes).id })))
    expect((problem as Refused).code).toBe(NOT_THERE)
  })

  test('a new row that was not taken and is not there either is not', async () => {
    expect(await problemOf(always(200, '[]').save(gym()))).toMatchObject({ name: 'Refused', code: NOT_THERE })
  })

  test.each([
    ['no connection', 'NoAnswer', serverWith(() => Promise.reject(new TypeError('Failed to fetch')))],
    ['a login that has to be renewed', 'NoAnswer', always(401, '{"code":"PGRST303","message":"JWT expired"}')],
    ['a request without a login', 'NoAnswer', always(401, '{"code":"42501","message":"permission denied for table items"}')],
    ['a server that was too slow', 'NoAnswer', always(408, '')],
    ['a server in trouble', 'NoAnswer', always(503, '{"code":"PGRST001","message":"Could not connect with the database"}')],
    ['too many requests', 'NoAnswer', always(429, 'slow down')],
    ['the page of a hotel wifi', 'NoAnswer', always(200, '<html>Please sign in</html>')],
    ['an answer without rows', 'NoAnswer', always(204, '')],
    ['an empty answer', 'NoAnswer', always(404, '')],
    ['a site that is newer than its database', 'Error', always(400, `{"code":"PGRST204","message":"Could not find the 'new' column"}`)],
    ['a table that is not there yet', 'Error', always(404, `{"code":"PGRST205","message":"Could not find the table"}`)],
  ])('%s is: %s', async (_, name, broken) => {
    // Only an error of its own kind is worth a note. The others are normal on the road.
    expect(await problemOf(broken.save(gym()))).toMatchObject({ name })
    expect(await problemOf(broken.load({}))).toMatchObject({ name })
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
    expect(await problem).toMatchObject({ name: 'NoAnswer' })
    expect(signals).toHaveLength(1)
    vi.useRealTimers()
  })
})
