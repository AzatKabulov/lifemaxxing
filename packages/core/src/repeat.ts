import type { Tables } from './changes.ts'
import { byDay } from './days.ts'
import type { Item, JsonObject } from './rows.ts'
import { addDays, daysBetween, isDay, weekdayOf, type Day, type Weekday } from './time.ts'

// Things that repeat.
//
// One row in `items` has the rule, and never stands on a day itself. Every day of it is worked out: it looks like any
// other item, with an id of its own that follows from the rule's row and the day. As soon as something happens to one
// day, it becomes a real row with that id. So all other days stay as they are, and two laptops never make a double.
// A day that was taken out has a note in `item_days` that says `skipped`.

// oxlint-disable-next-line typescript/consistent-type-definitions -- only a type like this fits into a JSON column
export type Repeat = {
  every: 'day' | 'week' | 'month' | 'year'
  /** 2 is every second one. */
  step: number
  /** Only for weeks. */
  weekdays?: readonly Weekday[]
  /** Only for months. In a shorter month it is the last day. */
  date?: number
  /** The last day, and it still counts. */
  until: Day | null
}

/** Everything a day gets from its rule. */
export const SHARED = [
  'title', 'note', 'area_id', 'project_id', 'habit_id', 'metric_id', 'amount', 'length_min', 'start_min', 'timing', 'window_from', 'window_to', 'sort',
] as const satisfies readonly (keyof Item)[]
export type Shared = Pick<Item, (typeof SHARED)[number]>

/** How it was in some time. After a change the days before keep the old one, like the rules of a habit. */
export interface Version {
  /** The first day it no longer counts. Null for the one that counts now. */
  before: Day | null
  /** From here the weeks and months are counted. */
  day: Day
  rule: Repeat
  shared: Shared
}

// ---------------------------------------------------------------------------
// Reading a rule
// ---------------------------------------------------------------------------
const MOST_STEPS = 999
const whole = (value: unknown, from: number, to: number): value is number => Number.isInteger(value) && (value as number) >= from && (value as number) <= to

/** A rule in the form that counts, or null when it is none. What it doesn't say comes from its first day. */
export function readRepeat(value: unknown, day: Day): Repeat | null {
  const { every, step, weekdays, date, until } = (value ?? {}) as Record<string, unknown>
  const base = { step: whole(step, 1, MOST_STEPS) ? step : 1, until: typeof until === 'string' && isDay(until) ? until : null }
  if (every === 'day' || every === 'year') return { every, ...base }
  if (every === 'month') return { every, ...base, date: whole(date, 1, 31) ? date : dateOf(day) }
  if (every !== 'week') return null
  const said = Array.isArray(weekdays) ? weekdays.filter((one): one is Weekday => whole(one, 1, 7)) : []
  return { every, ...base, weekdays: said.length > 0 ? [...new Set(said)].toSorted((a, b) => a - b) : [weekdayOf(day)] }
}

const sharedOf = (from: Shared): Shared => Object.fromEntries(SHARED.map((name) => [name, from[name]])) as unknown as Shared

const known = new WeakMap<Item, readonly Version[]>()

/** All versions, the oldest first. Empty for something that doesn't repeat. Rows never change, so once is enough. */
export function versionsOf(item: Item): readonly Version[] {
  const there = known.get(item)
  if (there) return there
  const { repeat, day } = item
  const rule = day === null ? null : readRepeat(repeat, day)
  const versions: Version[] = []
  if (rule && day !== null) {
    const shared = sharedOf(item)
    for (const old of Array.isArray(repeat!.past) ? (repeat!.past as JsonObject[]) : []) {
      const first = old.day as Day
      const past = readRepeat(old.rule, first)
      if (past) versions.push({ before: old.before as Day, day: first, rule: past, shared: { ...shared, ...(old.was as Partial<Shared>) } })
    }
    versions.push({ before: null, day, rule, shared })
  }
  known.set(item, versions)
  return versions
}

/** The fields of the row for these versions. The old ones only keep what is different from now. */
export function fieldsOfVersions(versions: readonly Version[]): Partial<Item> & { day: Day } {
  const now = versions.at(-1)!
  const past = versions.slice(0, -1).map(({ before, day, rule, shared }) => ({
    before,
    day,
    rule,
    was: Object.fromEntries(SHARED.filter((name) => shared[name] !== now.shared[name]).map((name) => [name, shared[name]])),
  }))
  return { ...now.shared, day: now.day, repeat: { ...now.rule, ...(past.length > 0 && { past }) } }
}

