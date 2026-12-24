import { add, set, type Action, type Change, type Tables, type World } from './changes.ts'
import { fixedId } from './ids.ts'
import type { Item, Log, Profile, Rows } from './rows.ts'
import { findMetric, type MetricKey } from './start.ts'
import { addDays, clockOrder, DAY_START, lifeDay, MINUTES_PER_DAY, momentOf, type Day } from './time.ts'

// Actions are the only way to change anything. They return changes and never touch the rows themselves.
// An action for something that is gone gives no changes.

const NOON = 12 * 60
const LONGEST = { title: 300, message: 2000, stack: 8000, place: 300, version: 60 }
const BIGGEST_VALUE = 1_000_000

export const profileOf = (rows: Tables): Profile | undefined => rows.profiles.values().next().value

const dayStartOf = (world: World) => profileOf(world.rows)?.day_start ?? DAY_START

/** The life day it is right now. */
export const todayOf = (world: World): Day => lifeDay(world.now, world.timezone, dayStartOf(world))

/** When something happens that is written down now: right now for today, else at its planned time, or at noon. */
const momentOn = (world: World, day: Day, minutes: number | null): string =>
  (day === todayOf(world) ? world.now : momentOf(day, minutes ?? NOON, world.timezone, dayStartOf(world))).toISOString()

const cut = (text: string, most: number) => text.slice(0, most).toWellFormed()
const oneLine = (text: string) => cut(text.replaceAll(/[\s\p{Cc}]+/gu, ' ').trim(), LONGEST.title)

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------
const findItem = (world: World, id: string): Item | undefined => {
  const item = world.rows.items.get(id)
  return item?.deleted_at ? undefined : item
}

/** The place after everything else on that day, or after all items without a day. */
function lastPlace(rows: Tables, day: Day | null): number {
  let last = 0
  for (const item of rows.items.values()) if (item.day === day && !item.deleted_at) last = Math.max(last, item.sort)
  return last + 1
}

/** Is it all inside the window? Something longer than the window only has to start in it. */
function inWindow(start: number, length: number, from: number, to: number): boolean {
  const [a, b, at] = [clockOrder(from), clockOrder(to), clockOrder(start)]
  return at >= a && (length > b - a ? at < b : at + length <= b)
}

const NO_TIME = { timing: 'anytime', start_min: null, window_from: null, window_to: null } as const

/** The fields that say when an item is. They always fit together, whatever was given. */
function timeOf(old: Item | null, fields: Partial<Item>): Pick<Item, keyof typeof NO_TIME> {
  const { day = null, start_min = null, length_min = null, window_from = null, window_to = null } = { ...old, ...fields }
  if (day === null) return NO_TIME

  let { timing } = fields
  if (!timing && fields.start_min === undefined) timing = old?.timing
  if (!timing && start_min !== null) timing = old?.timing === 'flexible' ? 'flexible' : 'fixed'
  if (timing === 'flexible' && window_from !== null && window_to !== null) {
    if (start_min !== null && inWindow(start_min, length_min ?? 0, window_from, window_to)) {
      return { timing, start_min, window_from, window_to }
    }
    // A new window or length looks for a new time. A new time outside of the window leaves the window behind.
    const moved = fields.start_min !== undefined && fields.timing === undefined
    if (!moved) return { timing, start_min: window_from, window_from, window_to }
  }
  return timing === 'anytime' || start_min === null ? NO_TIME : { ...NO_TIME, timing: 'fixed', start_min }
}

/** Everything that is given for an item, in a form the database takes. */
function tidy(world: World, old: Item | null, fields: Partial<Item>): Partial<Item> {
  const next = { ...fields }
  if (next.title !== undefined) next.title = oneLine(next.title) || (old?.title ?? '')
  if (typeof next.length_min === 'number') next.length_min = Math.min(MINUTES_PER_DAY, Math.max(1, Math.round(next.length_min)))
  if (typeof next.start_min === 'number') next.start_min = Math.round(next.start_min + MINUTES_PER_DAY) % MINUTES_PER_DAY
  const day = next.day === undefined ? (old?.day ?? null) : next.day
  if (next.sort === undefined && (!old || day !== old.day)) next.sort = lastPlace(world.rows, day)
  return { ...next, ...timeOf(old, next) }
}

/** How much ticking this item logs. For minutes that is its length, unless it says something else. */
export function amountOf(rows: Tables, item: Item): number | null {
  const metric = item.metric_id ? rows.metrics.get(item.metric_id) : undefined
  if (!metric) return null
  return item.amount ?? (metric.unit === 'min' ? item.length_min : null)
}

