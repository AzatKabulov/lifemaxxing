import { momentOn } from './actions.ts'
import { add, set, type Action, type Tables } from './changes.ts'
import { todayOf } from './day.ts'
import type { CheckIn } from './days.ts'
import { fixedId } from './ids.ts'
import { logsOn } from './logged.ts'
import { findMetric } from './start.ts'
import type { Day } from './time.ts'

// Mood and energy, from 1 to 5. The morning and the evening have a log of their own, so the evening never overwrites
// the morning: the patterns need to know how a day began.

export interface Feeling {
  metric: 'mood' | 'energy'
  /** The check-in that asked. */
  which: CheckIn
  day: Day
}

const [WORST, BEST] = [1, 5]

const idOf = (userId: string, { metric, which, day }: Feeling) => fixedId(userId, `log:${metric}:${day}:${which}`)

const logOf = (rows: Tables, feeling: Feeling) =>
  logsOn(rows, feeling.metric, feeling.day).find(({ id, user_id }) => id === idOf(user_id, feeling))

/** What was answered, or null. */
export const feelingOf = (rows: Tables, feeling: Feeling): number | null => logOf(rows, feeling)?.value ?? null

/** An answer, another one, or null to take it back. */
export const saveFeeling: Action<Feeling & { value: number | null }> = (world, { value, ...feeling }) => {
  const { metric, day } = feeling
  const metric_id = findMetric(world.rows, metric)?.id
  if (!metric_id || day > todayOf(world)) return []
  const id = idOf(world.userId, feeling)
  const log = world.rows.logs.get(id)
  if (value === null) return log && !log.deleted_at ? set('logs', log, { deleted_at: world.now.toISOString() }) : []
  if (!Number.isInteger(value) || value < WORST || value > BEST) return []
  if (log) return set('logs', log, { value, deleted_at: null })
  return [add(world, 'logs', { id, metric_id, day, at: momentOn(world, day, null), value, source: 'check_in' })]
}
