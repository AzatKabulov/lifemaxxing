import { add, set, type Action } from './changes.ts'
import { dayStartOf } from './day.ts'
import { fixedId } from './ids.ts'
import { findMetric } from './start.ts'
import { lifeDay } from './time.ts'

// Breathing slowly for a few minutes. All of it is worked out from the clock, so it can't drift. (ms)

export const BREATH_IN = 4000
export const BREATH_OUT = 6000
const BREATH = BREATH_IN + BREATH_OUT
const MINUTE = 60_000

export interface Breath {
  is: 'in' | 'out'
  /** 0 is empty, 1 is full. */
  size: number
  /** How long until it turns around. */
  left: number
}

/** Slow at both ends, so a breath turns around softly. */
const soft = (part: number) => (1 - Math.cos(Math.PI * part)) / 2

/** Where the breath is after this time. */
export function breathAt(ms: number): Breath {
  const now = ms % BREATH
  if (now < BREATH_IN) return { is: 'in', size: soft(now / BREATH_IN), left: BREATH_IN - now }
  return { is: 'out', size: 1 - soft((now - BREATH_IN) / BREATH_OUT), left: BREATH - now }
}

export interface Calm {
  /** It never changes, so it is the name of the exercise. */
  startedAt: Date
  /** How long it should take. */
  length: number
  /** What was done before it waited the last time. */
  before: number
  /** Since when it runs without a break. Null while it waits. */
  since: Date | null
}

export const startCalm = (now: Date, minutes: number): Calm => ({ startedAt: now, length: minutes * MINUTE, before: 0, since: now })

/** How much of the exercise is done. */
export function spentOn({ length, before, since }: Calm, now: Date): number {
  const running = since ? Math.max(0, now.getTime() - since.getTime()) : 0
  return Math.min(length, before + running)
}

export const pauseCalm = (calm: Calm, now: Date): Calm => (calm.since ? { ...calm, before: spentOn(calm, now), since: null } : calm)
export const goOnCalm = (calm: Calm, now: Date): Calm => (calm.since ? calm : { ...calm, since: now })

export const wholeMinutes = (ms: number): number => Math.floor(ms / MINUTE)

/**
 * Writes down the whole minutes of an exercise. It has one log, and that only ever grows. So it can be written down
 * again and again while the exercise runs, and also by a second tab.
 */
export const logCalm: Action<{ startedAt: Date; minutes: number }> = (world, { startedAt, minutes }) => {
  const metric_id = findMetric(world.rows, 'calm_min')?.id
  const value = Math.floor(minutes)
  if (!metric_id || !Number.isFinite(value) || value < 1) return []
  const at = startedAt.toISOString()
  const id = fixedId(world.userId, `log:calm:${at}`)
  const log = world.rows.logs.get(id)
  if (log) return value > log.value ? set('logs', log, { value, deleted_at: null }) : []
  const day = lifeDay(startedAt, world.timezone, dayStartOf(world.rows))
  return [add(world, 'logs', { id, metric_id, day, at, value, source: 'timer' })]
}
