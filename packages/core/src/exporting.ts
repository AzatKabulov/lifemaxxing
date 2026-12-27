import type { World } from './changes.ts'
import { byText, todayOf } from './day.ts'
import { BLANK, type Moment, type Row, type Rows, type Table } from './rows.ts'

// Everything the owner has, as one file to keep. It has the names of the database, so it could be read in again.

/** Notes about errors are for whoever repairs the planner, and say nothing about the owner. */
export type ExportedTable = Exclude<Table, 'client_errors'>

export interface Export {
  app: 'Lifemaxxing'
  version: 1
  made_at: Moment
  /** For somebody who opens the file years later. */
  help: string
  tables: { [T in ExportedTable]: Partial<Rows[T]>[] }
}

const HELP =
  'Everything you planned and logged. Times like start_min are minutes since midnight, so 540 is 09:00. ' +
  'Lengths are minutes. A name that ends with _id points to the row with that id. ' +
  'The source_id of a log is the line or the focus round it came from. ' +
  'Only the source_id of a log can point to a line that was removed. What is empty is left out.'

/** What belongs together stands together, and the biggest tables come last. */
const ORDER: readonly ExportedTable[] = [
  'profiles', 'areas', 'metrics', 'metric_targets', 'cards', 'projects', 'habits', 'days', 'item_days', 'notes', 'items', 'logs',
  'focus_presets', 'focus_sessions',
]

type Fields = Record<string, unknown>

const LINKS: Readonly<Record<string, Table>> = {
  area_id: 'areas',
  project_id: 'projects',
  habit_id: 'habits',
  metric_id: 'metrics',
  parent_id: 'items',
  item_id: 'items',
}

/** Whose they are and when the server saved them says nothing. */
const TECHNICAL = new Set(['user_id', 'updated_at', 'deleted_at'])
const KEPT = new Set(['id', 'created_at', 'day', 'item_id'])

const isEmpty = (value: unknown) =>
  value === null || value === undefined || value === '' || (typeof value === 'object' && Object.keys(value).length === 0)

/** Undo can't hide the row of a day or a goal, it can only empty them. */
const saysSomething = (table: ExportedTable, row: Fields): boolean => {
  if (table === 'metric_targets') return row.value !== 0
  if (table === 'notes') return Boolean(row.title ?? row.plain)
  if (table !== 'days' && table !== 'item_days') return true
  const blank = BLANK[table] as unknown as Fields
  return Object.keys(row).some((name) => !KEPT.has(name) && row[name] !== blank[name])
}

const OWN = 'habit:'

export function exportOf(world: World): Export {
  const { rows } = world

  /** The tick of a habit is a metric with the name of the habit. It can't be removed by itself, so it goes with the habit. */
  const isTickOfRemoved = (key: string): boolean => Boolean(key.startsWith(OWN) && rows.habits.get(key.slice(OWN.length))?.deleted_at)

  /** Not removed, and neither is what it is a part of. */
  const isThere = (table: Table, id: unknown): boolean => {
    const row = rows[table].get(id as string) as (Row & Fields) | undefined
    if (!row || row.deleted_at || (table === 'metrics' && isTickOfRemoved(row.key as string))) return false
    if (table === 'logs' && !isThere('metrics', row.metric_id)) return false
    // A day of a line is nothing without the line. A round of focus is, it only loses its name.
    return (!row.parent_id || isThere('items', row.parent_id)) && (table !== 'item_days' || isThere('items', row.item_id))
  }

  const valueOf = (name: string, value: unknown): unknown => {
    if (name === 'top3') return (value as string[]).filter((id) => isThere('items', id))
    const table = LINKS[name]
    return table && !isThere(table, value) ? null : value
  }

  /** In the order of the columns, so every device writes the same file. */
  const tidy = (table: ExportedTable, row: Row): Fields =>
    Object.fromEntries(
      Object.keys({ ...BLANK[table], ...row })
        .filter((name) => !TECHNICAL.has(name))
        .map((name) => [name, valueOf(name, (row as unknown as Fields)[name])] as const)
        .filter(([, value]) => !isEmpty(value)),
    )

  const read = (table: ExportedTable): Fields[] =>
    [...(rows[table] as ReadonlyMap<string, Row>).values()]
      .filter(({ id }) => isThere(table, id))
      .map((row) => tidy(table, row))
      .filter((row) => saysSomething(table, row))
      .map((row) => ({ row, place: placeOf(row) }))
      .toSorted((a, b) => byText(a.place, b.place))
      .map(({ row }) => row)

  return {
    app: 'Lifemaxxing',
    version: 1,
    made_at: world.now.toISOString(),
    help: HELP,
    tables: Object.fromEntries(ORDER.map((table) => [table, read(table)])) as unknown as Export['tables'],
  }
}

/** By day, then in the order in which it was written down. */
const placeOf = (row: Fields): string => [row.day ?? row.from_day ?? '', row.at ?? row.created_at, row.id].join(' ')

export const exportName = (world: World): string => `lifemaxxing-${todayOf(world)}.json`
