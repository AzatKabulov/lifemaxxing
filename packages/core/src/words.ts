import { amountOf } from './actions.ts'
import type { Tables, World } from './changes.ts'
import { isStep, profileOf, todayOf } from './day.ts'
import { reachedOn } from './habits.ts'
import type { Line } from './lines.ts'
import type { Item } from './rows.ts'
import { addDays, formatClock, formatDay, formatLength, type Day } from './time.ts'

// Short words about days, times and lines, the same ones everywhere.

/** A time the way the owner reads the clock: "18:00" or "6:00 pm". */
export const clockWords = (rows: Tables, minutes: number): string => formatClock(minutes, profileOf(rows)?.clock_24h)

/** "90 min", and from two hours on "2 h 30 min". */
export const lengthWords = (minutes: number): string => (minutes < 120 ? `${minutes} min` : formatLength(minutes))

/** "today", "tomorrow", "Fri 12 Mar", and with the year when it is another one. */
export function dayWords(world: World, day: Day): string {
  const today = todayOf(world)
  if (day === today) return 'today'
  if (day === addDays(today, 1)) return 'tomorrow'
  if (day === addDays(today, -1)) return 'yesterday'
  const year = day.slice(0, 4)
  return formatDay(day, 'short') + (year === today.slice(0, 4) ? '' : ` ${year}`)
}

/** The small words under a line: "fixed, 20 min", "flexible, 12:00 to 18:00", only how long it takes, or "1 of 2 taken". */
export function lineWords(rows: Tables, { timing, length_min, window_from, window_to, habits }: Line, day: Day): string {
  const taken = habits.filter((habit) => reachedOn(rows, habit, day).done).length
  if (taken > 0 && taken < habits.length) return `${taken} of ${habits.length} taken`
  if (window_from !== null && window_to !== null) {
    return `flexible, ${clockWords(rows, window_from)} to ${clockWords(rows, window_to)}`
  }
  return [timing === 'fixed' && 'fixed', length_min !== null && lengthWords(length_min)].filter(Boolean).join(', ')
}

/** What ticking a line counts: "60 min workout" or "20 pages". Null when it counts nothing. */
export function countWords(rows: Tables, item: Item): string | null {
  const metric = item.metric_id ? rows.metrics.get(item.metric_id) : undefined
  const amount = amountOf(rows, item)
  if (!metric || !amount) return null
  return `${metric.unit === 'min' ? lengthWords(amount) : amount} ${metric.name.toLowerCase()}`
}

/** What a change did to a line, for a message: "Gym moved to 15:00". */
export function changeWords(world: World, before: Item, now: Item): string {
  if (before.day && !now.day) return `${now.title} ${isStep(world.rows, now) ? 'waits in its project' : 'is a quick task'} now`
  const isTimeNew = before.start_min !== now.start_min
  const time = isTimeNew && now.start_min !== null && clockWords(world.rows, now.start_min)
  if (now.day && now.day !== before.day) return `${now.title} moved to ${[dayWords(world, now.day), time].filter(Boolean).join(' ')}`
  if (isTimeNew) return `${now.title} moved to ${time || 'Anytime'}`
  return `${now.title} ${before.sort === now.sort ? 'changed' : 'moved'}`
}
