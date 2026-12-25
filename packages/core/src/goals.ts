import { BIGGEST_VALUE, logMetric } from './actions.ts'
import { add, set, type Action, type Change } from './changes.ts'
import { todayOf } from './day.ts'
import { fixedId } from './ids.ts'
import { lastLogOn, targetOn } from './logged.ts'
import type { Log } from './rows.ts'
import { findMetric, type MetricKey } from './start.ts'
import type { Day } from './time.ts'

export interface NewGoal {
  metric: MetricKey
  value: number
  /** For a range, like 7 to 9 hours of sleep. */
  value_to?: number | null
  /** From when on it counts. Today, if nothing is said. */
  day?: Day
}

const isGoal = (value: number) => Number.isFinite(value) && value > 0 && value <= BIGGEST_VALUE

/** A goal from that day on. The days before keep the one they had, so a higher goal never breaks an old streak. */
export const setGoal: Action<NewGoal> = (world, { metric, value, value_to = null, day = todayOf(world) }) => {
  const metric_id = findMetric(world.rows, metric)?.id
  if (!metric_id || !isGoal(value) || (value_to !== null && !isGoal(value_to))) return []
  const goal = value_to === null ? { value, value_to } : { value: Math.min(value, value_to), value_to: Math.max(value, value_to) }

  const now = targetOn(world.rows, metric, day)
  if (now?.from_day === day) return set('metric_targets', now, goal)
  if (now?.value === goal.value && now.value_to === goal.value_to) return []
  // Undo can't hide a goal, it can only bring back its old values. So the new row begins with them, and 0 is no goal.
  const old = { value: now?.value ?? 0, value_to: now?.value_to ?? null }
  const id = fixedId(world.userId, `target:${metric}:${day}`)
  const left = world.rows.metric_targets.get(id)
  if (left) return set('metric_targets', left, goal)
  const first = add(world, 'metric_targets', { id, metric_id, from_day: day, ...old }) as Extract<Change, { op: 'add'; table: 'metric_targets' }>
  return [first, ...set<'metric_targets'>('metric_targets', first.row, goal)]
}

export interface DayNumber {
  /** Of these, only the last one of a day counts. Not for mood and energy: the morning and the evening each have their own. */
  metric: 'sleep_min' | 'steps'
  value: number
  meta?: Log['meta']
  day?: Day
  source?: Log['source']
}

/** The one number of a day: hours of sleep, steps. It changes the log that counts, or adds the first one. */
export const setMetric: Action<DayNumber> = (world, { day = todayOf(world), ...log }) => {
  const last = lastLogOn(world.rows, log.metric, day)
  if (!last) return logMetric(world, { ...log, day })
  if (!Number.isFinite(log.value) || Math.abs(log.value) > BIGGEST_VALUE) return []
  return set('logs', last, { value: log.value, ...(log.meta && { meta: log.meta }) })
}
