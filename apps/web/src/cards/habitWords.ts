import {
  cardsOf,
  clockWords,
  countsOf,
  formatLength,
  glassOf,
  lengthFrom,
  litres,
  mlFrom,
  ruleOn,
  stepLength,
  stepMl,
  weekdayName,
  type CardKey,
  type Day,
  type Habit,
  type HabitDay,
  type MetricKey,
  type Tables,
} from '@lifemaxxxing/core'

// How the things a habit can count are said, typed and changed step by step.

const wholeFrom = (most: number) => (text: string) => {
  const value = /^\s*\d{1,6}\s*$/.test(text) ? Number(text) : 0
  return value >= 1 && value <= most ? value : null
}

/** One step further on a scale of whole steps, and never below the first one. */
const stepBy = (size: number) => (value: number | null, by: 1 | -1) =>
  Math.max(size, (by === 1 ? Math.floor((value ?? 0) / size) + 1 : Math.ceil((value ?? 0) / size) - 1) * size)

interface Amount {
  name: string
  /** The question in the sheet, and what its buttons do. */
  goal: string
  steps: readonly [less: string, more: string]
  write: (value: number) => string
  read: (text: string) => number | null
  step: (rows: Tables) => (value: number | null, by: 1 | -1) => number
  /** Shown when it isn't clear what was typed. */
  problem: string
  /** "12 of 20 pages" */
  reached: (have: number, of: number) => string
  /** "20 pages are logged" */
  logged: (have: number) => string
  /** Where it is logged. Some of it has no card of its own yet. */
  card: { key: CardKey; name: string } | null
}

const minutes = {
  goal: 'How long',
  steps: ['Shorter', 'Longer'],
  write: formatLength,
  read: lengthFrom,
  step: () => stepLength,
  problem: 'That is not a length. Try 45 or 1h30',
  reached: (have: number, of: number) => (of < 60 ? `${have} of ${of} min` : `${formatLength(have)} of ${formatLength(of)}`),
} as const

export const AMOUNTS: Partial<Record<MetricKey, Amount>> = {
  water_ml: {
    name: 'Water',
    goal: 'How much',
    steps: ['Less', 'More'],
    write: (ml) => `${litres(ml)} L`,
    read: mlFrom,
    step: (rows) => (value, by) => stepMl(value ?? 0, by, glassOf(rows)),
    problem: 'That is not an amount. Try 1.5 L',
    reached: (have, of) => `${litres(have)} of ${litres(of)} L`,
    logged: (have) => `${litres(have)} L of water is logged`,
    card: { key: 'food', name: 'Food and water' },
  },
  sleep_min: {
    ...minutes,
    name: 'Sleep',
    logged: (have) => `${formatLength(have)} of sleep is logged`,
    card: { key: 'sleep', name: 'Sleep' },
  },
  steps: {
    name: 'Steps',
    goal: 'How many',
    steps: ['Fewer steps', 'More steps'],
    write: String,
    read: wholeFrom(200_000),
    step: () => stepBy(500),
    problem: 'That is not a number. Try 8000',
    reached: (have, of) => `${have} of ${of} steps`,
    logged: (have) => `${have} steps are logged`,
    card: { key: 'move', name: 'Move my body' },
  },
  workout_min: {
    ...minutes,
    name: 'Workout',
    logged: (have) => `${formatLength(have)} of workout is logged`,
    card: { key: 'move', name: 'Move my body' },
  },
  pages: {
    name: 'Pages',
    goal: 'How many',
    steps: ['Fewer pages', 'More pages'],
    write: String,
    read: wholeFrom(5000),
    step: () => (value, by) => Math.max(1, (value ?? 0) + by),
    problem: 'That is not a number. Try 20',
    reached: (have, of) => `${have} of ${of} pages`,
    logged: (have) => `${have} ${have === 1 ? 'page is' : 'pages are'} logged`,
    card: { key: 'reading', name: 'Reading' },
  },
  focus_min: { ...minutes, name: 'Focus', logged: (have) => `${formatLength(have)} of focus is logged`, card: null },
  calm_min: {
    ...minutes,
    name: 'Calm',
    logged: (have) => `${formatLength(have)} of calm is logged`,
    card: { key: 'calm', name: 'Calm mind' },
  },
}

/** The icon of a habit. Without one of its own it has the one of its life area. */
export const habitIcon = (rows: Tables, { icon, area_id }: Pick<Habit, 'icon' | 'area_id'>): string =>
  icon || (rows.areas.get(area_id ?? '')?.icon ?? 'sprout')

/** The small words of a habit: when it is, and how far it got. "07:30, 12 of 20 pages" or "1 of 3 this week". */
export function habitWords(rows: Tables, { habit, due, have, of, week }: HabitDay, day: Day): string {
  const rule = ruleOn(habit, day)
  const counts = countsOf(rows, rule)
  return [
    habit.at_min !== null && clockWords(rows, habit.at_min),
    counts && AMOUNTS[counts]?.reached(have, of),
    week && `${week.have} of ${week.of} this week`,
    !due && rule.weekdays?.map((weekday) => weekdayName(weekday).slice(0, 3)).join(', '),
  ]
    .filter(Boolean)
    .join(', ')
}

/** "the Sleep card." When the owner has hidden it, it also says how it comes back. */
export const onCard = (rows: Tables, { key, name }: { key: CardKey; name: string }): string =>
  `the ${name} card.${cardsOf(rows).some((card) => card.key === key) ? '' : ' It is hidden, you can show it again on Edit.'}`

/** Why a tick can't be taken back: something else was logged, and that can only be changed where it was logged. */
export function loggedWords(rows: Tables, { habit, have }: HabitDay, day: Day): string {
  const counts = countsOf(rows, ruleOn(habit, day))
  const amount = counts && AMOUNTS[counts]
  if (!amount) return 'It was ticked in the day list. You can change that there.'
  return `${amount.logged(have)}. You can change that ${amount.card ? `on ${onCard(rows, amount.card)}` : 'in the day list.'}`
}

/** After a slip. What was reached stays, and nobody is to blame. */
export const bestWords = (best: number): string =>
  best > 0 ? `Your best run of ${best} ${best === 1 ? 'day' : 'days'} stays` : 'That is okay. A new run starts now'
