/**
 * Days and times.
 *
 * A `Day` is text like "2027-03-10". It is a date on the calendar, never a moment.
 * A time of day is a number of minutes since midnight, 0 to 1439.
 * A life day starts at 04:00, so 01:30 at night still belongs to the day before.
 */
export type Day = string

/** 1 is Monday, 7 is Sunday. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

export type DayPart = 'morning' | 'afternoon' | 'evening'

export const DAY_START = 4 * 60
export const MINUTES_PER_DAY = 24 * 60
const MS_PER_MINUTE = 60_000
const MS_PER_DAY = 86_400_000

const pad = (n: number) => String(n).padStart(2, '0')

const toUtc = (day: Day) => Date.parse(`${day}T00:00:00Z`)
const fromUtc = (ms: number): Day => new Date(ms).toISOString().slice(0, 10)

export function isDay(value: string): value is Day {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const ms = toUtc(value)
  return !Number.isNaN(ms) && fromUtc(ms) === value
}

export function addDays(day: Day, count: number): Day {
  return fromUtc(toUtc(day) + count * MS_PER_DAY)
}

/** How many days `to` lies after `from`. Negative when it lies before. */
export function daysBetween(from: Day, to: Day): number {
  return Math.round((toUtc(to) - toUtc(from)) / MS_PER_DAY)
}

export function weekdayOf(day: Day): Weekday {
  return (new Date(toUtc(day)).getUTCDay() || 7) as Weekday
}

/** The seven days of the week that `day` is in. */
export function weekOf(day: Day, weekStart: Weekday = 1): Day[] {
  const first = addDays(day, -((weekdayOf(day) - weekStart + 7) % 7))
  return Array.from({ length: 7 }, (_, i) => addDays(first, i))
}

const clocks = new Map<string, Intl.DateTimeFormat>()

function wallClock(at: Date, timezone: string): { day: Day; minutes: number } {
  let clock = clocks.get(timezone)
  if (!clock) {
    clock = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    clocks.set(timezone, clock)
  }
  const part = { year: '', month: '', day: '', hour: '', minute: '' } as Record<string, string>
  for (const { type, value } of clock.formatToParts(at)) part[type] = value
  return {
    day: `${part.year}-${part.month}-${part.day}`,
    minutes: Number(part.hour) * 60 + Number(part.minute),
  }
}

/** The life day a moment belongs to, on the wall clock of `timezone`. */
export function lifeDay(at: Date, timezone: string, dayStart: number = DAY_START): Day {
  const { day, minutes } = wallClock(at, timezone)
  return minutes < dayStart ? addDays(day, -1) : day
}

/** Minutes since midnight on the wall clock of `timezone`. */
export function minutesOfDay(at: Date, timezone: string): number {
  return wallClock(at, timezone).minutes
}

/**
 * The moment of a time on a life day: 01:30 lies on the next date. A time that is skipped when the clocks jump
 * moves on by that hour, and a time that comes twice means the first one.
 */
export function momentOf(day: Day, minutes: number, timezone: string, dayStart: number = DAY_START): Date {
  const wanted = toUtc(minutes < dayStart ? addDays(day, 1) : day) + minutes * MS_PER_MINUTE
  const clockAt = (ms: number) => {
    const clock = wallClock(new Date(ms), timezone)
    return toUtc(clock.day) + clock.minutes * MS_PER_MINUTE
  }
  // How far this timezone is away from UTC can differ between the day before and the day after.
  const [before, after] = [wanted - MS_PER_DAY, wanted + MS_PER_DAY].map((near) => wanted - (clockAt(near) - near)) as [number, number]
  return new Date(clockAt(before) !== wanted && clockAt(after) === wanted ? after : before)
}

/** Sorts times inside one life day: 04:00 comes first, 01:00 at night comes near the end. */
export function clockOrder(minutes: number, dayStart: number = DAY_START): number {
  return (minutes - dayStart + MINUTES_PER_DAY) % MINUTES_PER_DAY
}

export function partOfDay(minutes: number, dayStart: number = DAY_START): DayPart {
  if (minutes < dayStart || minutes >= 18 * 60) return 'evening'
  return minutes < 12 * 60 ? 'morning' : 'afternoon'
}

export function formatClock(minutes: number, use24h = true): string {
  const h = Math.floor(minutes / 60) % 24
  const m = pad(minutes % 60)
  if (use24h) return `${pad(h)}:${m}`
  return `${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`
}

export function formatLength(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export const weekdayName = (weekday: Weekday): string => WEEKDAYS[weekday - 1]!

/** "Friday, 10 September" or "Fri 10 Sep". */
export function formatDay(day: Day, style: 'long' | 'short' = 'long'): string {
  const weekday = weekdayName(weekdayOf(day))
  const month = MONTHS[Number(day.slice(5, 7)) - 1]!
  const date = Number(day.slice(8, 10))
  return style === 'long' ? `${weekday}, ${date} ${month}` : `${weekday.slice(0, 3)} ${date} ${month.slice(0, 3)}`
}

export const greeting = (minutes: number, dayStart: number = DAY_START): string => `Good ${partOfDay(minutes, dayStart)}`
