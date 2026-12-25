import { BIGGEST_VALUE, logMetric } from './actions.ts'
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

/** "8000", "8,000", "8k" or "20 pages". Null when it isn't a whole number. */
export function numberFrom(text: string): number | null {
  const [, number = '', thousand] = /^(\d{1,3}(?:[., ]\d{3})+|\d+(?:[.,]\d+)?(?= ?k)|\d+) ?(k)?(?: ?[a-z]+)?$/i.exec(text.trim()) ?? []
  if (!number) return null
  const value = Math.round(thousand ? Number(number.replace(',', '.')) * 1000 : Number(number.replaceAll(/[., ]/g, '')))
  return value <= BIGGEST_VALUE ? value : null
}
