import { BIGGEST_VALUE, finishItem, momentOn, oneLine, onClock, reopenItem } from './actions.ts'
import { add, apply, same, set, type Action, type Change, type Tables, type World } from './changes.ts'
import { todayOf } from './day.ts'
import { setGoal } from './goals.ts'
import {
  habitOfItem,
  livesOn,
  pastRulesOf,
  PILL_COLORS,
  PILL_SHAPES,
  reachedOn,
  ruleOn,
  takesLines,
  type Habit,
  type PastRule,
  type Pill,
  type Rule,
} from './habits.ts'
import { fixedId } from './ids.ts'
import { linesOf, type Line } from './lines.ts'
import { logsOn, targetOn, tidySum } from './logged.ts'
import { changeFromHere } from './repeat-actions.ts'
import { isSeries } from './repeat.ts'
import { BLANK, type Item, type JsonObject } from './rows.ts'
import { findArea, findMetric, type AreaKey, type MetricKey } from './start.ts'
import { addDays, isDay, type Day, type Weekday } from './time.ts'
import { sameTitle } from './titles.ts'

// Adding, changing, removing and ticking habits. Whatever is given, the rows stay sensible.

const LONGEST = { name: 120, icon: 40, dose: 60 }

/** What a habit can count instead of a tick of its own. A mood is nothing to reach. */
export const HABIT_COUNTS = ['water_ml', 'sleep_min', 'steps', 'workout_min', 'pages', 'focus_min', 'calm_min'] as const satisfies MetricKey[]

/** The others have a goal from the first start on. */
const FIRST_GOALS: Partial<Record<MetricKey, number>> = { workout_min: 30, focus_min: 60, calm_min: 10 }

/** What can be said about a habit. */
export interface HabitFields {
  name?: string
  icon?: string
  /** Without one it comes from the card: body, love for people, mind for calm. */
  area_id?: string | null
  card?: Habit['card']
  /** What it counts. `null`: a tick of its own. */
  counts?: MetricKey | null
  weekdays?: readonly Weekday[] | null
  /** Goes neither with weekdays nor with a time. What was said last counts, and of both at once this one. */
  times_per_week?: number | null
  at_min?: number | null
  dose?: string | null
  look?: Partial<Pill>
  /** For something to quit: clean since. */
  start_day?: Day
}

const findHabit = (world: World, id: string): Habit | undefined => {
  const habit = world.rows.habits.get(id)
  return habit?.deleted_at ? undefined : habit
}

// ---------------------------------------------------------------------------
// Making everything fit
// ---------------------------------------------------------------------------
/** Seven days are the same as every day. `undefined`: nothing sensible was said. */
function readWeekdays(days: HabitFields['weekdays']): Habit['weekdays'] | undefined {
  const there = ([1, 2, 3, 4, 5, 6, 7] as const).filter((day) => days?.includes(day))
  if (there.length === 7) return null
  return there.length > 0 ? there : undefined
}

const isNumber = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value)

function whenOf(old: Habit | null, fields: HabitFields): Pick<Habit, 'weekdays' | 'times_per_week' | 'at_min'> {
  if (isNumber(fields.times_per_week) && fields.times_per_week >= 1) {
    return { times_per_week: Math.min(7, Math.round(fields.times_per_week)), weekdays: null, at_min: null }
  }
  const weekdays = readWeekdays(fields.weekdays)
  const at_min = isNumber(fields.at_min) ? onClock(fields.at_min) : undefined
  const before = old ?? BLANK.habits
  const isOver = fields.times_per_week !== undefined || weekdays !== undefined || at_min !== undefined
  return {
    times_per_week: isOver ? null : before.times_per_week,
    weekdays: weekdays === undefined && fields.weekdays === undefined ? before.weekdays : (weekdays ?? null),
    at_min: at_min === undefined && fields.at_min === undefined ? before.at_min : (at_min ?? null),
  }
}

