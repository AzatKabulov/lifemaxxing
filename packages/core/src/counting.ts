import { logMetric } from './actions.ts'
import type { Action } from './changes.ts'
import { todayOf } from './day.ts'
import { amountOn } from './logged.ts'
import type { MetricKey } from './start.ts'
import type { Day } from './time.ts'

export interface More {
  /** Something that is added up. */
  metric: Extract<MetricKey, 'pages'>
  /** Less than 0 takes some away. */
  by: number
  day: Day
}

/** Some more, or less, of something. One log for each time, and all of them together never go below 0. */
export const countMore: Action<More> = (world, { metric, by, day }) => {
  if (day > todayOf(world)) return []
  // It can be below 0 already: a line had counted 20, some of them were taken away, and then the line was opened again.
  const now = amountOn(world.rows, metric, day) ?? 0
  const value = Math.max(0, Math.max(0, now) + by) - now
  return value === 0 ? [] : logMetric(world, { metric, value, day })
}
