import type { Tables } from './changes.ts'
import { byPlace, profileOf } from './day.ts'
import { amountOn, daysWith, targetOn, tidySum } from './logged.ts'
import type { Item, Metric, Rows } from './rows.ts'
import { METRICS, type MetricKey } from './start.ts'
import { addDays, daysBetween, weekdayOf, type Day } from './time.ts'

// Reading habits: when one is due, when it is done, and how long that has been going on. All of it is worked out
// from the logs every time. Nothing here changes anything.

export type Habit = Rows['habits']

/** The habits that live on that day: begun, not ended, not hidden. In the order of the owner. */
export const habitsOf = (rows: Tables, day: Day): Habit[] =>
  [...rows.habits.values()].filter((habit) => livesOn(habit, day)).toSorted(byPlace)

/** `end_day` is the first day it no longer counts. */
export const livesOn = (habit: Habit, day: Day): boolean =>
  !habit.deleted_at && habit.start_day <= day && (habit.end_day === null || day < habit.end_day)

// ---------------------------------------------------------------------------
// The rule of a habit
// ---------------------------------------------------------------------------
/** What a habit counts, and when it is due. */
export type Rule = Pick<Habit, 'metric_id' | 'weekdays' | 'times_per_week'>

export interface PastRule extends Rule {
  /** The first day it no longer counts, like `end_day`. */
  readonly until: Day
}

/**
 * The rules a habit had before, the oldest first. A new rule begins on the day that was open when it was changed, and
 * the days before keep the one they had. It is the same as with goals: something new never breaks an old streak.
 * They lie in `look`, because the table has no other place for them.
 */
export const pastRulesOf = ({ look }: Pick<Habit, 'look'>): readonly PastRule[] =>
  Array.isArray(look.past) ? (look.past as PastRule[]) : []

/** The rule that counts on that day. */
export const ruleOn = (habit: Habit, day: Day): Rule => pastRulesOf(habit).find(({ until }) => day < until) ?? habit

/** What it counts now. `null`: it has a tick of its own. */
export function countsOf(rows: Tables, habit: Pick<Habit, 'metric_id'>): MetricKey | null {
  const key = rows.metrics.get(habit.metric_id)?.key ?? ''
  return key in METRICS ? (key as MetricKey) : null
}

// ---------------------------------------------------------------------------
// A habit and a line with its name are one thing
// ---------------------------------------------------------------------------
/** Only a habit with a tick of its own belongs to lines. For the others the metric already does it. */
const isTicked = (rows: Tables, { kind }: Habit, { metric_id }: Rule): boolean =>
  kind === 'build' && rows.metrics.get(metric_id)?.adds === 'check'

/** The habit that is ticked together with something to do, on its day. */
export function habitOfItem(rows: Tables, { habit_id, day }: Pick<Item, 'habit_id' | 'day'>): Habit | null {
  const habit = habit_id === null ? undefined : rows.habits.get(habit_id)
  return habit && day !== null && livesOn(habit, day) && isTicked(rows, habit, ruleOn(habit, day)) ? habit : null
}

/** All that a line of this day can belong to. */
export const habitsForLines = (rows: Tables, day: Day): Habit[] =>
  habitsOf(rows, day).filter((habit) => isTicked(rows, habit, ruleOn(habit, day)))

/** New lines can belong to it: it has not ended, and it has a tick of its own now. */
export const takesLines = (rows: Tables, habit: Habit | undefined): habit is Habit =>
  habit !== undefined && !habit.deleted_at && habit.end_day === null && isTicked(rows, habit, habit)

// ---------------------------------------------------------------------------
// One day
// ---------------------------------------------------------------------------
interface Reached {
  metric: Metric | undefined
  have: number
  of: number
  done: boolean
}

/** How far a habit got on a day. Without a goal, anything that is logged is enough. */
export function reachedOn(rows: Tables, habit: Habit, day: Day): Reached {
  const metric = rows.metrics.get(ruleOn(habit, day).metric_id)
  if (!metric) return { metric, have: 0, of: 1, done: false }
  const goal = metric.adds === 'check' ? 1 : (targetOn(rows, metric, day)?.value ?? 1)
  const [have, of] = [amountOn(rows, metric, day) ?? 0, tidySum(goal) || 1]
  return { metric, have, of, done: have >= of }
}

/** With times a week there are no weekdays, so any day will do. */
const isDue = ({ weekdays }: Rule, day: Day) =>
  weekdays === null || weekdays.includes(weekdayOf(day))

/** The first day of a week is 0, the last one 6. */
const placeInWeek = (rows: Tables, day: Day): number => (weekdayOf(day) - (profileOf(rows)?.week_start ?? 1) + 7) % 7

const before = new Map<Day, Day>()
/** Every habit goes back over the same days, and working out a date is slow. So each one is worked out once. */
function dayBefore(day: Day): Day {
  const found = before.get(day) ?? addDays(day, -1)
  before.set(day, found)
  return found
}

/** On how many days it was done in the week of this day, up to this day. */
function doneInWeek(rows: Tables, habit: Habit, day: Day): number {
  let count = 0
  let at = day
  for (let left = placeInWeek(rows, day); left >= 0 && at >= habit.start_day; left--) {
    if (reachedOn(rows, habit, at).done) count += 1
    at = dayBefore(at)
  }
  return count
}

