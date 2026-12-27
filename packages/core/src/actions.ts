import { add, apply, set, type Action, type Change, type Tables, type World } from './changes.ts'
import { dayStartOf, isInside, profileOf, todayOf, windowOf } from './day.ts'
import { habitOfItem, ruleOn } from './habits.ts'
import { changeNote } from './days.ts'
import { fixedId } from './ids.ts'
import { freeStart } from './lines.ts'
import { logsOn, tidySum } from './logged.ts'
import { firstDayOf, isSeries, itemOf, itemsOfDay, occurrenceOf, readRepeat, type Repeat } from './repeat.ts'
import { BLANK, type Item, type Log, type Profile, type Rows } from './rows.ts'
import { findMetric, type MetricKey } from './start.ts'
import { addDays, MINUTES_PER_DAY, momentOf, type Day } from './time.ts'

// Actions are the only way to change anything. They return changes and never touch the rows themselves.
// An action for something that is gone gives no changes.

const NOON = 12 * 60
const LONGEST = { title: 300, note: 20_000, message: 2000, stack: 8000, place: 300, version: 60 }
export const BIGGEST_VALUE = 1_000_000

/** When something happens that is written down now: right now for today, else at its planned time, or at noon. */
export const momentOn = (world: World, day: Day, minutes: number | null): string =>
  (day === todayOf(world) ? world.now : momentOf(day, minutes ?? NOON, world.timezone, dayStartOf(world.rows))).toISOString()

/** A text the way the database takes it: not too long, and without the one character that it can't keep. */
export const cut = (text: string, most: number): string => text.replaceAll('\u0000', '').slice(0, most).toWellFormed()
export const oneLine = (text: string, most = LONGEST.title): string => cut(text.replaceAll(/[\s\p{Cc}]+/gu, ' ').trim(), most)

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------
/** Something to do, or one day of what repeats. The row with a rule is neither, `changeFromHere` is for that one. */
const findItem = (world: World, id: string): Item | undefined => {
  const item = itemOf(world.rows, id)
  return item && isSeries(item) ? undefined : item
}

/** The place after everything else on that day, or after all items without a day. */
function lastPlace(rows: Tables, day: Day | null): number {
  let last = 0
  const all = day === null ? [...rows.items.values()].filter((item) => item.day === null && !item.deleted_at) : itemsOfDay(rows, day)
  for (const item of all) last = Math.max(last, item.sort)
  return last + 1
}

/** The minute that a clock shows, whatever the number is: 25:00 is 01:00. */
export const onClock = (minutes: number): number => ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY

const NO_TIME = { timing: 'anytime', start_min: null, window_from: null, window_to: null } as const

/** The fields that say when an item is. They always fit together, whatever was given. */
function timeOf(world: World, old: Item | null, fields: Partial<Item>): Pick<Item, keyof typeof NO_TIME> {
  const item = { ...BLANK.items, ...old, ...fields }
  const { day, start_min } = item
  if (day === null) return NO_TIME

  let { timing } = fields
  if (!timing && fields.start_min === undefined) timing = old?.timing
  if (!timing && start_min !== null) timing = old?.timing === 'flexible' ? 'flexible' : 'fixed'
  const window = windowOf(world.rows, item)
  if (timing === 'flexible' && window) {
    if (start_min !== null && isInside(world.rows, item, window)) return { timing, start_min, ...window }
    // A new window or length looks for a new time. A new time outside of the window leaves the window behind.
    const moved = fields.start_min !== undefined && fields.timing === undefined
    if (!moved) return { timing, start_min: freeStart(world, day, item, window), ...window }
  }
  return timing === 'anytime' || start_min === null ? NO_TIME : { ...NO_TIME, timing: 'fixed', start_min }
}

