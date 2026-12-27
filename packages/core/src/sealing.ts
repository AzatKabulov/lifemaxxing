import { set, type Action, type Change, type Tables, type World } from './changes.ts'
import { byText, lifeMinutes, todayOf } from './day.ts'
import { byDay, changeDay, dayRowOf, type CheckIn } from './days.ts'
import { feelingOf, type Feeling } from './feelings.ts'
import { amountOn, daysWith, hasLogs, lastLogOn, logsOn, targetOn } from './logged.ts'
import { itemsOfDay } from './repeat.ts'
import { ringsOf, scoreOf, type Ring } from './rings.ts'
import type { Item, Rows } from './rows.ts'
import { METRICS, type MetricKey } from './start.ts'
import { MINUTES_PER_DAY, type Day } from './time.ts'

// Every day that is over is kept as a few numbers. The year view and the patterns read them, so they don't have to go
// through all logs again, and a new habit or a later version of the rules can't change what an old day was.

const VERSION = 1

type Feelings = Feeling['metric']

/** The numbers of one day. What is missing was not logged: that is unknown, and not zero. */
export type Facts = {
  readonly v: typeof VERSION
  /**
   * A short sum of everything the day was made of, and the score it got: "1q3fz0k-55". When it is different, something
   * of the day was changed. With the score in it, a score and facts of two different seals never pass as one.
   */
  readonly stamp: string
  /** What was logged, by the key of its metric. */
  readonly logged: { readonly [Key in Exclude<MetricKey, Feelings>]?: number }
  /** Mood and energy, 1 to 5. The patterns need to know how a day began, and not only how it ended. */
  readonly felt: { readonly [Key in `${CheckIn}_${Feelings}`]?: number }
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

/** On the list of that day, but not any more: a check-in has moved it on or dropped it. Moved things leave a note. */
function goneFrom(rows: Tables, day: Day): { moved: Item[]; dropped: Item[] } {
  const moved = (byDay(rows.item_days).get(day) ?? []).flatMap(({ item_id, status }) => {
    const item = rows.items.get(item_id)
    // Later it can be done, removed or dropped somewhere else. This day has planned it all the same.
    return status === 'skipped' && item && item.day !== day && !item.repeat ? [item] : []
  })
  return { moved, dropped: (byDay(rows.items).get(day) ?? []).filter((item) => item.status === 'dropped' && !item.parent_id) }
}

/** The same things the way they were: open, and on this day. */
const goneOpen = (rows: Tables, day: Day): Item[] => {
  const { moved, dropped } = goneFrom(rows, day)
  return [...moved, ...dropped].map((item) => Object.assign({}, item, { day, status: 'open', done_at: null, deleted_at: null }))
}

/** For the words below a list: "2 moved on, 1 dropped". */
export function movedOnFrom(rows: Tables, day: Day): { moved: number; dropped: number } {
  const { moved, dropped } = goneFrom(rows, day)
  return { moved: moved.length, dropped: dropped.length }
}

/** Everything there was to do on a day. */
const tasksOf = (rows: Tables, day: Day): Item[] => [
  ...itemsOfDay(rows, day).filter((item) => !item.parent_id && item.status !== 'dropped'),
  ...goneOpen(rows, day),
]

/** The rows with everything back in its place. Otherwise moving the rest on would make a day look finished. */
function asPlanned(rows: Tables, day: Day): Tables {
  const gone = goneOpen(rows, day)
  return gone.length > 0 ? { ...rows, items: new Map([...rows.items, ...gone.map((item) => [item.id, item] as const)]) } : rows
}

const plannedScoreOf = (rows: Tables, day: Day): number | null => scoreOf(asPlanned(rows, day), day)

/** The rings of a day to show. What a check-in has moved on still counts as not done. */
export const dayRingsOf = (rows: Tables, day: Day): Ring[] => ringsOf(asPlanned(rows, day), day)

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

const stampFor = (rows: Tables, day: Day, score: number | null) => `${stampOf(rows, day)}-${score}`
const stampedAs = ({ facts }: Rows['days']) => (facts as Facts | null)?.stamp

/** A night always ends on its day and begins before that, so 23:30 and 00:30 are one hour apart. */
function nightOf(rows: Tables, day: Day): Facts['night'] {
  const { from, to } = lastLogOn(rows, 'sleep_min', day)?.meta ?? {}
  if (from === undefined || to === undefined) return undefined
  return { from: to - ((to - from + MINUTES_PER_DAY) % MINUTES_PER_DAY), to }
}

const COUNTED = (Object.keys(METRICS) as MetricKey[]).filter((key) => key !== 'mood' && key !== 'energy')
const ASKED = (['morning', 'evening'] as const).flatMap((which) => (['mood', 'energy'] as const).map((metric) => [which, metric] as const))

/** Without the ones that are not known. */
const known = (pairs: (string | number | null)[][]) => Object.fromEntries(pairs.filter(([, value]) => value !== null))

/** Something was logged or done. A plan alone says nothing about a day. */
const isKnown = (rows: Tables, day: Day) => hasLogs(rows, day) || tasksOf(rows, day).some(({ status }) => status === 'done')

/** The numbers of a day, or null when nothing is known about it. */
export function factsOf(rows: Tables, day: Day): Facts | null {
  if (!isKnown(rows, day)) return null
  const amounts = COUNTED.map((key) => [key, amountOn(rows, key, day)])
  const felt = ASKED.map(([which, metric]) => [`${which}_${metric}`, feelingOf(rows, { which, metric, day })])
  const night = nightOf(rows, day)
  const tasks = tasksOf(rows, day)
  const done = tasks.filter(({ status }) => status === 'done')
  const starts = done.flatMap(({ start_min }) => (start_min === null ? [] : [lifeMinutes(rows, start_min)]))
  return {
    v: VERSION,
    stamp: stampFor(rows, day, plannedScoreOf(rows, day)),
    logged: known(amounts),
    felt: known(felt),
    ...(night && { night }),
    tasks: { done: done.length, all: tasks.length, ...(starts.length > 0 && { first: Math.min(...starts) }) },
    rings: Object.fromEntries(dayRingsOf(rows, day).map(({ key, have, of }) => [key, { have, of }])),
  }
}

// ---------------------------------------------------------------------------
// Sealing
// ---------------------------------------------------------------------------

/** Another device can already have a newer version of the site. What that one wrote, this one doesn't understand. */
const isNewer = (row: Rows['days'] | undefined) => ((row?.facts?.v as number | undefined) ?? 0) > VERSION

/**
 * Sealed, and nothing of the day was changed since then. It only looks at what is saved, never at the clock or the
 * place of now: after a flight or with another start of the day, every old day would want a new seal.
 */
const fits = (rows: Tables, row: Rows['days']): boolean =>
  isNewer(row) || (row.sealed_at !== null && stampedAs(row) === stampFor(rows, row.day, row.score))

/** The score of a day to show. An old day has the one of its seal, as long as that is right. */
export function dayScoreOf(world: World, day: Day): number | null {
  const { rows } = world
  const row = dayRowOf(rows, day)
  return row?.facts && day < todayOf(world) && fits(rows, row) ? row.score : plannedScoreOf(rows, day)
}

/**
 * Keeps the score and the facts of a day, or takes the seal off when nothing is known about the day any more.
 * A day that is closed in the evening isn't over yet, so it gets no `sealed_at`, and is sealed once more later.
 */
export const sealDay: Action<{ day: Day }> = (world, { day }) => {
  const { rows } = world
  const today = todayOf(world)
  const row = dayRowOf(rows, day)
  if (day > today || (row?.facts && fits(rows, row))) return []
  const facts = factsOf(rows, day)
  if (!facts) return row ? set('days', row, { score: null, facts: null, sealed_at: null }) : []
  return changeDay(world, day, { score: plannedScoreOf(rows, day), facts, sealed_at: day < today ? world.now.toISOString() : null })
}

/** The days that are over and have no seal, or one that is not right any more. The oldest comes first. */
export function daysToSeal(world: World): Day[] {
  const { rows } = world
  const today = todayOf(world)
  const seals = new Map([...rows.days.values()].filter(({ facts }) => facts).map((row) => [row.day, row]))
  const logged = [...rows.metrics.values()].flatMap((metric) => daysWith(rows, metric))
  return [...new Set([...logged, ...byDay(rows.items).keys(), ...seals.keys()])]
    .filter((day) => {
      const seal = seals.get(day)
      return day < today && (seal ? !fits(rows, seal) : isKnown(rows, day))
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
