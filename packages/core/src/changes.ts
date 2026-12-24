import { BLANK, TABLES, type Row, type Rows, type Table } from './rows.ts'

type ChangeOf<T extends Table> =
  | { readonly op: 'add'; readonly table: T; readonly row: Rows[T] }
  | {
      readonly op: 'set'
      readonly table: T
      readonly id: string
      /** Only the fields that changed, so two devices can change different fields of one row. */
      readonly before: Partial<Rows[T]>
      readonly after: Partial<Rows[T]>
    }

/** A new row, or new values for some fields of a row. Removing something is a change too: it gets a `deleted_at`. */
export type Change = { [T in Table]: ChangeOf<T> }[Table]

/** The rows of every table by their id. They are never changed in place, so "same object" means "nothing new". */
export type Tables = { readonly [T in Table]: ReadonlyMap<string, Rows[T]> }

export const NO_ROWS = Object.fromEntries(TABLES.map((table) => [table, new Map()])) as unknown as Tables

/** Everything an action may know. It never reads a clock or makes up an id by itself, so tests are exact. */
export interface World {
  rows: Tables
  now: Date
  timezone: string
  userId: string
  newId: () => string
}

/** Something that can happen: a click, a typed line, a check-in and later the AI all use the same ones. */
export type Action<Input> = (world: World, input: Input) => Change[]

/** A new row. What is not given starts with the value of the database. */
export function add<T extends Table>(world: World, table: T, fields: Partial<Rows[T]>): Change {
  const row = { ...BLANK[table], id: fields.id ?? world.newId(), user_id: world.userId, created_at: world.now.toISOString(), ...fields }
  return { op: 'add', table, row } as unknown as Change
}

/** New values for a row. Fields that stay the same are left out, and without any difference there is no change. */
export function set<T extends Table>(table: T, row: Rows[T], fields: Partial<Rows[T]>): Change[] {
  const different = (Object.keys(fields) as (keyof Rows[T])[]).filter((name) => !same(row[name], fields[name]))
  if (different.length === 0) return []
  const pick = (from: Partial<Rows[T]>) => Object.fromEntries(different.map((name) => [name, from[name]]))
  return [{ op: 'set', table, id: row.id, before: pick(row), after: pick(fields) } as unknown as Change]
}

export const rowId = (change: Change): string => (change.op === 'add' ? change.row.id : change.id)

/** One row after a change. A row that is already there wins over a second one with the same id. */
export function changedRow(row: Row | undefined, change: Change): Row | undefined {
  if (change.op === 'add') return row ?? change.row
  return row && ({ ...row, ...change.after } as Row)
}

/** The rows after these changes. Tables that nothing happened to stay the same object. */
export function apply(rows: Tables, changes: readonly Change[]): Tables {
  if (changes.length === 0) return rows
  const next = { ...rows } as Record<Table, ReadonlyMap<string, Row>>
  const own = new Map<Table, Map<string, Row>>()
  for (const change of changes) {
    const id = rowId(change)
    const table = own.get(change.table) ?? new Map(next[change.table])
    own.set(change.table, table)
    next[change.table] = table
    const row = changedRow(table.get(id), change)
    if (row) table.set(id, row)
  }
  return next as unknown as Tables
}

/**
 * The changes that take a step back. A new row is hidden. A field goes back only if it still has the value this step
 * gave it, so Undo never destroys something newer.
 */
export function undo(world: World, step: readonly Change[]): Change[] {
  const back: Change[] = []
  let { rows } = world
  for (const change of step.toReversed()) {
    const row = rows[change.table].get(rowId(change)) as (Row & Record<string, unknown>) | undefined
    if (!row) continue
    let fields: Record<string, unknown> = {}
    if (change.op === 'set') {
      const { before, after } = change as { before: Record<string, unknown>; after: Record<string, unknown> }
      fields = Object.fromEntries(Object.entries(before).filter(([name]) => same(row[name], after[name])))
    } else if (row.deleted_at === null) {
      fields = { deleted_at: world.now.toISOString() }
    }
    const changes = set(change.table, row, fields)
    back.push(...changes)
    rows = apply(rows, changes)
  }
  return back
}

/** Compares values the way the database does: the order of names inside an object doesn't matter. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  const names = Object.keys(a)
  return (
    names.length === Object.keys(b).length &&
    names.every((name) => name in b && same((a as Record<string, unknown>)[name], (b as Record<string, unknown>)[name]))
  )
}
