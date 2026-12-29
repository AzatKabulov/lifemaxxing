import { BLANK, type Table } from '@lifemaxxxing/core'
import { beforeAll, expect, test } from 'vitest'
import { openDatabase, type TestDatabase } from './database.ts'

// Rows are used the way the database gives them, without a translation in between.
// So what `core` says about them has to be exactly what the migrations say.

interface Column {
  name: string
  type: string
  start: string | null
  may_be_empty: boolean
}

const TYPES: Record<string, string> = {
  uuid: 'string',
  text: 'string',
  date: 'string',
  'timestamp with time zone': 'string',
  smallint: 'number',
  numeric: 'number',
  'double precision': 'number',
  boolean: 'boolean',
  jsonb: 'object',
  ARRAY: 'object',
}

/** Every row gets its own one of these. */
const MADE_FOR_EACH_ROW = /^(gen_random_uuid|now|auth\.uid)\(\)$/

let db: TestDatabase
beforeAll(async () => {
  db = await openDatabase()
}, 30_000)

const columnsOf = async (table: string) =>
  (await db.admin(
    `select column_name as name, data_type as type, column_default as start, is_nullable = 'YES' as may_be_empty
     from information_schema.columns where table_schema = 'public' and table_name = $1`,
    [table],
  )) as unknown as Column[]

test('core knows exactly the tables of the database', async () => {
  const tables = await db.admin(`select tablename from pg_tables where schemaname = 'public' order by tablename`)
  expect(Object.keys(BLANK).toSorted()).toEqual(tables.map(({ tablename }) => tablename))
})

test.each(Object.keys(BLANK) as Table[])('a blank row of %s is what the database would make', async (table) => {
  const blank = BLANK[table] as unknown as Record<string, unknown>
  const columns = await columnsOf(table)
  expect(Object.keys(blank).toSorted()).toEqual(columns.map(({ name }) => name).toSorted())

  const wanted: Record<string, unknown> = {}
  const found: Record<string, unknown> = {}
  for (const { name, type, start, may_be_empty } of columns) {
    found[name] = blank[name]
    if (start && !MADE_FOR_EACH_ROW.test(start)) {
      wanted[name] = (await db.admin(`select ${start} as value`))[0]?.value
    } else if (may_be_empty) {
      wanted[name] = null
    } else {
      // It has to be given. Core has something of the right kind there, never null.
      wanted[name] = TYPES[type]
      found[name] = typeof blank[name]
    }
  }
  expect(found).toEqual(wanted)
})