/** Everything that is given for an item, in a form the database takes. */
export function tidyItem(world: World, old: Item | null, fields: Partial<Item>): Partial<Item> {
  const next = { ...fields }
  for (const name of ['amount', 'length_min', 'start_min', 'window_from', 'window_to'] as const) {
    if (typeof next[name] === 'number' && !Number.isFinite(next[name])) next[name] = null
  }
  for (const name of ['start_min', 'window_from', 'window_to'] as const) {
    if (typeof next[name] === 'number') next[name] = onClock(next[name])
  }
  if (typeof next.amount === 'number') next.amount = next.amount > 0 ? Math.min(next.amount, BIGGEST_VALUE) : null
  if (next.note !== undefined) next.note = cut(next.note, LONGEST.note)
  if (next.title !== undefined) next.title = oneLine(next.title) || (old?.title ?? '')
  if (typeof next.length_min === 'number') next.length_min = Math.min(MINUTES_PER_DAY, Math.max(1, Math.round(next.length_min)))
  const day = next.day === undefined ? (old?.day ?? null) : next.day
  if (next.sort === undefined && (!old || day !== old.day)) next.sort = lastPlace(world.rows, day)
  return { ...next, ...timeOf(world, old, next) }
}

/** How much this item stands for. For minutes that is its length, unless it says something else. */
export function amountOf(rows: Tables, item: Item): number | null {
  const metric = item.metric_id ? rows.metrics.get(item.metric_id) : undefined
  if (!metric) return null
  return item.amount ?? (metric.unit === 'min' ? item.length_min : null)
}

/** One log of a ticked item. It is added, changed or hidden until it says what the item adds. */
function logOf(world: World, item: Item, name: string, metric_id: string | null | undefined, value: number | null): Change[] {
  const id = fixedId(world.userId, name)
  const log = world.rows.logs.get(id)
  if (item.status === 'done' && !item.deleted_at && metric_id && item.day && item.done_at && value) {
    const fields = { metric_id, day: item.day, at: item.done_at, value, deleted_at: null }
    return log ? set('logs', log, fields) : [add(world, 'logs', { ...fields, id, source: 'item', source_id: item.id })]
  }
  return log && !log.deleted_at ? set('logs', log, { deleted_at: world.now.toISOString() }) : []
}

export const nameOfLog = ({ id }: Item): string => `log:item:${id}`

/** A tap on these cards doesn't say for which line it was. "Gym" and "Walk" do: there each one is a line of its own. */
const TAPPED: ReadonlySet<string> = new Set<MetricKey>(['water_ml', 'pages', 'calm_min', 'focus_min'])

/** Only a focus round can say which line it was for. */
const lineOf = (rows: Tables, { source_id }: Log): string | null => rows.focus_sessions.get(source_id ?? '')?.item_id ?? null

/**
 * How much ticking it adds. Nothing is counted twice: 12 pages on the card and the line "Read 20 pages" make 20, so
 * the line only adds 8. What one line has used is gone for the next one. `old`: what the item was before.
 */
function addsOf(world: World, old: Item, item: Item): number | null {
  const { rows, userId } = world
  const amount = amountOf(rows, item)
  const { metric_id, day, status } = item
  if (!amount || !metric_id || !day || status !== 'done' || !TAPPED.has(rows.metrics.get(metric_id)!.key)) return amount

  const added = (one: Item): number => {
    const log = rows.logs.get(fixedId(userId, nameOfLog(one)))
    return log && !log.deleted_at ? log.value : 0
  }
  // Only a new title or time: what was tapped since the tick has nothing to do with it.
  if (old.status === 'done' && old.day === day && old.metric_id === metric_id && amountOf(rows, old) === amount) return added(old)

  const tapped = logsOn(rows, rows.metrics.get(metric_id)!, day).filter(({ source }) => source !== 'item')
  /** What was tapped for this line, or for none. */
  const tappedFor = (line: string | null) => tapped.filter((log) => lineOf(rows, log) === line).reduce((sum, { value }) => sum + value, 0)

  const isOther = (one: Item) => one.id !== item.id && one.day === day && one.metric_id === metric_id && one.status === 'done' && !one.deleted_at
  const used = [...rows.items.values()].filter(isOther).map((one) => Math.max(0, (amountOf(rows, one) ?? 0) - added(one) - tappedFor(one.id)))
  const free = tappedFor(null) - used.reduce((sum, value) => sum + value, 0)
  return tidySum(amount - Math.min(amount, tappedFor(item.id) + Math.max(0, free)))
}

