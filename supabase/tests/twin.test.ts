import { add, BLANK, findArea, findMetric, firstStart, type Change, type Row, type Rows, type Table } from '@lifemaxxing/core'
import { after, makeWorld, startedWorld } from '@lifemaxxing/core/testing'
import { Refused, supabaseServer, type Server } from '@lifemaxxing/data'
import { makeTwin } from '@lifemaxxing/data/twin'
import { createClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { openDatabase, type TestDatabase } from './database.ts'
import { restOf } from './rest.ts'

// The twin stands in for the server in the browser tests. That is only worth something as long as it says no
// exactly when the real database says no. So here both get the same rows, with every column at its limits.

const LAPTOP = { timezone: 'UTC', color: 'phthalo', sound: true, less_motion: false } as const
const world = startedWorld()
const { userId } = world

const metric_id = findMetric(world.rows, 'water_ml')!.id
const area_id = findArea(world.rows, 'body')!.id
const others = [
  add(world, 'projects', { name: 'Another project' }),
  add(world, 'habits', { name: 'Another habit', metric_id, start_day: '2027-03-01' }),
  add(world, 'items', { title: 'Another task' }),
]
const [project_id, habit_id, item_id] = others.map((change) => (change as { row: Row }).row.id) as [string, string, string]
const start = [...firstStart(makeWorld(), LAPTOP), ...others]
const known = after(world, others)

const AT = '2027-03-10T08:00:00.000Z'
const DAY = '2027-03-10'

/** One good row for every table. */
const GOOD: { [T in Table]: Partial<Rows[T]> } = {
  // There can be only one, so the one that is there is changed instead.
  profiles: {},
  areas: { key: 'garden', name: 'Garden' },
  metrics: { key: 'push_ups', name: 'Push-ups' },
  metric_targets: { metric_id, from_day: DAY, value: 5 },
  logs: { metric_id, day: DAY, at: AT },
  projects: { name: 'A project' },
  habits: { name: 'A habit', metric_id, start_day: DAY },
  items: { title: 'A task' },
  item_days: { item_id, day: DAY },
  days: { day: DAY },
  cards: { key: 'garden' },
  notes: { title: 'A note', edited_at: AT },
  client_errors: { at: AT, message: 'Oops' },
  focus_presets: { work_min: 45, break_min: 15 },
  focus_sessions: { item_id, started_at: AT, ends_at: '2027-03-10T08:25:00.000Z' },
}

let db: TestDatabase
const serverOf = (options: { onlyTry: boolean }): Server =>
  supabaseServer(
    createClient('http://made-up.test', 'a-made-up-public-value', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: restOf(db, { sub: userId }, options) },
    }),
  )

beforeAll(async () => {
  db = await openDatabase()
  await db.admin('insert into auth.users (id, email) values ($1, $2)', [userId, 'owner@example.com'])
  await serverOf({ onlyTry: false }).save(start)
}, 30_000)

/** A twin that forgets every change at once. */
async function forgetfulTwin(): Promise<Server> {
  let text: string | null = null
  await makeTwin({ userId, keep: { getItem: () => text, setItem: (_, next) => void (text = next) } }).save(start)
  return makeTwin({ userId, keep: { getItem: () => text, setItem: () => undefined } })
}

const columnsOf = async (table: Table) =>
  (await db.admin(
    `select attname as name, format_type(atttypid, atttypmod) as type from pg_attribute
     where attrelid = $1::regclass and attnum > 0 and not attisdropped and attname <> 'updated_at'`,
    [`public.${table}`],
  )) as { name: string; type: string }[]

/** The words and numbers in the rules of a table: exactly around them the answer changes. */
async function limitsOf(table: Table) {
  const rules = await db.admin(
    `select pg_get_constraintdef(oid) as rule from pg_constraint where conrelid = $1::regclass and contype = 'c'`,
    [`public.${table}`],
  )
  const text = rules.map(({ rule }) => String(rule)).join('\n')
  const words = [...text.matchAll(/'([a-z_]+)'::text/g)].map(([, word]) => word!)
  const numbers = [...text.matchAll(/-?\d+/g)].map(([number]) => Number(number))
  return { words: [...new Set(words)], numbers: [...new Set([0, 1, ...numbers].flatMap((n) => [n - 1, n, n + 1]))] }
}

const IDS = [metric_id, area_id, project_id, habit_id, item_id, userId, '20000000-0000-4000-8000-000000000001']

/** Values worth trying for a column. The app is typed, so a text in the place of a number is not among them. */
function triesFor(type: string, { words, numbers }: { words: string[]; numbers: number[] }): unknown[] {
  if (type === 'uuid') return [...IDS, 'not an id', '', null]
  if (type === 'uuid[]') return [[], IDS.slice(0, 3), IDS.slice(0, 4), ['not an id'], null]
  if (type === 'smallint[]') return [[], [1], [7, 1], [0], [8], [1.5], null]
  if (type === 'boolean') return [true, false, null]
  if (type === 'jsonb') return [{}, { from: 1380 }, [], 'text', 5, true, null]
  if (type === 'date') return [DAY, '2028-02-29', '2027-02-29', '2027-13-01', 'soon', '', null]
  if (type === 'timestamp with time zone') return [AT, '2027-02-30T08:00:00.000Z', 'soon', '', null]
  if (type === 'text') {
    const lengths = numbers.filter((n) => n >= 0)
    return [...words, 'something else', ' ', '\0', 'a\nb', ...lengths.map((n) => '\u{1F600}'.repeat(n)), null]
  }
  return [...numbers, 0.5, 32_768, 1_000_000.5, null]
}

const verdict = async (saving: Promise<unknown>): Promise<string> => {
  try {
    await saving
    return 'yes'
  } catch (error) {
    return error instanceof Refused ? 'no' : `try again: ${String(error)}`
  }
}

test.each(Object.keys(BLANK) as Table[])('the twin and the database agree about every column of %s', async (table) => {
  const [server, twin] = [serverOf({ onlyTry: true }), await forgetfulTwin()]
  const good = add(known, table, GOOD[table] as Partial<Rows[Table]>) as Change & { op: 'add' }
  const [profile] = known.rows.profiles.values()
  const change = (name: string, value: unknown) =>
    (table === 'profiles'
      ? { op: 'set', table, id: profile!.id, before: {}, after: { [name]: value } }
      : { ...good, row: { ...good.row, [name]: value } }) as Change

  const limits = await limitsOf(table)
  const answers = new Set<string>()
  const different: string[] = []
  for (const { name, type } of await columnsOf(table)) {
    // The app never gives a row another id.
    if (table === 'profiles' && name === 'id') continue
    for (const value of triesFor(type, limits)) {
      const step = [change(name, value)]
      const [says, twinSays] = [await verdict(server.save(step)), await verdict(twin.save(step))]
      answers.add(says)
      if (says !== twinSays) different.push(`${name} = ${JSON.stringify(value)?.slice(0, 40)}: the database says ${says}, the twin ${twinSays}`)
    }
  }
  expect(different).toEqual([])
  expect([...answers].toSorted()).toEqual(['no', 'yes'])
})
