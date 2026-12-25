import type { Action, Tables } from './changes.ts'
import { todayOf } from './day.ts'
import { lengthFrom } from './fields.ts'
import { setMetric } from './goals.ts'
import { lastLogOn, targetOn } from './rings.ts'
import type { Log } from './rows.ts'
import type { SleepGoal } from './sleep.ts'
import { findMetric } from './start.ts'
import { MINUTES_PER_DAY, type Day } from './time.ts'

// A night belongs to the day on which the owner wakes up. Its length is always there, its two times only when somebody
// said them: bedtime is used for the patterns later, so it is never made up.

/** More than this is a slip of the hand, like 11:00 instead of 23:00. */
export const LONGEST_NIGHT = 16 * 60

const onClock = (minutes: number) => ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY

/** From 23:30 to 07:00 is 7 and a half hours. Midnight lies in between. */
export const nightLength = ({ from, to }: { from: number; to: number }): number => onClock(to - from)

export interface Night {
  minutes: number | null
  /** When the owner fell asleep and got up. */
  from: number | null
  to: number | null
}

/** Both times or none. The length counts: when it was changed alone, the beginning goes with it. */
const timesOf = ({ value, meta: { from, to } }: Log) => (from === undefined || to === undefined ? null : { from: onClock(to - value), to })

/** When the owner got up on the last day before this one, if it was ever said. */
function usualEnd(rows: Tables, day: Day): number | null {
  const metric = findMetric(rows, 'sleep_min')
  let last: Log | undefined
  for (const log of rows.logs.values()) {
    if (log.metric_id !== metric?.id || log.deleted_at || log.day >= day || !timesOf(log)) continue
    if (!last || last.day < log.day || (last.day === log.day && last.created_at < log.created_at)) last = log
  }
  return last?.meta.to ?? null
}

export interface SaidNight {
  day: Day
  /** The length alone, from the dial. */
  minutes?: number | undefined
  from?: number | undefined
  to?: number | undefined
}

/** What is known about a night once this was said. The third of its three numbers follows from the other two. */
export function nightWith(rows: Tables, { day, minutes, ...said }: SaidNight): Night {
  const log = lastLogOn(rows, 'sleep_min', day)
  // An empty night starts with the usual time. One that has a length only gets it from the dial, or what was said would change.
  const known: Night = log ? { minutes: log.value, from: null, to: null, ...timesOf(log) } : { minutes: null, from: null, to: usualEnd(rows, day) }
  if (minutes !== undefined) {
    const to = known.to ?? usualEnd(rows, day)
    return { minutes, from: to === null ? null : onClock(to - minutes), to }
  }
  if (said.from === undefined && said.to === undefined) return known

  const { from = known.from, to = known.to } = said
  if (from !== null && to !== null) return { minutes: nightLength({ from, to }), from, to }
  if (known.minutes === null) return { minutes: null, from, to }
  if (to !== null) return { minutes: known.minutes, from: onClock(to - known.minutes), to }
  return { minutes: known.minutes, from, to: onClock(from! + known.minutes) }
}

/** Changes the night of a day, or writes down the first one. */
export const changeNight: Action<SaidNight> = (world, said) => {
  const { minutes, from, to } = nightWith(world.rows, said)
  if (minutes === null || !(minutes >= 0 && minutes <= LONGEST_NIGHT) || said.day > todayOf(world)) return []
  return setMetric(world, { metric: 'sleep_min', value: minutes, day: said.day, ...(from !== null && to !== null && { meta: { from, to } }) })
}

// ---------------------------------------------------------------------------
// The goal
// ---------------------------------------------------------------------------
const LEAST = 3 * 60
const MOST = 11 * 60
const NARROWEST = 30
const USUAL_WIDTH = 120

/** A range that the dial can show: not too short, not too long, and never the wrong way round. */
export function fitGoal(goal: SleepGoal): SleepGoal {
  const from = Math.min(MOST - NARROWEST, Math.max(LEAST, goal.from))
  return { from, to: Math.min(MOST, Math.max(from + NARROWEST, goal.to)) }
}

/** The goal that counted on that day. */
export function sleepGoalOn(rows: Tables, day: Day): SleepGoal {
  const { value = 7 * 60, value_to = null } = targetOn(rows, 'sleep_min', day) ?? {}
  return fitGoal({ from: value, to: value_to ?? value + USUAL_WIDTH })
}

/** "7", "7.5", "7:30" or "7h30". A small number means hours, because nobody sleeps for 7 minutes. */
export function sleepFrom(text: string): number | null {
  const [, hours] = /^\s*(\d{1,2}(?:[.,]\d+)?)\s*$/.exec(text) ?? []
  const value = hours && Number(hours.replace(',', '.'))
  if (value && value <= LONGEST_NIGHT / 60) return Math.round(value * 60)
  return lengthFrom(text)
}
