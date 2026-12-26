import { expect, test } from 'vitest'
import { logMetric } from './actions.ts'
import { undo, type Change, type World } from './changes.ts'
import { setGoal } from './goals.ts'
import { addHabit, changeHabit, removeHabit, slip, tickHabit } from './habit-actions.ts'
import { habitOn, habitsOf, quitOn, type Habit } from './habits.ts'
import { ringsOf } from './rings.ts'
import { METRICS, type MetricKey } from './start.ts'
import { after, dice, startedWorld } from './testing.ts'
import { addDays, daysBetween, weekdayOf, weekOf, type Day, type Weekday } from './time.ts'

// Habits, ticks, slips, logs, goals and Undo, mixed by chance. Beside it runs a second, slow and simple way that knows
// nothing of the rows: it writes down what was done, and works everything out from there, word for word as in the plan.

const FIRST = '2027-03-10'

interface Plan {
  counts: MetricKey | null
  weekdays: readonly Weekday[] | null
  times: number | null
}
interface Kept {
  kind: Habit['kind']
  start: Day
  end: Day | null
  plans: (Plan & { from: Day })[]
}
interface Book {
  habits: Record<string, Kept>
  /** `what`: a metric, or the habit itself for a tick of its own. `who`: the habit that was ticked. */
  logs: { what: string; day: Day; value: number; who: string | null }[]
  goals: { what: string; from: Day; value: number }[]
}

const START_GOALS = { water_ml: 1500, sleep_min: 420, steps: 8000, pages: 20 }
const newBook = (): Book => ({
  habits: {},
  logs: [],
  goals: Object.entries(START_GOALS).map(([what, value]) => ({ what, from: '2000-01-01', value })),
})
const copyOf = (book: Book) => JSON.parse(JSON.stringify(book)) as Book
const exact = (value: number) => Number(value.toFixed(6))
const range = (from: Day, to: Day): Day[] => Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i))

// ---------------------------------------------------------------------------
// The slow way: reading
// ---------------------------------------------------------------------------
const lives = (habit: Kept, day: Day) => habit.start <= day && !(habit.end && habit.end <= day)
const planOf = (habit: Kept, day: Day): Plan => habit.plans.findLast(({ from }) => from <= day) ?? habit.plans[0]!
const goalOf = (book: Book, what: string, day: Day) =>
  book.goals
    .filter((goal) => goal.what === what && goal.from <= day)
    .toSorted((a, b) => daysBetween(b.from, a.from))
    .at(-1)?.value

function look(book: Book, id: string, day: Day) {
  const { counts } = planOf(book.habits[id]!, day)
  const logs = book.logs.filter((log) => log.what === (counts ?? id) && log.day === day)
  if (counts === null) return { sum: logs.length, have: Math.min(1, logs.length), of: 1, done: logs.length > 0 }
  const isLast = METRICS[counts].adds === 'last'
  const sum = isLast ? (logs.at(-1)?.value ?? 0) : exact(logs.reduce((all, { value }) => all + value, 0))
  const have = Math.max(0, sum)
  const of = goalOf(book, counts, day) ?? 1
  return { sum, have, of, done: have >= of }
}

const timesDone = (book: Book, id: string, day: Day) =>
  weekOf(day).filter((other) => other <= day && other >= book.habits[id]!.start && look(book, id, other).done).length

/** Every day or week is a sign: y done, n missed, "-" doesn't matter, "|" another way of counting. */
const yesAtTheEnd = (signs: string[]) => (/[y-]*$/.exec(signs.join(''))?.[0] ?? '').replaceAll('-', '').length

function daySign(book: Book, id: string, at: Day, today: Day): string {
  const { times, weekdays } = planOf(book.habits[id]!, at)
  if (times !== null) return '|'
  if (weekdays && !weekdays.includes(weekdayOf(at))) return '-'
  if (look(book, id, at).done) return 'y'
  return at < today ? 'n' : '-'
}

function weekSign(book: Book, id: string, at: Day, today: Day): string {
  const { times } = planOf(book.habits[id]!, at)
  if (times === null) return '|'
  if (timesDone(book, id, at) >= times) return 'y'
  return weekdayOf(at) === 7 && at < today ? 'n' : '-'
}

