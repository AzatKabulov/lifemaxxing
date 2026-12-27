import type { Tables, World } from './changes.ts'
import {
  byPlace,
  clockTime,
  EASY,
  groupOf,
  GROUPS,
  isThere,
  lengthOf,
  lifeMinutes,
  nowOf,
  QUARTER,
  roundUp,
  startsIn,
  todayOf,
  type Window,
} from './day.ts'
import { habitDay, habitOfItem, habitsOf, ruleOn, type Habit } from './habits.ts'
import { itemsOfDay } from './repeat.ts'
import type { Item } from './rows.ts'
import type { Day } from './time.ts'
import { isAbout } from './titles.ts'

// The lines of a day: something to do, one day of what repeats, or habits with a time. Which there are, in which order, and what comes next.

export interface Line extends Pick<Item, 'title' | 'start_min' | 'length_min' | 'timing' | 'window_from' | 'window_to' | 'status'> {
  /** The one of the item, or of the first habit. */
  id: string
  /** What stands behind it: something to do ... */
  item: Item | null
  /** ... or habits. Several only for supplements at the same time. */
  habits: readonly Habit[]
}

export const itemLine = (item: Item): Line => {
  const { id, title, start_min, length_min, timing, window_from, window_to, status } = item
  return { id, title, start_min, length_min, timing, window_from, window_to, status, item, habits: [] }
}

const habitLine = (rows: Tables, habits: readonly [Habit, ...Habit[]], day: Day): Line => ({
  id: habits[0].id,
  title: habits.map(({ name }) => name).join(', '),
  start_min: habits[0].at_min,
  length_min: null,
  timing: 'fixed',
  window_from: null,
  window_to: null,
  status: habits.every((habit) => habitDay(rows, habit, day).done) ? 'done' : 'open',
  item: null,
  habits,
})

/**
 * Is this line the habit of that day? Either it belongs to it, or it has its name and counts the same: then "Meditate,
 * 10 min" fills the habit "Meditate" too, and nobody wants to see it twice.
 */
export function standsFor(rows: Tables, item: Item, habit: Habit): boolean {
  if (habitOfItem(rows, item) === habit) return true
  return item.day !== null && item.metric_id === ruleOn(habit, item.day).metric_id && isAbout(item.title, habit.name)
}

/** Habits with a time, on the days when they are due. Times a week have no time. A line with its name stands for it. */
function habitLines(rows: Tables, day: Day, items: readonly Item[]): Line[] {
  const timed = habitsOf(rows, day).filter((habit) => {
    if (habit.at_min === null || items.some((item) => standsFor(rows, item, habit))) return false
    const { due, week } = habitDay(rows, habit, day)
    return due && week === null
  })
  const together = Map.groupBy(timed, ({ id, card, at_min }) => (card === 'supplements' ? at_min : id))
  return [...together.values()].map((habits) => habitLine(rows, habits as [Habit, ...Habit[]], day))
}

/** Everything on the list of a day in reading order, done or not. At the same time, habits come first. */
export function linesOf(rows: Tables, day: Day): Line[] {
  const items = itemsOfDay(rows, day).filter(isThere).toSorted(byPlace)
  const part = (line: Line) => GROUPS.indexOf(groupOf(rows, line))
  const start = (line: Line) => (line.start_min === null ? 0 : lifeMinutes(rows, line.start_min))
  return [...habitLines(rows, day, items), ...items.map(itemLine)]
    .map((line) => ({ line, part: part(line), start: start(line) }))
    .toSorted((a, b) => a.part - b.part || a.start - b.start)
    .map(({ line }) => line)
}

/** Only what there is to do on a day, in the same order. Without the lines of habits. */
export const itemsOn = (rows: Tables, day: Day): Item[] => linesOf(rows, day).flatMap(({ item }) => item ?? [])

// ---------------------------------------------------------------------------
// Next up
// ---------------------------------------------------------------------------
export type NextUp = { is: 'now' | 'next' | 'anytime' | 'missed'; line: Line } | { is: 'done' | 'empty'; line: null }

/** What to do now: what is running, else what comes next, else what has no time, else the latest that was missed. */
export function nextUp(world: World): NextUp {
  const { rows } = world
  const lines = linesOf(rows, todayOf(world))
  const open = lines.filter((line) => line.status === 'open')
  if (open.length === 0) return { is: lines.length > 0 ? 'done' : 'empty', line: null }

  const now = nowOf(world)
  const timed = open
    .filter((line) => line.start_min !== null)
    .map((line) => ({ line, from: lifeMinutes(rows, line.start_min!) }))
  const running = timed.findLast(({ line, from }) => from <= now && now < from + lengthOf(line))
  if (running) return { is: 'now', line: running.line }
  const next = timed.find(({ from }) => from > now)
  if (next) return { is: 'next', line: next.line }
  const anytime = open.find((line) => line.start_min === null)
  return anytime ? { is: 'anytime', line: anytime } : { is: 'missed', line: timed.at(-1)!.line }
}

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
