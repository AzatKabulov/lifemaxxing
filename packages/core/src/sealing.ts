import { set, type Action, type Change, type Tables, type World } from './changes.ts'
import { byText, lifeMinutes, todayOf } from './day.ts'
import { byDay, changeDay, dayRowOf } from './days.ts'
import { amountOn, daysWith, hasLogs, lastLogOn, logsOn, targetOn } from './logged.ts'
import { ringsOf, scoreOf, type Ring } from './rings.ts'
import type { Item, Rows } from './rows.ts'
import { METRICS, type MetricKey } from './start.ts'
import { MINUTES_PER_DAY, type Day } from './time.ts'

// Every day that is over is kept as a few numbers. The year view and the patterns read them, so they don't have to go
// through all logs again, and a new habit or a later version of the rules can't change what an old day was.

const VERSION = 1

/** The numbers of one day. What is missing was not logged: that is unknown, and not zero. */
export type Facts = {
  readonly v: typeof VERSION
  /** A short sum of everything the day was made of. When it is different, something of the day was changed. */
  readonly stamp: string
  /** What was logged, by the key of its metric. */
  readonly logged: { readonly [Key in MetricKey]?: number }
  /** The night before the day, in minutes from midnight: -30 is 23:30. Only when both times were said. */
  readonly night?: { readonly from: number; readonly to: number }
  /** Things to do, without habits. `first`: for when the earliest one that was done was planned. After midnight it goes on. */
  readonly tasks: { readonly done: number; readonly all: number; readonly first?: number }
  /** The rings as they were that day. */
  readonly rings: { readonly [Key in Ring['key']]?: { readonly have: number; readonly of: number } }
}

// ---------------------------------------------------------------------------
// The day as it was planned
// ---------------------------------------------------------------------------

/** What a check-in has moved on from this day, the way it was: open, and on this day. `placeLeftover` leaves these notes. */
function movedOn(rows: Tables, day: Day): Item[] {
  return (byDay(rows.item_days).get(day) ?? []).flatMap(({ item_id, status }) => {
    const item = rows.items.get(item_id)
    if (status !== 'skipped' || !item || item.deleted_at || item.repeat) return []
    const isBack = item.day === day && item.status !== 'dropped'
    return isBack ? [] : [{ ...item, day, status: 'open' as const, done_at: null }]
  })
}

/** Everything there was to do on a day, also what was moved on later. */
const tasksOf = (rows: Tables, day: Day): Item[] => [
  ...(byDay(rows.items).get(day) ?? []).filter((item) => !item.parent_id && item.status !== 'dropped'),
  ...movedOn(rows, day),
]

/** The rows with everything back in its place that was moved on. Otherwise moving the rest would make a day look finished. */
function asPlanned(rows: Tables, day: Day): Tables {
  const moved = movedOn(rows, day)
  return moved.length > 0 ? { ...rows, items: new Map([...rows.items, ...moved.map((item) => [item.id, item] as const)]) } : rows
}

/** The rings of a day to show. What a check-in has moved on still counts as not done. */
export const dayRingsOf = (rows: Tables, day: Day): Ring[] => ringsOf(asPlanned(rows, day), day)

/** Another device can already have a newer version of the site. What that one wrote, this one doesn't understand. */
const isNewer = (row: Rows['days'] | undefined) => ((row?.facts?.v as number | undefined) ?? 0) > VERSION

/** The score of a day to show: the sealed one, as long as nothing of the day was changed since then. */
export function dayScoreOf(rows: Tables, day: Day): number | null {
  const row = dayRowOf(rows, day)
  const fits = row?.facts && (isNewer(row) || stampedAs(row) === stampOf(rows, day))
  return fits ? row.score : scoreOf(asPlanned(rows, day), day)
}

// ---------------------------------------------------------------------------
// The facts
// ---------------------------------------------------------------------------
/** The same text always gives the same few letters, and one letter less or more gives others. */
function short(text: string): string {
  let sum = 0x811c9dc5
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 0x01000193)
  return (sum >>> 0).toString(36)
}

