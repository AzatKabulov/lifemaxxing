import { beforeAll, describe, expect, test } from 'vitest'
import { openDatabase, type Row, type TestDatabase } from './database.ts'

const owner = { sub: '00000000-0000-4000-8000-000000000001' }
const stranger = { sub: '00000000-0000-4000-8000-000000000002' }

const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const METRIC = id(1)
const ITEM = id(2)

/** One made-up row for every table, in an order in which they can be added. */
const ROWS: Record<string, Row> = {
  profiles: { id: id(10), timezone: 'UTC' },
  areas: { id: id(11), key: 'body', name: 'Body', icon: 'body' },
  metrics: { id: METRIC, key: 'water_ml', name: 'Water', unit: 'ml', adds: 'sum' },
  metric_targets: { id: id(12), metric_id: METRIC, from_day: '2027-03-01', value: 1500 },
  logs: { id: id(13), metric_id: METRIC, day: '2027-03-10', at: '2027-03-10T08:00:00Z', value: 250, source: 'tap' },
  projects: { id: id(14), name: 'A project' },
  habits: { id: id(15), name: 'A habit', metric_id: METRIC, kind: 'build', start_day: '2027-03-01' },
  items: { id: ITEM, title: 'A task' },
  item_days: { id: id(16), item_id: ITEM, day: '2027-03-10' },
  days: { id: id(17), day: '2027-03-10' },
  cards: { id: id(18), key: 'food' },
  notes: { id: id(20), title: 'A note', body: { type: 'doc' }, plain: 'Some words' },
  client_errors: { id: id(19), message: 'Something went wrong' },
  focus_presets: { id: id(20), work_min: 25, break_min: 5 },
  focus_sessions: { id: id(21), item_id: ITEM, started_at: '2027-03-10T08:00:00Z', ends_at: '2027-03-10T08:25:00Z' },
}

let db: TestDatabase

const add = (who: typeof owner, table: string, row: Row) => {
  const keys = Object.keys(row)
  return db.as(
    who,
    `insert into public.${table} (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning *`,
    Object.values(row),
  )
}

beforeAll(async () => {
  db = await openDatabase()
  // The stranger's account can only be made here by hand: the database refuses a second one.
  await db.admin('alter table auth.users disable trigger user')
  await db.admin('insert into auth.users (id, email) values ($1, $2), ($3, $4)', [
    owner.sub,
    'owner@example.com',
    stranger.sub,
    'stranger@example.com',
  ])
  await db.admin('alter table auth.users enable trigger user')
  for (const [table, row] of Object.entries(ROWS)) await add(owner, table, row)
}, 30_000)

test('every table in the database is covered here', async () => {
  const tables = await db.admin(`select tablename from pg_tables where schemaname = 'public' order by tablename`)
  expect(tables.map((t) => t.tablename)).toEqual(Object.keys(ROWS).toSorted())
})

test('row level security is on for every table', async () => {
  const open = await db.admin(
    `select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`,
  )
  expect(open).toEqual([])
})

describe.each(Object.keys(ROWS))('%s', (table) => {
  const row = ROWS[table]!

  test('the owner reads and changes their own row', async () => {
    expect(await db.as(owner, `select user_id from public.${table}`)).toEqual([{ user_id: owner.sub }])
    const changed = await db.as(owner, `update public.${table} set created_at = created_at where id = $1 returning id`, [
      row.id,
    ])
    expect(changed).toEqual([{ id: row.id }])
  })

  test('a stranger sees nothing and changes nothing', async () => {
    expect(await db.as(stranger, `select * from public.${table}`)).toEqual([])
    const changed = await db.as(stranger, `update public.${table} set created_at = now() where id = $1 returning id`, [
      row.id,
    ])
    expect(changed).toEqual([])
  })

  test('a stranger cannot add a row in the name of the owner', async () => {
    await expect(
      add(stranger, table, { ...row, id: '20000000-0000-4000-8000-000000000000', user_id: owner.sub }),
    ).rejects.toThrow(/row-level security/)
  })

  test('the owner cannot give a row away', async () => {
    await expect(
      db.as(owner, `update public.${table} set user_id = $1 where id = $2`, [stranger.sub, row.id]),
    ).rejects.toThrow(/row-level security/)
  })

  test('logged out, nothing works', async () => {
    await expect(db.as('logged out', `select * from public.${table}`)).rejects.toThrow(/permission denied/)
    await expect(db.as('logged out', `insert into public.${table} default values`)).rejects.toThrow(/permission denied/)
    await expect(db.as('logged out', `update public.${table} set created_at = now()`)).rejects.toThrow(
      /permission denied/,
    )
  })

  test('nobody can delete a row or empty the table', async () => {
    await expect(db.as(owner, `delete from public.${table}`)).rejects.toThrow(/permission denied/)
    await expect(db.as(owner, `truncate public.${table} cascade`)).rejects.toThrow(/permission denied/)
  })

  test('the time of the last change comes from the server', async () => {
    const [changed] = await db.as(
      owner,
      `update public.${table} set updated_at = '2001-01-01' where id = $1 returning updated_at > now() - interval '1 minute' as fresh`,
      [row.id],
    )
    expect(changed).toEqual({ fresh: true })
  })
})
