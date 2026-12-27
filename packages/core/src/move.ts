import { changeItem } from './actions.ts'
import type { Action, World } from './changes.ts'
import {
  clockTime,
  dayStartOf,
  EASY,
  groupOf,
  GROUPS,
  lengthOf,
  lifeMinutes,
  nowOf,
  QUARTER,
  roundDown,
  roundUp,
  todayOf,
  type Group,
} from './day.ts'
import { linesOf, type Line } from './lines.ts'
import { itemOf } from './repeat.ts'
import type { Item } from './rows.ts'
import { MINUTES_PER_DAY, type Day, type DayPart } from './time.ts'

// What it means to drop a line somewhere. The mouse and the keys both end here, so they always do the same.

/** Before another line or at the end of a group of its own day, or onto another day. */
export type Place = { group: Group; before: string | null } | { day: Day }

const NOON = 12 * 60
const EVENING = 18 * 60
const USUAL: Record<DayPart, number> = { morning: 9 * 60, afternoon: 14 * 60, evening: 19 * 60 }

/** The lines that can be seen in a group. Those that are done are folded away. */
const openLines = (world: World, day: Day, group: Group): Line[] =>
  linesOf(world.rows, day).filter((line) => line.status === 'open' && groupOf(world.rows, line) === group)

/** Its new time, and in which order the lines at that time come. `null` when it stays where it is. */
function landing(world: World, item: Item, { group, before }: Exclude<Place, { day: Day }>) {
  const day = item.day ?? todayOf(world)
  const lines = openLines(world, day, group)
  const at = before === null ? lines.length : lines.findIndex(({ id }) => id === before)
  if (at < 0 || lines[at]?.id === item.id || lines[at - 1]?.id === item.id) return null

  const start_min = group === 'anytime' ? null : clockTime(startBetween(world, day, group, item, lines[at - 1], lines[at]))
  // Habits always come first at their time, so only items get a place there.
  const same = (some: Line[]) => some.flatMap((line) => (line.item && line.id !== item.id && line.start_min === start_min ? line.item : []))
  const order = [...same(lines.slice(0, at)), item, ...same(lines.slice(at))]
  return { day, start_min, order }
}

function startBetween(world: World, day: Day, part: DayPart, item: Item, above?: Line, below?: Line): number {
  const { rows } = world
  const dayStart = dayStartOf(rows)
  const from = { morning: dayStart, afternoon: NOON, evening: EVENING }[part]
  const to = { morning: NOON, afternoon: EVENING, evening: dayStart + MINUTES_PER_DAY }[part]
  const startOf = (line: Line) => lifeMinutes(rows, line.start_min!)

  if (above) {
    const next = below ? startOf(below) : to
    const end = startOf(above) + lengthOf(above)
    const after = below ? end : roundUp(end, QUARTER)
    // Without any room it goes halfway, so that it still lies between the two.
    return after < next ? after : Math.max(startOf(above), roundDown((startOf(above) + next) / 2, EASY))
  }
  if (below) return Math.max(from, startOf(below) - lengthOf(item))

  const now = nowOf(world)
  const late = day === todayOf(world) && now > USUAL[part] && now < to
  return late ? Math.min(roundUp(now, QUARTER), to - QUARTER) : USUAL[part]
}

/** Moves a line to another place in its day, or onto another day. */
export const moveItem: Action<{ id: string; to: Place }> = (world, { id, to }) => {
  const item = itemOf(world.rows, id)
  if (!item) return []
  if ('day' in to) return changeItem(world, { id, day: to.day })
  const place = landing(world, item, to)
  if (!place) return []
  const { day, start_min, order } = place
  const timing = start_min === null ? { timing: 'anytime' as const } : {}
  // Lines at the same time, and lines without one, are numbered again. So they never run out of numbers in between.
  const numbers = order.length > 1 ? order : []
  return [
    ...changeItem(world, { id, day, start_min, ...timing, ...(numbers.length > 0 && { sort: numbers.indexOf(item) + 1 }) }),
    ...numbers.flatMap((line, i) => (line === item ? [] : changeItem(world, { id: line.id, sort: i + 1 }))),
  ]
}

/** The time a line would get there, to show it before it is dropped. */
export function startAt(world: World, id: string, to: Place): number | null {
  const item = itemOf(world.rows, id)
  if (!item) return null
  const place = 'day' in to ? null : landing(world, item, to)
  return place ? place.start_min : item.start_min
}

/** One place up or down, for the keys. At the end of a group it goes on in the next one. */
export function placeBeside(world: World, id: string, by: 1 | -1): Place | null {
  const item = itemOf(world.rows, id)
  if (!item?.day) return null
  const group = groupOf(world.rows, item)
  const lines = openLines(world, item.day, group)
  const at = lines.findIndex((line) => line.id === id)
  if (at < 0) return null
  if (lines[at + by]) return { group, before: lines[by === 1 ? at + 2 : at - 1]?.id ?? null }
  const next = GROUPS[GROUPS.indexOf(group) + by]
  return next ? { group: next, before: by === 1 ? (openLines(world, item.day, next)[0]?.id ?? null) : null } : null
}