/** Only what belongs to the day itself. Habits, sizes and rules can change later without changing the day. */
function stampOf(rows: Tables, day: Day): string {
  const logs = [...rows.metrics.values()]
    .flatMap((metric) => logsOn(rows, metric, day))
    .map(({ id, metric_id, value, meta }) => [id, metric_id, value, meta.from, meta.to].join())
  const tasks = tasksOf(rows, day).map(({ id, status, start_min }) => (status === 'done' ? `${id},done,${start_min}` : id))
  return short([...logs, ...tasks].toSorted(byText).concat(`${targetOn(rows, 'water_ml', day)?.value}`).join(' '))
}

const stampedAs = ({ facts }: Rows['days']) => (facts as Facts | null)?.stamp

/** A night always ends on its day and begins before that, so 23:30 and 00:30 are one hour apart. */
function nightOf(rows: Tables, day: Day): Facts['night'] {
  const { from, to } = lastLogOn(rows, 'sleep_min', day)?.meta ?? {}
  if (from === undefined || to === undefined) return undefined
  return { from: to - ((to - from + MINUTES_PER_DAY) % MINUTES_PER_DAY), to }
}

/** Something was logged or done. A plan alone says nothing about a day. */
const isKnown = (rows: Tables, day: Day) => hasLogs(rows, day) || tasksOf(rows, day).some(({ status }) => status === 'done')

/** The numbers of a day, or null when nothing is known about it. */
export function factsOf(rows: Tables, day: Day): Facts | null {
  if (!isKnown(rows, day)) return null
  const amounts = (Object.keys(METRICS) as MetricKey[]).map((key) => [key, amountOn(rows, key, day)] as const)
  const night = nightOf(rows, day)
  const tasks = tasksOf(rows, day)
  const done = tasks.filter(({ status }) => status === 'done')
  const starts = done.flatMap(({ start_min }) => (start_min === null ? [] : [lifeMinutes(rows, start_min)]))
  return {
    v: VERSION,
    stamp: stampOf(rows, day),
    logged: Object.fromEntries(amounts.filter(([, amount]) => amount !== null)),
    ...(night && { night }),
    tasks: { done: done.length, all: tasks.length, ...(starts.length > 0 && { first: Math.min(...starts) }) },
    rings: Object.fromEntries(dayRingsOf(rows, day).map(({ key, have, of }) => [key, { have, of }])),
  }
}

// ---------------------------------------------------------------------------
// Sealing
// ---------------------------------------------------------------------------

/** Keeps the score and the facts of a day, or takes the seal off when nothing is known about the day any more. */
export const sealDay: Action<{ day: Day }> = (world, { day }) => {
  const { rows } = world
  const row = dayRowOf(rows, day)
  if (day > todayOf(world) || isNewer(row)) return []
  const facts = factsOf(rows, day)
  if (!facts) return row ? set('days', row, { score: null, facts: null, sealed_at: null }) : []
  if (row && stampedAs(row) === facts.stamp) return []
  return changeDay(world, day, { score: scoreOf(asPlanned(rows, day), day), facts, sealed_at: world.now.toISOString() })
}

/** The days that are over and not sealed yet, and the sealed ones that were changed since then. The oldest comes first. */
export function daysToSeal(world: World): Day[] {
  const { rows } = world
  const today = todayOf(world)
  const seals = new Map([...rows.days.values()].filter(({ facts }) => facts).map((row) => [row.day, row]))
  const logged = [...rows.metrics.values()].flatMap((metric) => daysWith(rows, metric))
  const days = new Set([...logged, ...byDay(rows.items).keys(), ...seals.keys()])
  return [...days]
    .filter((day) => {
      const seal = seals.get(day)
      if (seal) return !isNewer(seal) && stampedAs(seal) !== stampOf(rows, day)
      return day < today && isKnown(rows, day)
    })
    .toSorted(byText)
}

/** So many at once at most, so that a long time without the planner is not one huge step. */
const MOST = 31

/** Seals what has to be sealed. Called again until it gives nothing, it has sealed everything. */
export const sealDays = (world: World): Change[] =>
  daysToSeal(world)
    .slice(0, MOST)
    .flatMap((day) => sealDay(world, { day }))
