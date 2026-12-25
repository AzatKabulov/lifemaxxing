import type { Tables, World } from './changes.ts'
import type { Item, Profile } from './rows.ts'
import { clockOrder, DAY_START, lifeDay, MINUTES_PER_DAY, minutesOfDay, partOfDay, type Day, type DayPart } from './time.ts'

// Reading a day: which lines it has, in which order, and what comes next. Nothing here changes anything.

export const profileOf = (rows: Tables): Profile | undefined => rows.profiles.values().next().value

export const dayStartOf = (rows: Tables): number => profileOf(rows)?.day_start ?? DAY_START

/** The life day it is right now. */
export const todayOf = (world: World): Day => lifeDay(world.now, world.timezone, dayStartOf(world.rows))

/**
 * Minutes that keep counting after midnight: with a day that starts at 04:00, half past midnight is 24:30.
 * So everything inside one life day can be compared and added up.
 */
export const lifeMinutes = (rows: Tables, minutes: number): number =>
  clockOrder(minutes, dayStartOf(rows)) + dayStartOf(rows)

/** Back from `lifeMinutes` to a time on the clock. */
export const clockTime = (life: number): number => life % MINUTES_PER_DAY

/** The time right now, counted like `lifeMinutes`. */
export const nowOf = (world: World): number => lifeMinutes(world.rows, minutesOfDay(world.now, world.timezone))

/** A line without a length takes half an hour. */
const SHORT = 30
export const lengthOf = (item: Pick<Item, 'length_min'>): number => item.length_min ?? SHORT

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------
export type Group = DayPart | 'anytime'

/** In the order in which they are read, and in which the arrow keys go through them. */
export const GROUPS: readonly Group[] = ['morning', 'anytime', 'afternoon', 'evening']

export const groupOf = (rows: Tables, item: Pick<Item, 'start_min'>): Group =>
  item.start_min === null ? 'anytime' : partOfDay(item.start_min, dayStartOf(rows))

export const byText = (a: string, b: string): number => Number(a > b) - Number(a < b)

type Placed = Pick<Item, 'id' | 'sort' | 'created_at'>
/** In the order of the owner. When two have the same place, every device still comes to the same order. */
export const byPlace = (a: Placed, b: Placed): number => a.sort - b.sort || byText(a.created_at, b.created_at) || byText(a.id, b.id)

const isThere = (item: Item) => !item.deleted_at && !item.parent_id && item.status !== 'dropped'

/** Everything on the list of a day in reading order, done or not. */
export function linesOf(rows: Tables, day: Day): Item[] {
  const place = (item: Item) => [
    GROUPS.indexOf(groupOf(rows, item)),
    item.start_min === null ? 0 : lifeMinutes(rows, item.start_min),
  ] as const
  return [...rows.items.values()]
    .filter((item) => item.day === day && isThere(item))
    .map((item) => ({ item, place: place(item) }))
    .toSorted((a, b) => a.place[0] - b.place[0] || a.place[1] - b.place[1] || byPlace(a.item, b.item))
    .map(({ item }) => item)
}

/** Its project shows it. When that was removed, it is a task like any other. */
export const isStep = (rows: Tables, { project_id }: Item): boolean =>
  project_id !== null && !rows.projects.get(project_id)?.deleted_at

/** Small things without a day: open, not part of a project, and not put off until later. */
export const quickTasksOf = (rows: Tables, today: Day): Item[] =>
  [...rows.items.values()]
    .filter((item) => item.day === null && item.status === 'open' && !isStep(rows, item) && isThere(item))
    .filter((item) => !item.snoozed_until || item.snoozed_until <= today)
    .toSorted(byPlace)

// ---------------------------------------------------------------------------
// Next up
// ---------------------------------------------------------------------------
export type NextUp = { is: 'now' | 'next' | 'anytime' | 'missed'; item: Item } | { is: 'done' | 'empty'; item: null }

/** What to do now: what is running, else what comes next, else what has no time, else the latest that was missed. */
export function nextUp(world: World): NextUp {
  const { rows } = world
  const lines = linesOf(rows, todayOf(world))
  const open = lines.filter((line) => line.status === 'open')
  if (open.length === 0) return { is: lines.length > 0 ? 'done' : 'empty', item: null }

  const now = nowOf(world)
  const timed = open
    .filter((line) => line.start_min !== null)
    .map((item) => ({ item, from: lifeMinutes(rows, item.start_min!) }))
  const running = timed.findLast(({ item, from }) => from <= now && now < from + lengthOf(item))
  if (running) return { is: 'now', item: running.item }
  const next = timed.find(({ from }) => from > now)
  if (next) return { is: 'next', item: next.item }
  const anytime = open.find((line) => line.start_min === null)
  return anytime ? { is: 'anytime', item: anytime } : { is: 'missed', item: timed.at(-1)!.item }
}

// ---------------------------------------------------------------------------
// Finding a time
// ---------------------------------------------------------------------------
export interface Window {
  window_from: number
  window_to: number
}

/** Between which times a flexible item may lie. A window always runs forward, whichever way round it was given. */
export function windowOf(rows: Tables, { window_from, window_to }: Pick<Item, keyof Window>): Window | null {
  if (window_from === null || window_to === null || window_from === window_to) return null
  const forward = lifeMinutes(rows, window_from) < lifeMinutes(rows, window_to)
  return forward ? { window_from, window_to } : { window_from: window_to, window_to: window_from }
}

/** From the first to the last start with which an item lies in its window. A longer one only has to begin there. */
function startsIn(rows: Tables, item: Pick<Item, 'length_min'>, { window_from, window_to }: Window): [first: number, last: number] {
  const [from, to] = [lifeMinutes(rows, window_from), lifeMinutes(rows, window_to)]
  const last = to - lengthOf(item)
  return [from, last >= from ? last : Math.max(from, to - QUARTER)]
}

export function isInside(rows: Tables, item: Pick<Item, 'start_min' | 'length_min'>, window: Window): boolean {
  const [first, last] = startsIn(rows, item, window)
  const start = item.start_min === null ? -1 : lifeMinutes(rows, item.start_min)
  return first <= start && start <= last
}

/** Planned times are easy to read: whole quarters of an hour, or at least steps of five minutes. */
export const QUARTER = 15
export const EASY = 5
export const roundUp = (minutes: number, step: number): number => Math.ceil(minutes / step) * step
export const roundDown = (minutes: number, step: number): number => Math.floor(minutes / step) * step

/** The first time in the window at which nothing else is planned. Today it is never in the past. */
export function freeStart(world: World, day: Day, item: Pick<Item, 'id' | 'length_min'>, window: Window): number {
  const { rows } = world
  const [first, last] = startsIn(rows, item, window)
  const now = nowOf(world)
  const late = day === todayOf(world) && now > first && now < lifeMinutes(rows, window.window_to)
  const earliest = late ? Math.min(roundUp(now, QUARTER), last) : first

  let start = earliest
  for (const line of linesOf(rows, day)) {
    if (line.id === item.id || line.status !== 'open' || line.start_min === null) continue
    const from = lifeMinutes(rows, line.start_min)
    if (from >= start + lengthOf(item)) break
    start = Math.max(start, roundUp(from + lengthOf(line), EASY))
  }
  return clockTime(start <= last ? start : earliest)
}
