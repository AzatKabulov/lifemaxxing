import { add, set, type Change, type Tables, type World } from './changes.ts'
import { fixedId } from './ids.ts'
import { BLANK, type Rows } from './rows.ts'
import type { Day } from './time.ts'

// The one row of a day, and finding rows by their day.

type DayRow = Rows['days']

export type CheckIn = 'morning' | 'evening'

export function dayRowOf(rows: Tables, day: Day): DayRow | undefined {
  for (const row of rows.days.values()) if (row.day === day) return row
  return undefined
}

/**
 * Writes something into the row of a day. A new row is added empty and then changed in the same step, for two reasons:
 * Undo can't hide a day, but it can empty it. And when another device has added the row already, the new one is ignored,
 * but the change still counts.
 */
export function changeDay(world: World, day: Day, fields: Partial<DayRow>): Change[] {
  const old = dayRowOf(world.rows, day)
  if (old) return set('days', old, fields)
  const id = fixedId(world.userId, `day:${day}`)
  const changes = set('days', { ...BLANK.days, id, day }, fields)
  return changes.length > 0 ? [add(world, 'days', { id, day }), ...changes] : []
}

/**
 * The note that something to do leaves on one day: moved on from there, or taken out of a rule. It is added blank and
 * then changed, for the same reasons as the row of a day.
 */
export function changeNote(world: World, item_id: string, day: Day, fields: Partial<Rows['item_days']>): Change[] {
  const id = noteId(world, item_id, day)
  const old = world.rows.item_days.get(id)
  if (old) return set('item_days', old, fields)
  const changes = set('item_days', { ...BLANK.item_days, id, item_id, day }, fields)
  return changes.length > 0 ? [add(world, 'item_days', { id, item_id, day }), ...changes] : []
}
export const noteId = (world: World, item_id: string, day: Day): string => fixedId(world.userId, `item_day:${item_id}:${day}`)

interface OfDay {
  day: Day | null
  deleted_at?: string | null
}

const found = new WeakMap<object, ReadonlyMap<Day, readonly OfDay[]>>()

/** The rows of a table by their day, without the removed ones. Rows are never changed in place, so once is enough. */
export function byDay<Kind extends OfDay>(table: ReadonlyMap<string, Kind>): ReadonlyMap<Day, readonly Kind[]> {
  const known = found.get(table) as ReadonlyMap<Day, readonly Kind[]> | undefined
  if (known) return known
  const days = new Map<Day, Kind[]>()
  for (const row of table.values()) {
    if (row.day === null || row.deleted_at) continue
    const there = days.get(row.day)
    if (there) there.push(row)
    else days.set(row.day, [row])
  }
  found.set(table, days)
  return days
}