/**
 * What it counts, and the tick of its habit. They are two logs, and the habit has one more for a tick of its own. So
 * taking back one of them never hides another.
 */
function logsOf(world: World, old: Item, item: Item): Change[] {
  const habit = habitOfItem(world.rows, item)
  const tick = habit && item.day && ruleOn(habit, item.day).metric_id
  return [
    ...logOf(world, item, nameOfLog(item), item.metric_id, addsOf(world, old, item)),
    ...logOf(world, item, `${nameOfLog(item)}:habit`, tick, 1),
  ]
}

/** One day of what repeats becomes a row of its own. After Undo it can be there already, but hidden. */
function rowFor(world: World, item: Item): Change[] {
  const old = world.rows.items.get(item.id)
  if (!old) return [add(world, 'items', item)]
  const { created_at: _created, updated_at: _updated, ...fields } = item
  return old.deleted_at ? set('items', old, fields) : []
}

function update(world: World, item: Item, fields: Partial<Item>): Change[] {
  const row = rowFor(world, item)
  const here = { ...world, rows: apply(world.rows, row) }
  const changes = [...set('items', item, fields), ...logsOf(here, item, { ...item, ...fields })]
  return changes.length > 0 ? [...row, ...changes] : []
}

type Kept = 'id' | 'user_id' | 'created_at' | 'updated_at'

/** What can be said about an item. Ticking, "later" and removing have their own actions. */
export type ItemFields = Partial<Omit<Item, Kept | 'status' | 'done_at' | 'snoozed_until' | 'deleted_at' | 'repeat'>>

/** The same with a rule. Then it is about all days of it. */
export type RepeatingFields = ItemFields & { repeat?: Repeat | null }

/**
 * Something to do. With a day it is a line of that day, without one it is a quick task. With a rule it begins on the
 * first day of it, from the given day or today on.
 */
export const addItem: Action<RepeatingFields & { title: string }> = (world, { repeat = null, ...fields }) => {
  const day = fields.day ?? todayOf(world)
  const rule = fields.parent_id ? null : readRepeat(repeat, day)
  const first = rule && firstDayOf(rule, day)
  if (first && rule.until !== null && rule.until < first) return []
  const item = tidyItem(world, null, { ...fields, ...(first && { day: first }) })
  return item.title ? [add(world, 'items', { ...item, repeat: rule })] : []
}

/** Changes it, and of something that repeats only this one day. */
export const changeItem: Action<ItemFields & { id: string }> = (world, { id, ...fields }) => {
  const item = findItem(world, id)
  if (!item) return []
  const next = tidyItem(world, item, fields)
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

/** Removes it with its small steps, and of something that repeats only this one day. */
export const removeItem: Action<{ id: string }> = (world, { id }) => {
  const item = findItem(world, id)
  if (!item) return []
  const one = occurrenceOf(world.rows, id)
  const row = world.rows.items.has(id) && !world.rows.items.get(id)!.deleted_at ? hideItem(world, item) : []
  return [...row, ...(one ? changeNote(world, one.series.id, one.day, { status: 'skipped' }) : [])]
}
export function hideItem(world: World, item: Item): Change[] {
  const gone = { deleted_at: world.now.toISOString() }
  const steps = [...world.rows.items.values()].filter(({ parent_id, deleted_at }) => parent_id === item.id && !deleted_at)
  return [...update(world, item, gone), ...steps.flatMap((step) => set('items', step, gone))]
}

/** Gives one day of what repeats a row, without changing it. Whatever points to an item from another table needs one. */
export const pinItem: Action<{ id: string }> = (world, { id }) => {
  const item = findItem(world, id)
  return item ? rowFor(world, item) : []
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