/** Everything a card or a line has to know about a build habit on a day. */
export interface HabitDay {
  habit: Habit
  /** `false`: not on this weekday. With times a week it is always true. */
  due: boolean
  /** It is in the ring of that day. */
  counts: boolean
  done: boolean
  /** "12 of 20 pages". For a tick of its own 0 or 1 of 1, without a unit. */
  have: number
  of: number
  unit: string
  /** "1 of 3 this week". Only with times a week. */
  week: { have: number; of: number } | null
  /** Days in a row, or weeks with times a week. */
  streak: number
  /** It has a tick of its own. */
  own: boolean
  /** `false` for sleep and steps: a tick would have to make up a number, so the click goes to their card. */
  canTick: boolean
}

type Quick = Omit<HabitDay, 'streak'>

/** The same without the streak, because the ring doesn't need it and it looks at many days. */
export function habitDay(rows: Tables, habit: Habit, day: Day): Quick {
  const rule = ruleOn(habit, day)
  const { metric, have, of, done } = reachedOn(rows, habit, day)
  const due = isDue(rule, day)
  const week = rule.times_per_week === null ? null : { have: doneInWeek(rows, habit, day), of: rule.times_per_week }
  // With times a week it is in the ring when it was done, or when there are no spare days left.
  const daysLeft = 7 - placeInWeek(rows, day)
  const counts = habit.kind === 'build' && (week ? done || week.of - week.have >= daysLeft : due)
  return {
    habit,
    due,
    counts,
    done,
    have,
    of,
    unit: metric?.unit ?? '',
    week,
    own: metric?.adds === 'check',
    canTick: metric !== undefined && metric.adds !== 'last',
  }
}

export const habitOn = (rows: Tables, habit: Habit, day: Day, today: Day): HabitDay => ({
  ...habitDay(rows, habit, day),
  streak: ruleOn(habit, day).times_per_week === null ? daysInARow(rows, habit, day, today) : weeksInARow(rows, habit, day, today),
})

// ---------------------------------------------------------------------------
// Streaks
// ---------------------------------------------------------------------------
/** Due days in a row that were done, up to this day. A day that isn't over yet can't break it. */
function daysInARow(rows: Tables, habit: Habit, day: Day, today: Day): number {
  let streak = 0
  for (let at = day; at >= habit.start_day; at = dayBefore(at)) {
    const rule = ruleOn(habit, at)
    if (rule.times_per_week !== null) break
    if (!isDue(rule, at)) continue
    if (reachedOn(rows, habit, at).done) streak += 1
    else if (at < today) break
  }
  return streak
}

/** The same with weeks. The week of this day counts as soon as it has enough, and only breaks it when it is over. */
function weeksInARow(rows: Tables, habit: Habit, day: Day, today: Day): number {
  let streak = 0
  let at = day
  while (at >= habit.start_day) {
    const place = placeInWeek(rows, at)
    const times = ruleOn(habit, at).times_per_week
    if (times === null) break
    if (doneInWeek(rows, habit, at) >= times) streak += 1
    else if (place === 6 && at < today) break
    at = addDays(at, -place - 1)
  }
  return streak
}

// ---------------------------------------------------------------------------
// Quitting
// ---------------------------------------------------------------------------
const FIRST_MARKS = [1, 3, 7, 14, 30, 60, 90, 180, 365]
const SHOWN = 5
const BEHIND = 3

/** The milestones, and after the first year one for every year. */
const markAt = (place: number): number => FIRST_MARKS[place] ?? 365 * (place - FIRST_MARKS.length + 2)

export interface QuitDay {
  habit: Habit
  /** Since the last slip, or since the start. The day of a slip is 0. */
  days: number
  /** The longest run up to that day, and the running one counts too. */
  best: number
  slipped: boolean
  /** The next milestone. */
  next: number
  /** Five of them. `part` is how full the bar is, from the one before it to this one, 0 to 1. */
  marks: { at: number; part: number }[]
}

export function quitOn(rows: Tables, habit: Habit, day: Day): QuitDay {
  const metric = rows.metrics.get(habit.metric_id)
  const slips = metric ? daysWith(rows, metric).filter((slip) => habit.start_day <= slip && slip <= day) : []
  const begins = [habit.start_day, ...slips]
  const days = Math.max(0, daysBetween(begins.at(-1)!, day))
  // A run ends on the day before the slip.
  const runs = slips.map((slip, i) => daysBetween(begins[i]!, slip) - 1)

  let next = 0
  while (markAt(next) <= days) next += 1
  const first = Math.max(0, next - BEHIND)
  const marks = Array.from({ length: SHOWN }, (_, i) => {
    const [before, at] = [first + i === 0 ? 0 : markAt(first + i - 1), markAt(first + i)]
    return { at, part: Math.min(1, Math.max(0, (days - before) / (at - before))) }
  })
  return { habit, days, best: Math.max(days, ...runs), slipped: slips.at(-1) === day, next: markAt(next), marks }
}

// ---------------------------------------------------------------------------
// How a supplement looks
// ---------------------------------------------------------------------------
export const PILL_SHAPES = ['tablet', 'capsule', 'softgel', 'powder'] as const
export const PILL_COLORS = ['white', 'yellow', 'orange', 'pink', 'green', 'blue'] as const

export interface Pill {
  shape: (typeof PILL_SHAPES)[number]
  color: (typeof PILL_COLORS)[number]
}

/** A white capsule, until something else is chosen. */
export const pillOf = ({ look }: Pick<Habit, 'look'>): Pill => ({
  shape: PILL_SHAPES.find((shape) => shape === look.shape) ?? 'capsule',
  color: PILL_COLORS.find((color) => color === look.color) ?? 'white',
})
