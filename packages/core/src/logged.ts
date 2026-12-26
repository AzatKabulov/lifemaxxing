import type { Tables } from './changes.ts'
import { byText } from './day.ts'
import type { Log, Metric, Rows } from './rows.ts'
import { findMetric, type MetricKey } from './start.ts'
import type { Day } from './time.ts'

// What was logged on a day, and the goal it is measured against. Everything that reads logs asks here.

/** What is counted: one of the start metrics by its key, or any metric by its row, like the one of a habit. */
export type Counted = MetricKey | Metric

const rowOf = (rows: Tables, metric: Counted): Metric | undefined =>
  typeof metric === 'string' ? findMetric(rows, metric) : metric

/** Entered later. At the same moment the id decides, so every device comes to the same answer. */
const byEntry = (a: Log, b: Log) => byText(a.created_at, b.created_at) || byText(a.id, b.id)

/** Metric, then day, then logs. A streak looks at hundreds of days, and walking through all logs for each takes too long. */
type Index = Map<string, Map<Day, readonly Log[]>>

/** Rows are never changed in place, so the same map always has the same logs in it. */
const indexes = new WeakMap<Tables['logs'], Index>()

/** A click changes one log of many thousand. So the next index starts from the last one. */
let last: { logs: Tables['logs']; index: Index } = { logs: new Map(), index: new Map() }

function indexOf(logs: Tables['logs']): Index {
  const known = indexes.get(logs)
  if (known) return known
  const index = indexFrom(last.logs, last.index, logs) ?? indexFrom(new Map(), new Map(), logs)!
  indexes.set(logs, index)
  last = { logs, index }
  return index
}

/** The index of `logs`, made out of an older one. `null`: logs are gone, so it has to be made anew. */
function indexFrom(before: Tables['logs'], old: Index, logs: Tables['logs']): Index | null {
  const index: Index = new Map(old)
  const daysOf = (id: string): Map<Day, readonly Log[]> => {
    const days = index.get(id)
    if (days && days !== old.get(id)) return days
    const own = new Map(days)
    index.set(id, own)
    return own
  }
  let added = 0
  // The two are nearly the same, in the same order. Going along both is much faster than finding each one by its id.
  const along = before.values()
  for (const [id, log] of logs) {
    if (along.next().value === log) continue
    const was = before.get(id)
    if (was === log) continue
    if (!was) added += 1
    else if (!was.deleted_at) {
      const days = daysOf(was.metric_id)
      const rest = days.get(was.day)!.filter((other) => other !== was)
      if (rest.length > 0) days.set(was.day, rest)
      else days.delete(was.day)
    }
    if (!log.deleted_at) {
      const days = daysOf(log.metric_id)
      const there = days.get(log.day)
      days.set(log.day, there ? [...there, log].toSorted(byEntry) : [log])
    }
  }
  return before.size + added === logs.size ? index : null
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
 * All logs of a day together. It can be below 0: a line counted 20 pages, some were taken away on the card, and then
 * the line was opened again. Only what works out the next log needs to know that.
 */
export const sumOn = (rows: Tables, metric: Counted, day: Day): number =>
  tidySum(logsOn(rows, metric, day).reduce((sum, { value }) => sum + value, 0))

/**
 * How much there was on a day: all of it for water, the last one that was entered for steps, and 1 for a yes. Never
 * less than 0. `null`: nothing logged.
 */
export function amountOn(rows: Tables, metric: Counted, day: Day): number | null {
  const logs = logsOn(rows, metric, day)
  if (logs.length === 0) return null
  const adds = rowOf(rows, metric)?.adds
  if (adds === 'check') return 1
  return Math.max(0, adds === 'last' ? logs.at(-1)!.value : sumOn(rows, metric, day))
}

type Goal = Rows['metric_targets']
const goals = new WeakMap<Tables['metric_targets'], ReadonlyMap<string, readonly Goal[]>>()

/** The goals of each metric, the oldest first. A goal of 0 is one that Undo took away. */
function goalsOf(targets: Tables['metric_targets']): ReadonlyMap<string, readonly Goal[]> {
  const known = goals.get(targets)
  if (known) return known
  const sorted = [...targets.values()].filter(({ value }) => value > 0).toSorted((a, b) => byText(a.from_day, b.from_day))
  const all = Map.groupBy(sorted, ({ metric_id }) => metric_id)
  goals.set(targets, all)
  return all
}

/** The goal that counted on that day: the newest one that had begun by then. */
export const targetOn = (rows: Tables, metric: Counted, day: Day): Goal | undefined =>
  goalsOf(rows.metric_targets).get(rowOf(rows, metric)?.id ?? '')?.findLast(({ from_day }) => from_day <= day)
