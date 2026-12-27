import { addItem, type ItemFields } from './actions.ts'
import type { Action, Tables, World } from './changes.ts'
import { lifeMinutes, nowOf, todayOf } from './day.ts'
import { takesLines } from './habits.ts'
import { linesOf } from './lines.ts'
import { occurrenceOf } from './repeat.ts'
import type { Item } from './rows.ts'
import { findArea, findMetric, type AreaKey, type MetricKey } from './start.ts'
import { addDays, type Day } from './time.ts'
import { sameTitle } from './titles.ts'

// What an item is about, worked out from its words. Whatever the owner changed the last time counts more.

interface Known {
  words: RegExp
  area: AreaKey
  metric?: MetricKey
  /** Without a length, ticking it could not count any minutes. */
  length?: number
}

/** Only at the start or the end of a title: "Gym with a friend" and "Morning run", but not "Buy gym shoes". */
const about = (words: string, notBefore = '') =>
  new RegExp(`^(?:${words})\\b${notBefore}|^(?!(?:pay|book|cancel|plan|call|find|join|fix|clean)\\b).*\\b(?:${words})$`, 'i')

const KNOWN: Known[] = [
  { words: about('gym|work ?out|weights|training', '(?! (?:shoes|bag|clothes|membership|card|plan|fee))'), area: 'body', metric: 'workout_min', length: 60 },
  { words: about('run|running|jog|jogging|walk', '(?! (?:errands|the (?!dog)|a |an |some|my|out|through|tests?))'), area: 'body', metric: 'workout_min', length: 30 },
  { words: about('yoga|pilates|stretch|stretching'), area: 'body', metric: 'workout_min', length: 30 },
  { words: about('swim|swimming|cycling|bike ride|football|tennis|padel|basketball|climbing|boxing'), area: 'body', metric: 'workout_min', length: 60 },
  { words: about('meditate|meditation|breathing'), area: 'mind', metric: 'calm_min', length: 10 },
  { words: about('deep work|focus'), area: 'work', metric: 'focus_min', length: 90 },
  { words: about('study|studying'), area: 'growth', metric: 'focus_min', length: 60 },
  { words: about('read|reading'), area: 'mind' },
]

const PAGES = /^(?:read|reading)\b.*?\b(\d+) pages?\b/i

export type Usual = Pick<Item, 'length_min' | 'metric_id' | 'area_id' | 'amount' | 'habit_id'>

/** The habit it belongs to: the one that was chosen the last time, else the one with its name. */
const habitFor = (rows: Tables, title: string, last: Item | undefined): string | null => {
  const chosen = rows.habits.get(last?.habit_id ?? '')
  const habit = takesLines(rows, chosen)
    ? chosen
    : [...rows.habits.values()].find((one) => sameTitle(one.name, title) && takesLines(rows, one))
  return habit?.id ?? null
}

/** How long it takes, what it counts as, its life area and its habit: like the last time, else what its words say. */
export function usualOf(rows: Tables, title: string): Usual {
  let last: Item | undefined
  for (const item of rows.items.values()) {
    if (item.deleted_at || item.parent_id || !sameTitle(item.title, title) || (last && last.created_at > item.created_at)) continue
    // One day of what repeats can be different. How it usually is stands in its rule.
    if (!occurrenceOf(rows, item.id)) last = item
  }
  const habit_id = habitFor(rows, title, last)
  if (last && (last.length_min ?? last.metric_id ?? last.area_id)) {
    return { length_min: last.length_min, metric_id: last.metric_id, area_id: last.area_id, amount: last.amount, habit_id }
  }

  const known = KNOWN.find(({ words }) => words.test(title))
  const pages = Number(PAGES.exec(title)?.[1] ?? 0)
  const metric = pages > 0 ? 'pages' : known?.metric
  return {
    length_min: known?.length ?? null,
    metric_id: (metric && findMetric(rows, metric)?.id) ?? null,
    area_id: (known && findArea(rows, known.area)?.id) ?? null,
    amount: pages || null,
    habit_id,
  }
}

/** A quick task: only words. */
export const addTask: Action<{ title: string }> = (world, { title }) => addItem(world, { title, ...usualOf(world.rows, title) })

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------
export type Suggestion = ItemFields & { title: string }

const MOST = 4
const WEEKS = 4
const AT_THE_START = ['Gym', 'Deep work', 'Read 20 pages', 'Walk']

/** The value that is there most often. When two are even, the later one. */
function mostCommon<Value>(values: readonly Value[]): Value | undefined {
  const counts = new Map<Value, number>()
  let best: Value | undefined
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1)
    if (best === undefined || counts.get(value)! >= counts.get(best)!) best = value
  }
  return best
}

/** Up to four things to add with one click: what was done most often lately, with its usual time. */
export function suggestionsOf(world: World, day: Day): Suggestion[] {
  const { rows } = world
  const today = todayOf(world)
  const since = addDays(today, -7 * WEEKS)
  const did = Map.groupBy(
    [...rows.items.values()].filter((item) => item.status === 'done' && !item.deleted_at && item.day && item.day > since),
    (item) => item.title.toLowerCase(),
  )
  const often = [...did.values()].filter((times) => times.length > 1).toSorted((a, b) => b.length - a.length)
  const past = often.map((times): Suggestion => {
    const start = mostCommon(times.map((item) => item.start_min))
    const over = day === today && typeof start === 'number' && lifeMinutes(rows, start) < nowOf(world)
    return { title: times.at(-1)!.title, start_min: over ? null : (start ?? null) }
  })

  const lines = linesOf(rows, day)
  const names = [...lines.map(({ title }) => title), ...lines.flatMap(({ habits }) => habits.map(({ name }) => name))]
  const there = new Set(names.map((name) => name.toLowerCase()))
  const all = new Map<string, Suggestion>()
  for (const one of [...past, ...AT_THE_START.map((title): Suggestion => ({ title }))]) {
    const key = one.title.toLowerCase()
    if (!there.has(key) && !all.has(key)) all.set(key, Object.assign(one, usualOf(rows, one.title)))
  }
  return [...all.values()].slice(0, MOST)
}
