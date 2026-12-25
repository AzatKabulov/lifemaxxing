import { glassOf } from './cards.ts'
import type { Tables } from './changes.ts'
import { linesOf } from './day.ts'
import { habitDay, habitsOf } from './habits.ts'
import { amountOn, hasLogs, targetOn } from './logged.ts'
import type { Day } from './time.ts'

// Rings and scores are always worked out from what was logged. They are never saved as the truth.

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
  const habits = habitsOf(rows, day).map((habit) => habitDay(rows, habit, day)).filter(({ counts }) => counts)
  const kept = habits.filter((habit) => habit.done).length
  if (habits.length > 0) rings.push({ key: 'habits', have: kept, of: habits.length, part: full(kept, habits.length) })
  return rings
}

/** 0 to 100, the plain average of the rings that show. `null` as long as nothing is known about the day. */
export function scoreOf(rows: Tables, day: Day): number | null {
  const known = hasLogs(rows, day) || linesOf(rows, day).some((line) => line.status === 'done')
  const rings = ringsOf(rows, day)
  if (!known || rings.length === 0) return null
  return Math.round((rings.reduce((sum, { part }) => sum + part, 0) / rings.length) * 100)
}
