import {
  addHabit,
  apply,
  changeHabit,
  countsOf,
  setGoal,
  targetOn,
  type Change,
  type Day,
  type Habit,
  type HabitFields,
  type Tables,
  type World,
} from '@lifemaxxxing/core'
import { newAt, type HabitPlace } from './habitIdeas.ts'

/** What is open: a habit that is there, or an empty one for this card. */
export type HabitTarget = { id: string } | { place: HabitPlace }

/** A goal belongs to what the habit counts, and not to the habit. But the owner changes both in one place. */
export type SheetFields = HabitFields & { goal?: number }

/** The habit and its goal as one step. The same function shows them in the sheet and saves them. */
export function changesFor(world: World, open: HabitTarget, { goal, ...fields }: SheetFields, day: Day): Change[] {
  const changes =
    'id' in open
      ? changeHabit(world, { id: open.id, day, ...fields })
      : addHabit(world, { ...newAt(open.place), ...fields, name: fields.name ?? '', day })
  if (goal === undefined) return changes
  const rows = apply(world.rows, changes)
  const habit = findIn(rows, open, changes)
  const counts = habit && countsOf(rows, habit)
  if (!counts) return changes
  // Sleep has a goal from and to. The habit is done from the first one on.
  const to = targetOn(rows, counts, day)?.value_to ?? null
  return [...changes, ...setGoal({ ...world, rows }, { metric: counts, value: goal, value_to: to && Math.max(to, goal), day })]
}

/** The id of the habit that these changes add. */
export const addedIn = (changes: readonly Change[]): string | undefined =>
  changes.flatMap((change) => (change.op === 'add' && change.table === 'habits' ? [change.row.id] : []))[0]

export const findIn = (rows: Tables, open: HabitTarget, changes: readonly Change[]): Habit | undefined =>
  rows.habits.get(('id' in open ? open.id : addedIn(changes)) ?? '')