/** The one log of a ticked item. It is added, changed or hidden until it says the same as the item. */
function logOf(world: World, item: Item): Change[] {
  const id = fixedId(world.userId, `log:item:${item.id}`)
  const log = world.rows.logs.get(id)
  const value = amountOf(world.rows, item)
  if (item.status === 'done' && !item.deleted_at && item.metric_id && item.day && item.done_at && value) {
    const fields = { metric_id: item.metric_id, day: item.day, at: item.done_at, value, deleted_at: null }
    return log ? set('logs', log, fields) : [add(world, 'logs', { ...fields, id, source: 'item', source_id: item.id })]
  }
  return log && !log.deleted_at ? set('logs', log, { deleted_at: world.now.toISOString() }) : []
}

const update = (world: World, item: Item, fields: Partial<Item>): Change[] => [
  ...set('items', item, fields),
  ...logOf(world, { ...item, ...fields }),
]

type Kept = 'id' | 'user_id' | 'created_at' | 'updated_at'

/** What can be said about an item. Ticking, "later" and removing have their own actions. */
export type ItemFields = Partial<Omit<Item, Kept | 'status' | 'done_at' | 'snoozed_until' | 'deleted_at'>>

/** Something to do. With a day it is a line of that day, without one it is a quick task. */
export const addItem: Action<ItemFields & { title: string }> = (world, fields) => {
  const item = tidy(world, null, fields)
  return item.title ? [add(world, 'items', item)] : []
}

export const changeItem: Action<ItemFields & { id: string }> = (world, { id, ...fields }) => {
  const item = findItem(world, id)
  if (!item) return []
  const next = tidy(world, item, fields)
  if (item.status === 'done' && next.day && next.day !== item.day) {
    next.done_at = momentOn(world, next.day, next.start_min ?? null)
  }
  return update(world, item, next)
}

/** Ticks an item. A quick task belongs to today from then on. */
export const finishItem: Action<{ id: string }> = (world, { id }) => {
  const item = findItem(world, id)
  if (!item || item.status === 'done') return []
  const day = item.day ?? todayOf(world)
  const sort = item.day ? item.sort : lastPlace(world.rows, day)
  return update(world, item, { status: 'done', done_at: momentOn(world, day, item.start_min), day, sort })
}

export const reopenItem: Action<{ id: string }> = (world, { id }) => {
  const item = findItem(world, id)
  return item?.status === 'done' ? update(world, item, { status: 'open', done_at: null }) : []
}

export const removeItem: Action<{ id: string }> = (world, { id }) => {
  const item = findItem(world, id)
  return item ? update(world, item, { deleted_at: world.now.toISOString() }) : []
}

/** "Later" for a quick task: it comes back tomorrow. */
export const snoozeItem: Action<{ id: string }> = (world, { id }) => {
  const item = findItem(world, id)
  return item ? set('items', item, { snoozed_until: addDays(todayOf(world), 1) }) : []
}

// ---------------------------------------------------------------------------
// Everything else
// ---------------------------------------------------------------------------
export interface NewLog {
  metric: MetricKey
  value: number
  /** Today, if nothing is said. */
  day?: Day
  meta?: Log['meta']
  source?: Log['source']
}

/** Counts something: a glass of water, a night of sleep. */
export const logMetric: Action<NewLog> = (world, { metric, value, day = todayOf(world), meta = {}, source = 'tap' }) => {
  const metric_id = findMetric(world.rows, metric)?.id
  if (!metric_id || !Number.isFinite(value) || Math.abs(value) > BIGGEST_VALUE) return []
  return [add(world, 'logs', { metric_id, day, at: momentOn(world, day, null), value, meta, source })]
}

export const removeLog: Action<{ id: string }> = (world, { id }) => {
  const log = world.rows.logs.get(id)
  return log && !log.deleted_at ? set('logs', log, { deleted_at: world.now.toISOString() }) : []
}

export const changeProfile: Action<Partial<Omit<Profile, Kept>>> = (world, fields) => {
  const profile = profileOf(world.rows)
  return profile ? set('profiles', profile, fields) : []
}

/** Writes down what went wrong on the laptop, so that it can be found and fixed later. */
export const noteError: Action<Pick<Rows['client_errors'], 'message' | 'stack' | 'place' | 'version'>> = (world, error) => [
  add(world, 'client_errors', {
    at: world.now.toISOString(),
    message: cut(error.message, LONGEST.message) || 'Unknown',
    stack: cut(error.stack, LONGEST.stack),
    place: cut(error.place, LONGEST.place),
    version: cut(error.version, LONGEST.version),
  }),
]
