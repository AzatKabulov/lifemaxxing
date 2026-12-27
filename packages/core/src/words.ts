import { amountOf } from './actions.ts'
import type { Tables, World } from './changes.ts'
import { isStep, profileOf, todayOf } from './day.ts'
import { reachedOn } from './habits.ts'
import type { Line } from './lines.ts'
import type { Item } from './rows.ts'
import type { Repeat } from './repeat.ts'
import { addDays, formatClock, formatDay, formatLength, monthName, weekdayName, type Day } from './time.ts'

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

const listOf = (words: readonly string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)
/** "Mon, Wed and Fri" */
export const shortDays = (weekdays: Repeat['weekdays'] = []) => listOf(weekdays.map((one) => weekdayName(one).slice(0, 3)))

/** "1st", "22nd", "13th". */
const inOrder = (n: number) => {
  const last = n > 10 && n < 14 ? 0 : n % 10
  return n + (['th', 'st', 'nd', 'rd'][last] ?? 'th')
}

/** "every Mon, Wed and Fri", "every 2 weeks on Sat", "every month on the 1st". `day`: when it begins. Not until when. */
export function repeatWords({ every, step, weekdays, date }: Repeat, day: Day): string {
  const each = step === 1 ? `every ${every}` : `every ${step} ${every}s`
  if (every === 'day') return each
  if (every === 'year') return `${each} on ${Number(day.slice(8))} ${monthName(day)}`
  // The 31st is the last day in every month, also in a shorter one.
  if (every === 'month') return `${each} on the ${date === 31 ? 'last day' : inOrder(date!)}`
  if (step > 1) return `${each} on ${shortDays(weekdays)}`
  const all = weekdays!.join('')
  return all === '1234567' ? 'every day' : all === '12345' ? 'every weekday' : `every ${shortDays(weekdays)}`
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
  if (now.due_day && now.due_day !== before.due_day) return `${now.title} is due ${dayWords(world, now.due_day)}`
  return `${now.title} ${before.sort === now.sort ? 'changed' : 'moved'}`
}