/** Only a shape and a color that there is. The old rules in it stay. */
function lookOf(old: JsonObject, { shape, color }: Partial<Pill>): JsonObject {
  return {
    ...old,
    ...(PILL_SHAPES.some((one) => one === shape) && { shape }),
    ...(PILL_COLORS.some((one) => one === color) && { color }),
  }
}

const AREA_OF: Partial<Record<NonNullable<Habit['card']>, AreaKey>> = { people: 'love', calm: 'mind' }

/** The words and the days. What it counts and the old rules come on top. */
function tidy(world: World, old: Habit | null, fields: HabitFields & { kind: Habit['kind']; day: Day }): Partial<Habit> {
  const { name, icon, area_id, card, dose, look, start_day, kind, day } = fields
  const next: Partial<Habit> = {}
  if (name !== undefined) next.name = oneLine(name, LONGEST.name) || (old?.name ?? '')
  if (icon !== undefined) next.icon = oneLine(icon, LONGEST.icon)
  if (area_id !== undefined) next.area_id = area_id !== null && world.rows.areas.has(area_id) ? area_id : null
  if (start_day !== undefined && isDay(start_day)) {
    // Something to quit can't be clean since a day to come. And a habit that has ended keeps at least one day.
    const last = [...(kind === 'quit' ? [day] : []), ...(old?.end_day ? [addDays(old.end_day, -1)] : [])]
    next.start_day = [start_day, ...last].toSorted()[0]!
  }
  if (kind === 'quit') return next
  if (card !== undefined) next.card = card
  if (dose !== undefined) next.dose = oneLine(dose ?? '', LONGEST.dose) || null
  if (look !== undefined) next.look = lookOf(old?.look ?? {}, look)
  return { ...next, ...whenOf(old, fields) }
}

// ---------------------------------------------------------------------------
// What it counts
// ---------------------------------------------------------------------------
const ownMetric = (world: World, id: string) => fixedId(world.userId, `metric:habit:${id}`)

interface Counting {
  metric_id: string
  /** They have to come before the habit, because it points at its metric and rows are saved in this order. */
  changes: Change[]
}

/** The metric of a habit: one that is there, or its own for yes and no. */
function countingOf(world: World, habit: Pick<Habit, 'id' | 'name'>, counts: MetricKey | null, from: Day): Counting {
  const key = HABIT_COUNTS.find((one) => one === counts)
  const metric = key && findMetric(world.rows, key)
  if (metric) return { metric_id: metric.id, changes: firstGoal(world, key, from) }
  const id = ownMetric(world, habit.id)
  const fields = { id, key: `habit:${habit.id}`, name: habit.name, adds: 'check' } as const
  return { metric_id: id, changes: world.rows.metrics.has(id) ? [] : [add(world, 'metrics', fields)] }
}

/** Without a goal nobody could say when it is done. */
const firstGoal = (world: World, metric: MetricKey, day: Day): Change[] =>
  targetOn(world.rows, metric, day) ? [] : setGoal(world, { metric, value: FIRST_GOALS[metric] ?? 0, day })

const ruleOf = ({ metric_id, weekdays, times_per_week }: Rule): Rule => ({ metric_id, weekdays, times_per_week })

/** The old rules, when a new one begins on this day. Taken back on the same day, nothing is left of it. */
function pastRules(habit: Habit, next: Rule, from: Day, start: Day): PastRule[] {
  if (from <= start) return []
  const past = pastRulesOf(habit).filter(({ until }) => until < from)
  const last = { ...ruleOf(ruleOn(habit, addDays(from, -1))), until: from }
  return same(ruleOf(last), next) ? past : [...past, last]
}

const withPast = (look: JsonObject, past: readonly PastRule[]): JsonObject => ({
  ...Object.fromEntries(Object.entries(look).filter(([name]) => name !== 'past')),
  ...(past.length > 0 && { past }),
})

