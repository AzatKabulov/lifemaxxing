import { glassOf } from './cards.ts'
import type { Tables } from './changes.ts'
import { linesOf } from './day.ts'
import type { Log, Rows } from './rows.ts'
import { findMetric, type MetricKey } from './start.ts'
import type { Day } from './time.ts'

// Rings and scores are always worked out from what was logged. They are never saved as the truth.

const logsOf = (rows: Tables, day: Day): Log[] => [...rows.logs.values()].filter((log) => log.day === day && !log.deleted_at)

/** Entered later. At the same moment the id decides, so every device comes to the same answer. */
const isLater = (a: Log, b: Log) => (a.created_at === b.created_at ? a.id > b.id : a.created_at > b.created_at)

/** The last one that was entered for a day. */
export function lastLogOn(rows: Tables, key: MetricKey, day: Day): Log | undefined {
  const metric = findMetric(rows, key)
  let last: Log | undefined
  for (const log of logsOf(rows, day)) if (log.metric_id === metric?.id && !(last && isLater(last, log))) last = log
  return last
}

/** How much there was on a day: all of it for water, the last one that was entered for steps. `null`: nothing logged. */
export function amountOn(rows: Tables, key: MetricKey, day: Day): number | null {
  const metric = findMetric(rows, key)
  if (metric?.adds !== 'sum') return lastLogOn(rows, key, day)?.value ?? null
  const logs = logsOf(rows, day).filter((log) => log.metric_id === metric.id)
  return logs.length > 0 ? logs.reduce((sum, log) => sum + log.value, 0) : null
}

/** The goal that counted on that day: the newest one that had begun by then. */
export function targetOn(rows: Tables, key: MetricKey, day: Day): Rows['metric_targets'] | undefined {
  const metric = findMetric(rows, key)
  let newest: Rows['metric_targets'] | undefined
  for (const target of rows.metric_targets.values()) {
    if (target.metric_id === metric?.id && target.from_day <= day && !(newest && newest.from_day > target.from_day)) newest = target
  }
  return newest
}

export interface Ring {
  key: 'plan' | 'water' | 'habits'
  /** Shown as "3 of 7". Water is counted in glasses. */
  have: number
  of: number
  /** How full the ring is, 0 to 1. */
  part: number
}

const full = (have: number, of: number) => Math.min(1, have / of)
const glasses = (ml: number, glass: number) => Math.round((ml / glass) * 10) / 10

/** The rings of a day. One without anything to fill is left out. */
export function ringsOf(rows: Tables, day: Day): Ring[] {
  const rings: Ring[] = []
  const lines = linesOf(rows, day)
  const done = lines.filter((line) => line.status === 'done').length
  if (lines.length > 0) rings.push({ key: 'plan', have: done, of: lines.length, part: full(done, lines.length) })
  const goal = targetOn(rows, 'water_ml', day)?.value
  const water = amountOn(rows, 'water_ml', day) ?? 0
  const glass = glassOf(rows)
  if (goal) rings.push({ key: 'water', have: glasses(water, glass), of: glasses(goal, glass), part: full(water, goal) })
  return rings
}

/** 0 to 100, the plain average of the rings that show. `null` as long as nothing is known about the day. */
export function scoreOf(rows: Tables, day: Day): number | null {
  const known = logsOf(rows, day).length > 0 || linesOf(rows, day).some((line) => line.status === 'done')
  const rings = ringsOf(rows, day)
  if (!known || rings.length === 0) return null
  return Math.round((rings.reduce((sum, { part }) => sum + part, 0) / rings.length) * 100)
}