/** The rule that counts now, or null when it doesn't repeat. */
export const repeatOf = (item: Item): Repeat | null => versionsOf(item).at(-1)?.rule ?? null

// ---------------------------------------------------------------------------
// On which days it falls
// ---------------------------------------------------------------------------
const FIRST: Day = '1970-01-01'
/** Days since 1970, which began on a Thursday. */
const numberOf = (day: Day) => daysBetween(FIRST, day)
const weekNumber = (day: Day) => Math.floor((numberOf(day) + 3) / 7)
const dateOf = (day: Day) => Number(day.slice(8, 10))
const yearOf = (day: Day) => Number(day.slice(0, 4))
const monthNumber = (day: Day) => yearOf(day) * 12 + Number(day.slice(5, 7))
/** The 31st, or the last day of a month that has no 31st. */
const isDate = (day: Day, date: number) => dateOf(day) === date || (dateOf(day) < date && dateOf(addDays(day, 1)) === 1)

/** Is it such a day, without looking at how many weeks or months lie between? */
function fits({ every, weekdays, date }: Repeat, first: Day, day: Day): boolean {
  if (every === 'week') return weekdays!.includes(weekdayOf(day))
  if (every === 'month') return isDate(day, date!)
  return every === 'day' || (day.slice(5, 7) === first.slice(5, 7) && isDate(day, dateOf(first)))
}

const COUNT: Record<Repeat['every'], (day: Day) => number> = { day: numberOf, week: weekNumber, month: monthNumber, year: yearOf }

const counts = ({ day: first, rule }: Version, day: Day): boolean =>
  day >= first &&
  (rule.until === null || day <= rule.until) &&
  (COUNT[rule.every](day) - COUNT[rule.every](first)) % rule.step === 0 &&
  fits(rule, first, day)

/** How it is on a day, or undefined when it doesn't fall on it. */
function versionOn(item: Item, day: Day): Version | undefined {
  const version = versionsOf(item).find(({ before }) => before === null || day < before)
  return version && counts(version, day) ? version : undefined
}

/** Whether the rule has this day. What happened to that one day doesn't matter here. */
export const fallsOn = (item: Item, day: Day): boolean => versionOn(item, day) !== undefined

/** The first day from this one on that fits a rule, so "every Monday" typed on a Wednesday begins on the next Monday. */
export function firstDayOf(rule: Repeat, day: Day): Day {
  let first = day
  while (!fits(rule, day, first)) first = addDays(first, 1)
  return first
}

/** Nothing is farther apart than this, except for a rule with many years between. */
const FARTHEST = 366 * 5

/** The next days of a rule, from this one on. Fewer when it ends. */
export function nextDays(item: Item, from: Day, count: number): Day[] {
  const last = versionsOf(item).at(-1)
  const days: Day[] = []
  if (!last) return days
  const first = versionsOf(item)[0]!.day
  let day = from > first ? from : first
  for (let left = FARTHEST * Math.max(1, last.rule.every === 'year' ? last.rule.step : 1); left > 0 && days.length < count; left--) {
    if (last.rule.until !== null && day > last.rule.until && day >= last.day) break
    if (fallsOn(item, day)) days.push(day)
    day = addDays(day, 1)
  }
  return days
}

// ---------------------------------------------------------------------------
// One day of it
// ---------------------------------------------------------------------------
const HEAD = 8

/**
 * The id of one day: the id of the rule's row, with the number of the day in its first part. The same step leads back,
 * so an item can also become the first day of a new rule and keep its id.
 */
export function occurrenceId(id: string, day: Day): string {
  const head = (Number.parseInt(id.slice(0, HEAD), 16) ^ numberOf(day)) >>> 0
  return head.toString(16).padStart(HEAD, '0') + id.slice(HEAD)
}

interface Known {
  all: readonly Item[]
  byTail: ReadonlyMap<string, Item>
}
const found = new WeakMap<object, Known>()