// ---------------------------------------------------------------------------
// The habit itself
// ---------------------------------------------------------------------------
/** The place after all other habits. */
const lastPlace = (world: World): number =>
  Math.max(0, ...[...world.rows.habits.values()].filter((habit) => !habit.deleted_at).map(({ sort }) => sort)) + 1

export type NewHabit = HabitFields & {
  name: string
  kind?: Habit['kind']
  /** The day that is open: it begins there. Today, if nothing is said. */
  day?: Day
}

export const addHabit: Action<NewHabit> = (world, { kind = 'build', day = todayOf(world), ...fields }) => {
  const area = kind === 'quit' ? 'body' : fields.card ? (AREA_OF[fields.card] ?? 'body') : null
  const area_id = (area && findArea(world.rows, area)?.id) ?? null
  const habit = { start_day: day, ...tidy(world, null, { area_id, ...fields, kind, day }) }
  if (!habit.name) return []
  const id = world.newId()
  const { metric_id, changes } = countingOf(world, { id, name: habit.name }, kind === 'quit' ? null : (fields.counts ?? null), habit.start_day)
  changes.push(add(world, 'habits', { ...habit, id, kind, metric_id, sort: lastPlace(world) }))
  return [...changes, ...takeLines({ ...world, rows: apply(world.rows, changes) }, id)]
}

/** The lines with its name belong to it from its first day on, and what waits without a day or repeats does too. */
const isMeant = (rows: Tables, habit: Habit | undefined, item: Item): habit is Habit =>
  takesLines(rows, habit) && sameTitle(item.title, habit.name) && (item.day === null || isSeries(item) || item.day >= habit.start_day)

/** Nobody has it. A habit that has ended keeps the lines of its own days, because its old ticks are in them. */
const isFree = (rows: Tables, item: Item): boolean =>
  item.habit_id === null || !(takesLines(rows, rows.habits.get(item.habit_id)) || habitOfItem(rows, item))

/**
 * The lines that a new or a changed habit gets. One that was meant for it before is not new: if it doesn't belong to
 * it, somebody has taken it off.
 */
function takeLines(world: World, id: string, before?: Habit): Change[] {
  const { rows } = world
  const habit = rows.habits.get(id)
  return [...rows.items.values()]
    .filter((item) => isMeant(rows, habit, item) && !isMeant(rows, before, item) && isFree(rows, item))
    .flatMap((item) => changeFromHere(world, { id: item.id, habit_id: id }))
}

/**
 * Name, look, card and time change for all days. What it counts and when it is due change from the open day on, and
 * the days before keep the rule they had. So "Read" can go from a tick to 20 pages, and its old ticks and its streak
 * stay. The lines it has stay with it under a new name, and it gets the ones that have this name.
 */
export const changeHabit: Action<HabitFields & { id: string; day?: Day }> = (world, { id, day = todayOf(world), ...fields }) => {
  const habit = findHabit(world, id)
  if (!habit) return []
  const next = { ...habit, ...tidy(world, habit, { ...fields, kind: habit.kind, day }) }
  const from = day > next.start_day ? day : next.start_day
  const changes: Change[] = []
  if (habit.kind === 'build') {
    if (fields.counts !== undefined) {
      const counting = countingOf(world, next, fields.counts, from)
      next.metric_id = counting.metric_id
      changes.push(...counting.changes)
    }
    const isSaid = [fields.counts, fields.weekdays, fields.times_per_week].some((field) => field !== undefined)
    if (isSaid || !same(ruleOf(next), ruleOf(habit))) next.look = withPast(next.look, pastRules(habit, ruleOf(next), from, next.start_day))
  }
  const own = world.rows.metrics.get(ownMetric(world, id))
  changes.push(...(own ? set('metrics', own, { name: next.name }) : []), ...set('habits', habit, next))
  return [...changes, ...takeLines({ ...world, rows: apply(world.rows, changes) }, id, habit)]
}

