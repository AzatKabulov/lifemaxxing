import type { Tables } from './changes.ts'
import type { Log, Metric, Rows } from './rows.ts'
import { findMetric, type MetricKey } from './start.ts'
import type { Day } from './time.ts'

// What was logged on a day, and the goal it is measured against. Everything that reads logs asks here.

/** What is counted: one of the start metrics by its key, or any metric by its row, like the one of a habit. */
export type Counted = MetricKey | Metric

const rowOf = (rows: Tables, metric: Counted): Metric | undefined =>
  typeof metric === 'string' ? findMetric(rows, metric) : metric

const compare = (a: string, b: string) => Number(a > b) - Number(a < b)

/** Entered later. At the same moment the id decides, so every device comes to the same answer. */
const byEntry = (a: Log, b: Log) => compare(a.created_at, b.created_at) || compare(a.id, b.id)

type Index = ReadonlyMap<string, ReadonlyMap<Day, readonly Log[]>>

/** Rows are never changed in place, so the same map always has the same logs in it. */
const indexes = new WeakMap<Tables['logs'], Index>()

/** Metric, then day, then logs. A streak looks at hundreds of days, and walking through all logs for each takes too long. */
function indexOf(logs: Tables['logs']): Index {
  const known = indexes.get(logs)
  if (known) return known
  const index = new Map<string, Map<Day, Log[]>>()
  for (const log of logs.values()) {
    if (log.deleted_at) continue
    const days = index.get(log.metric_id) ?? new Map<Day, Log[]>()
    index.set(log.metric_id, days)
    const there = days.get(log.day)
    if (there) there.push(log)
    else days.set(log.day, [log])
  }
  for (const days of index.values()) for (const list of days.values()) if (list.length > 1) list.sort(byEntry)
  indexes.set(logs, index)
  return index
}

const NONE: readonly Log[] = []

/** The logs of a day in the order in which they were entered. */
export const logsOn = (rows: Tables, metric: Counted, day: Day): readonly Log[] =>
  indexOf(rows.logs).get(rowOf(rows, metric)?.id ?? '')?.get(day) ?? NONE

/** The last one that was entered for a day. */
export const lastLogOn = (rows: Tables, metric: Counted, day: Day): Log | undefined => logsOn(rows, metric, day).at(-1)

/** All days with a log, in order. */
export const daysWith = (rows: Tables, metric: Counted): Day[] =>
  [...(indexOf(rows.logs).get(rowOf(rows, metric)?.id ?? '')?.keys() ?? [])].toSorted()

/** Is anything known about this day? */
export const hasLogs = (rows: Tables, day: Day): boolean => [...indexOf(rows.logs).values()].some((days) => days.has(day))

/** 0.1 and 0.2 are 0.3, and not a little more. Else a goal could be missed by a crumb. */
export const tidySum = (value: number): number => Math.round(value * 1_000_000) / 1_000_000

/**
 * How much there was on a day: all of it for water, the last one that was entered for steps, and 1 for a yes.
 * `null`: nothing logged.
 */
export function amountOn(rows: Tables, metric: Counted, day: Day): number | null {
  const logs = logsOn(rows, metric, day)
  if (logs.length === 0) return null
  const adds = rowOf(rows, metric)?.adds
  if (adds === 'check') return 1
  return adds === 'last' ? logs.at(-1)!.value : tidySum(logs.reduce((sum, log) => sum + log.value, 0))
}

/** The goal that counted on that day: the newest one that had begun by then. A goal of 0 is one that Undo took away. */
export function targetOn(rows: Tables, metric: Counted, day: Day): Rows['metric_targets'] | undefined {
  const id = rowOf(rows, metric)?.id
  let newest: Rows['metric_targets'] | undefined
  for (const target of rows.metric_targets.values()) {
    if (target.metric_id !== id || target.from_day > day || target.value === 0) continue
    if (!newest || newest.from_day <= target.from_day) newest = target
  }
  return newest
}