function rulesIn(table: Tables['items']): Known {
  const there = found.get(table)
  if (there) return there
  const all = [...table.values()].filter((item) => item.repeat !== null && !item.deleted_at && versionsOf(item).length > 0)
  const rules = { all, byTail: new Map(all.map((item) => [item.id.slice(HEAD), item])) }
  found.set(table, rules)
  return rules
}

/** Everything that repeats. These rows have the rules, and are no lines of a day themselves. */
export const seriesIn = (rows: Tables): readonly Item[] => rulesIn(rows.items).all

/** It has a rule that is understood. */
export const isSeries = (item: Item): boolean => item.repeat !== null && versionsOf(item).length > 0

export interface Occurrence {
  /** The row with the rule. */
  series: Item
  /** The day it has by the rule. It can have been moved to another one. */
  day: Day
}

/** The rule that an item belongs to, and which day of it this is. Null when it doesn't repeat. */
export function occurrenceOf(rows: Tables, id: string): Occurrence | null {
  const series = rulesIn(rows.items).byTail.get(id.slice(HEAD))
  if (!series || series.id === id) return null
  const number = Number.parseInt(series.id.slice(0, HEAD), 16) ^ Number.parseInt(id.slice(0, HEAD), 16)
  // Another item that only looks alike would give a day in some other age.
  return number > 0 && number < 65_536 ? { series, day: addDays(FIRST, number) } : null
}

const isSkipped = (rows: Tables, { id }: Item, day: Day) =>
  (byDay(rows.item_days).get(day) ?? []).some(({ item_id, status }) => item_id === id && status === 'skipped')

/** One day the way the rule says, or null when it is a row of its own by now, was taken out, or isn't in the rule. */
function dueOn(rows: Tables, series: Item, day: Day): Item | null {
  const version = versionOn(series, day)
  if (!version) return null
  const id = occurrenceId(series.id, day)
  const own = rows.items.get(id)
  if ((own && !own.deleted_at) || isSkipped(rows, series, day)) return null
  return { ...series, ...version.shared, id, day, repeat: null, updated_at: '' }
}

/** An item by its id, also one day of something that repeats. Undefined when it is not there or was removed. */
export function itemOf(rows: Tables, id: string): Item | undefined {
  const own = rows.items.get(id)
  if (own && !own.deleted_at) return own
  const one = occurrenceOf(rows, id)
  return (one && dueOn(rows, one.series, one.day)) ?? undefined
}

/** All items of a day in no order, with the days of what repeats. Small steps and dropped ones are in it too. */
export const itemsOfDay = (rows: Tables, day: Day): Item[] => [
  ...(byDay(rows.items).get(day) ?? []).filter((item) => !isSeries(item)),
  ...seriesIn(rows).flatMap((series) => dueOn(rows, series, day) ?? []),
]

/** The rows of single days that something happened to, with the day each one has by the rule. */
export const ownDaysOf = (rows: Tables, series: Item): { item: Item; day: Day }[] =>
  [...rows.items.values()].flatMap((item) => {
    const one = item.deleted_at ? null : occurrenceOf(rows, item.id)
    return one?.series === series ? [{ item, day: one.day }] : []
  })

const MOST_TRIES = 60

/** The next one that is still open, from this day on. For lists that show something that repeats only once. */
export function nextOpenOf(rows: Tables, series: Item, from: Day): Item | null {
  const open = ownDaysOf(rows, series)
    .map(({ item }) => item)
    .filter((item) => item.status === 'open' && item.day !== null && item.day >= from)
  for (const day of nextDays(series, from, MOST_TRIES)) {
    const item = dueOn(rows, series, day)
    if (!item) continue
    open.push(item)
    break
  }
  return open.toSorted((a, b) => (a.day! < b.day! ? -1 : Number(a.day! > b.day!)))[0] ?? null
}

/** What a rule gives to this day, or undefined when it doesn't have it. */
export const sharedOn = (item: Item, day: Day): Shared | undefined => versionOn(item, day)?.shared

/** The versions with everything from this day on changed. The days before keep what they had. */
export function versionsFrom(versions: readonly Version[], from: Day, change: (version: Version) => Version): Version[] {
  let begins: Day = ''
  return versions.flatMap((version) => {
    const { before, day } = version
    const first = begins > day ? begins : day
    begins = before ?? begins
    if (before !== null && before <= from) return [version]
    return first >= from ? [change(version)] : [{ ...version, before: from }, change(version)]
  })
}