/** The days before the open one keep it. One that began on that day or later is hidden. */
export const removeHabit: Action<{ id: string; day?: Day }> = (world, { id, day = todayOf(world) }) => {
  const habit = findHabit(world, id)
  if (!habit || (habit.end_day !== null && habit.end_day <= day)) return []
  return set('habits', habit, habit.start_day >= day ? { deleted_at: world.now.toISOString() } : { end_day: day })
}

// ---------------------------------------------------------------------------
// Ticking
// ---------------------------------------------------------------------------
/**
 * One log for each habit and day, so two laptops can't make a double and a second click finds it again. What is
 * added up has a log of its own: then a habit that counts something else now can't change pages that were read.
 */
function tick(world: World, habit: Habit | undefined, day: Day, done: boolean): Change[] {
  if (!habit || day > todayOf(world) || !livesOn(habit, day)) return []
  const { metric, of, done: isDone } = reachedOn(world.rows, habit, day)
  if (!metric || metric.adds === 'last' || isDone === done) return []

  const isOwn = metric.adds === 'check'
  const id = fixedId(world.userId, `log:habit:${habit.id}:${day}${isOwn ? '' : `:${metric.key}`}`)
  const log = world.rows.logs.get(id)
  const others = logsOn(world.rows, metric, day).filter((other) => other.id !== id)
  const without = isOwn ? others.length : tidySum(others.reduce((sum, { value }) => sum + value, 0))
  // What was reached by other logs can only be changed where those were made.
  if (!done) return log && without < of ? set('logs', log, { deleted_at: world.now.toISOString() }) : []

  const value = isOwn ? 1 : Math.min(BIGGEST_VALUE, tidySum(of - without))
  const fields = { metric_id: metric.id, day, at: momentOn(world, day, habit.at_min), value, deleted_at: null }
  return log ? set('logs', log, fields) : [add(world, 'logs', { ...fields, id, source: 'tap' })]
}

/**
 * Ticks a habit or takes the tick back. Something that is added up gets what is still missing: 12 of 20 pages and a
 * tick make 20. Sleep and steps can't be ticked, and nothing can on a day that has not come yet.
 * A line of that day that belongs to it is ticked with it, and then the tick comes from there.
 */
export const tickHabit: Action<{ id: string; day?: Day; done: boolean }> = (world, { id, day = todayOf(world), done }) => {
  const habit = findHabit(world, id)
  if (habit?.kind !== 'build' || day > todayOf(world) || reachedOn(world.rows, habit, day).done === done) return []
  const its = linesOf(world.rows, day).flatMap(({ item }) => (item && habitOfItem(world.rows, item) === habit ? item : []))
  const lines = done ? its.filter(({ status }) => status === 'open').slice(0, 1) : its
  const changes = lines.flatMap((item) => (done ? finishItem : reopenItem)(world, { id: item.id }))
  return [...changes, ...tick({ ...world, rows: apply(world.rows, changes) }, habit, day, done)]
}

/** "I slipped today", or not after all. It is the same kind of log as a tick. */
export const slip: Action<{ id: string; day?: Day; slipped: boolean }> = (world, { id, day = todayOf(world), slipped }) => {
  const habit = findHabit(world, id)
  return habit?.kind === 'quit' ? tick(world, habit, day, slipped) : []
}

/** Ticks a line of the day list, whatever stands behind it. Of several supplements it ticks the rest. */
export const tickLine: Action<{ line: Pick<Line, 'item' | 'habits'>; day: Day; done: boolean }> = (world, { line, day, done }) => {
  if (line.item) return (done ? finishItem : reopenItem)(world, { id: line.item.id })
  const changes: Change[] = []
  // Each one sees what the ones before it did: two habits can count the same thing.
  for (const { id } of line.habits) changes.push(...tickHabit({ ...world, rows: apply(world.rows, changes) }, { id, day, done }))
  return changes
}