function streakOf(book: Book, id: string, day: Day, today: Day): number {
  const habit = book.habits[id]!
  const days = range(habit.start, day)
  if (planOf(habit, day).times === null) return yesAtTheEnd(days.map((at) => daySign(book, id, at, today)))
  const lastOnes = days.filter((at) => weekdayOf(at) === 7 || at === day)
  return yesAtTheEnd(lastOnes.map((at) => weekSign(book, id, at, today)))
}

function slowHabit(book: Book, id: string, day: Day, today: Day) {
  const { counts, weekdays, times } = planOf(book.habits[id]!, day)
  const { have, of, done } = look(book, id, day)
  const due = times !== null || !weekdays || weekdays.includes(weekdayOf(day))
  const week = times === null ? null : { have: timesDone(book, id, day), of: times }
  const daysLeft = weekOf(day).filter((other) => other >= day).length
  return {
    due,
    counts: week ? done || week.of - week.have >= daysLeft : due,
    done,
    have,
    of,
    week,
    streak: streakOf(book, id, day, today),
    own: counts === null,
    canTick: counts === null || METRICS[counts].adds !== 'last',
  }
}

/** Day by day, as somebody would count it on a calendar. */
function slowQuit(book: Book, id: string, day: Day) {
  const { start } = book.habits[id]!
  let [days, best, slipped] = [0, 0, false]
  for (const at of range(start, day)) {
    slipped = book.logs.some((log) => log.what === id && log.day === at)
    days = slipped || at === start ? 0 : days + 1
    best = Math.max(best, days)
  }
  return { days, best, slipped }
}

// ---------------------------------------------------------------------------
// The slow way: doing
// ---------------------------------------------------------------------------
const FIRST_GOAL: Partial<Record<MetricKey, number>> = { workout_min: 30, focus_min: 60, calm_min: 10 }

function goalInBook(book: Book, what: string, from: Day, value: number) {
  if (goalOf(book, what, from) === value) return
  book.goals = [...book.goals.filter((goal) => !(goal.what === what && goal.from === from)), { what, from, value }]
}

function planInBook(book: Book, id: string, day: Day, plan: Plan) {
  const habit = book.habits[id]!
  const from = day < habit.start ? habit.start : day
  const goal = plan.counts && FIRST_GOAL[plan.counts]
  if (plan.counts && goal && !goalOf(book, plan.counts, from)) goalInBook(book, plan.counts, from, goal)
  habit.plans = [...habit.plans.filter((old) => old.from < from), { ...plan, from }]
}

function tickInBook(book: Book, id: string, day: Day, today: Day, done: boolean) {
  const habit = book.habits[id]!
  if (day > today || !lives(habit, day)) return
  const { counts } = planOf(habit, day)
  if (look(book, id, day).done === done || (counts && METRICS[counts].adds === 'last')) return
  const what = counts ?? id
  const others = { ...book, logs: book.logs.filter((log) => !(log.who === id && log.day === day && log.what === what)) }
  const without = look(others, id, day)
  if (!done && without.done) return
  book.logs = others.logs
  if (done) book.logs.push({ what, day, value: counts ? exact(without.of - without.sum) : 1, who: id })
}

// ---------------------------------------------------------------------------
// Both side by side
// ---------------------------------------------------------------------------
const COUNTS = [null, null, 'pages', 'pages', 'calm_min', 'workout_min', 'water_ml', 'steps', 'sleep_min'] as const
const LOGGED = ['pages', 'pages', 'calm_min', 'workout_min', 'water_ml', 'steps', 'sleep_min'] as const
const WHEN: Pick<Plan, 'weekdays' | 'times'>[] = [
  { weekdays: null, times: null },
  { weekdays: null, times: null },
  { weekdays: [1, 3, 5], times: null },
  { weekdays: [2, 7], times: null },
  { weekdays: null, times: 1 },
  { weekdays: null, times: 3 },
]

