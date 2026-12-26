import type { ItemFields } from './actions.ts'
import type { World } from './changes.ts'
import { dayStartOf, EASY, lengthOf, nowOf, QUARTER, todayOf } from './day.ts'
import { freeStart } from './lines.ts'
import type { Item, Timing } from './rows.ts'
import { MINUTES_PER_DAY, partOfDay } from './time.ts'
import { PARTS } from './when.ts'

// What the sheet to change a line needs to know.

/** What a line needs for another timing: a window, or a time. It keeps its time, and without one it gets the next that is free. */
export function otherTiming(world: World, item: Item, timing: Timing): ItemFields {
  if (timing === 'anytime') return { timing }
  const start = dayStartOf(world.rows)
  const day = item.day ?? todayOf(world)
  const from = item.start_min ?? (day === todayOf(world) ? nowOf(world) : start)
  const window = PARTS[partOfDay(from, start)]
  if (timing === 'flexible') return { timing, ...window }
  return { timing, start_min: item.start_min ?? freeStart(world, day, item, window) }
}

/** The next value in steps of `size`, up or down. */
const further = (value: number, by: 1 | -1, size: number) => (by === 1 ? Math.floor(value / size) + 1 : Math.ceil(value / size) - 1) * size

/** A quarter of an hour earlier or later. Midnight is not the end. */
export const stepClock = (value: number | null, by: 1 | -1): number =>
  value === null ? 9 * 60 : (further(value, by, QUARTER) + MINUTES_PER_DAY) % MINUTES_PER_DAY

/** A bit shorter or longer. */
export function stepLength(value: number | null, by: 1 | -1): number {
  if (value === null) return lengthOf({ length_min: null })
  const isShort = by === 1 ? value < QUARTER : value <= QUARTER
  return Math.min(MINUTES_PER_DAY, Math.max(EASY, further(value, by, isShort ? EASY : QUARTER)))
}
