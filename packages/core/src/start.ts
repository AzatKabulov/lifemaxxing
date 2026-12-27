import { CARDS, placeOf } from './cards.ts'
import { add, type Action, type Change, type Tables } from './changes.ts'
import { fixedId } from './ids.ts'
import type { Metric, Profile, Rows, Table } from './rows.ts'
import type { Day } from './time.ts'

/** The 8 life areas. They always show their icon and name, never a color alone. The icons are names from lucide. */
export const AREAS = [
  { key: 'body', name: 'Body', icon: 'dumbbell' },
  { key: 'mind', name: 'Mind', icon: 'brain' },
  { key: 'money', name: 'Money', icon: 'wallet' },
  { key: 'love', name: 'Love', icon: 'heart' },
  { key: 'home', name: 'Family & home', icon: 'house' },
  { key: 'work', name: 'Work', icon: 'briefcase' },
  { key: 'growth', name: 'Growth', icon: 'sprout' },
  { key: 'joy', name: 'Joy', icon: 'smile' },
] as const

/** What can be counted. Simple habits get their own yes/no metric later. */
export const METRICS = {
  water_ml: { name: 'Water', unit: 'ml', adds: 'sum' },
  sleep_min: { name: 'Sleep', unit: 'min', adds: 'last' },
  steps: { name: 'Steps', unit: '', adds: 'last' },
  workout_min: { name: 'Workout', unit: 'min', adds: 'sum' },
  pages: { name: 'Pages', unit: 'pages', adds: 'sum' },
  focus_min: { name: 'Focus', unit: 'min', adds: 'sum' },
  calm_min: { name: 'Calm', unit: 'min', adds: 'sum' },
  mood: { name: 'Mood', unit: '', adds: 'last' },
  energy: { name: 'Energy', unit: '', adds: 'last' },
} as const

export type AreaKey = (typeof AREAS)[number]['key']
export type MetricKey = keyof typeof METRICS

const GOALS: { metric: MetricKey; value: number; value_to?: number }[] = [
  { metric: 'water_ml', value: 1500 },
  { metric: 'sleep_min', value: 7 * 60, value_to: 9 * 60 },
  { metric: 'steps', value: 8000 },
  { metric: 'pages', value: 20 },
]

/** The first times of the focus timer. The owner can change and remove them, and add others. */
const FOCUS = [
  { name: 'Classic', work_min: 25, break_min: 5 },
  { name: 'Deep', work_min: 50, break_min: 10 },
  { name: 'Long', work_min: 90, break_min: 20 },
  { name: 'Quick', work_min: 10, break_min: 2 },
]

/** The start goals count for every day, also for days before the first visit. */
const ALWAYS: Day = '2000-01-01'

/** What the laptop already knows before the first row exists. */
export type Laptop = Pick<Profile, 'timezone' | 'color' | 'sound' | 'less_motion'>

/**
 * Everything the planner needs to begin with. It only adds what isn't there yet, so it runs at every visit,
 * and a later version can bring new metrics and cards the same way.
 */
export const firstStart: Action<Laptop> = (world, laptop) => {
  const changes: Change[] = []
  const once = <T extends Table>(table: T, name: string, fields: Partial<Rows[T]>) => {
    const id = fixedId(world.userId, name)
    if (!world.rows[table].has(id)) changes.push(add(world, table, { ...fields, id }))
    return id
  }

  once('profiles', 'profile', laptop)
  for (const [i, area] of AREAS.entries()) once('areas', `area:${area.key}`, { ...area, sort: i + 1 })
  for (const [key, metric] of Object.entries(METRICS)) once('metrics', `metric:${key}`, { key, ...metric })
  for (const { metric, value, value_to = null } of GOALS) {
    const metric_id = fixedId(world.userId, `metric:${metric}`)
    once('metric_targets', `target:${metric}:${ALWAYS}`, { metric_id, from_day: ALWAYS, value, value_to })
  }
  for (const [i, { key, size }] of CARDS.entries()) once('cards', `card:${key}`, { key, size, sort: placeOf(i) })
  for (const [i, preset] of FOCUS.entries()) once('focus_presets', `focus:${preset.name.toLowerCase()}`, { ...preset, sort: i + 1 })
  return changes
}

const byKey = <Kind extends { key: string }>(rows: ReadonlyMap<string, Kind>, key: string): Kind | undefined => {
  for (const row of rows.values()) if (row.key === key) return row
  return undefined
}

export const findMetric = (rows: Tables, key: MetricKey): Metric | undefined => byKey(rows.metrics, key)
export const findArea = (rows: Tables, key: AreaKey): Rows['areas'] | undefined => byKey(rows.areas, key)