function compare(world: World, book: Book, today: Day) {
  const { rows } = world
  const isQuit = (id: string) => book.habits[id]!.kind === 'quit'
  for (const day of [-20, -8, -5, -4, -3, -2, -1, 0, 1, 4].map((far) => addDays(today, far))) {
    const there = Object.keys(book.habits).filter((id) => lives(book.habits[id]!, day))
    expect([day, habitsOf(rows, day).map(({ id }) => id)]).toEqual([day, there])
    const wanted = there.map((id) => (isQuit(id) ? slowQuit(book, id, day) : slowHabit(book, id, day, today)))
    const found = there.map((id) => {
      const habit = rows.habits.get(id)!
      return isQuit(id) ? quitOn(rows, habit, day) : habitOn(rows, habit, day, today)
    })
    expect({ day, found }).toMatchObject({ day, found: wanted })
    const inRing = wanted.filter((one) => 'counts' in one && one.counts).map((one) => 'done' in one && one.done)
    const ring = ringsOf(rows, day).find(({ key }) => key === 'habits')
    expect([day, ring?.have, ring?.of]).toEqual(inRing.length > 0 ? [day, inRing.filter(Boolean).length, inRing.length] : [day, undefined, undefined])
  }
  const said = [...rows.logs.values()]
    .filter((log) => !log.deleted_at)
    .map((log) => `${rows.metrics.get(log.metric_id)!.key.replace('habit:', '')} ${log.day} ${log.value}`)
  expect(said.toSorted()).toEqual(book.logs.map(({ what, day, value }) => `${what} ${day} ${value}`).toSorted())
}

test.each(Array.from({ length: 12 }, (_, i) => i + 1))('cards, ring and logs say the same as a slow and simple way (%i)', (start) => {
  const roll = dice(start)
  const pick = <Kind>(from: readonly Kind[]): Kind => from[roll(from.length)]!
  let world = startedWorld({ now: `${FIRST}T09:00:00.000Z` })
  let today: Day = FIRST
  let book = newBook()
  const steps: { changes: Change[]; before: Book }[] = []

  const goBack = () => {
    const step = steps.pop()
    if (!step) return
    world = after(world, undo(world, step.changes))
    book = step.before
  }

  /** One thing, done in both ways. */
  const something = (name: string): Change[] => {
    const ids = Object.keys(book.habits)
    const id = pick(ids)
    const day = addDays(today, 2 - roll(9))
    const plan: Plan = { counts: pick(COUNTS), ...pick(WHEN) }
    const said = { counts: plan.counts, weekdays: plan.weekdays, times_per_week: plan.times }
    const what = ids.length === 0 ? 0 : roll(12)

    if (what === 0) {
      const kind = pick(['build', 'build', 'build', 'quit'] as const)
      const start_day = kind === 'quit' ? addDays(day, -roll(30)) : day
      const changes = addHabit(world, { ...(kind === 'build' && said), name, kind, day, start_day })
      const made = changes.at(-1)!
      if (made.op !== 'add') throw new Error('No habit was added')
      const plans = [{ counts: null, weekdays: null, times: null, from: start_day }]
      book.habits[made.row.id] = { kind, start: start_day, end: null, plans }
      if (kind === 'build') planInBook(book, made.row.id, start_day, plan)
      return changes
    }
    const habit = book.habits[id]!
    if (what === 1) {
      if (habit.kind === 'build') planInBook(book, id, day, plan)
      return changeHabit(world, { id, day, name, ...said })
    }
    if (what === 2) {
      if (habit.start >= day) delete book.habits[id]
      else if (!habit.end || habit.end > day) habit.end = day
      return removeHabit(world, { id, day })
    }
    if (what === 3 || what === 4) {
      const [metric, value] = [pick(LOGGED), pick([12, 8, 20, 0.1, 0.2, 500, 9000, 0, -5])]
      book.logs.push({ what: metric, day, value, who: null })
      return logMetric(world, { metric, value, day })
    }
    if (what === 5) {
      const [metric, value] = [pick(['pages', 'calm_min', 'workout_min'] as const), 5 + roll(30)]
      goalInBook(book, metric, day, value)
      return setGoal(world, { metric, value, day })
    }
    const done = roll(4) > 0
    tickInBook(book, id, day, today, done)
    return habit.kind === 'quit' ? slip(world, { id, day, slipped: done }) : tickHabit(world, { id, day, done })
  }

  for (let i = 0; i < 80; i++) {
    if (roll(9) === 0) today = addDays(today, 1)
    world = { ...world, now: new Date(Date.parse(`${today}T09:00:00.000Z`) + i * 1000) }
    if (roll(8) === 0) goBack()
    else {
      const before = copyOf(book)
      const changes = something(`Habit ${i}`)
      world = after(world, changes)
      steps.push({ changes, before })
    }
    compare(world, book, today)
  }

  while (steps.length > 0) goBack()
  compare(world, book, today)
  expect(book).toEqual(newBook())
})
