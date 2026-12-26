import type { Tables, World } from './changes.ts'
import type { Item, Profile } from './rows.ts'
import { clockOrder, DAY_START, lifeDay, MINUTES_PER_DAY, minutesOfDay, partOfDay, type Day, type DayPart } from './time.ts'

// The day it is, its parts, and windows of time. Nothing here changes anything.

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

/** A line without a length takes half an hour, and a habit five minutes. */
const SHORT = 30
const TICK = 5
export const lengthOf = ({ length_min, habits = [] }: { length_min: number | null; habits?: readonly unknown[] }): number =>
  length_min ?? (habits.length > 0 ? TICK : SHORT)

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

/** Not removed, not dropped, and not a small step of something else. */
export const isThere = (item: Item): boolean => !item.deleted_at && !item.parent_id && item.status !== 'dropped'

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
export function startsIn(rows: Tables, item: Pick<Item, 'length_min'>, { window_from, window_to }: Window): [first: number, last: number] {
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
