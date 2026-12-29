import { clockWords, habitOn, habitsOf, itemsOn, standsFor, type Day, type HabitDay, type Tables, type World } from '@lifemaxxxing/core'
import { useState } from 'react'
import { habitWords } from '../cards/habitWords.ts'
import { useHabitActs } from '../cards/useHabitActs.ts'
import { useLineActs } from '../day/useLineActs.ts'
import { CheckLine, type CheckLineProps } from '../parts/CheckLine.tsx'

interface Doable extends Pick<CheckLineProps, 'title' | 'done' | 'note' | 'onToggle'> {
  id: string
}

/** The habits that are due. One that is enough for this week already doesn't ask, and a line that stands for one ticks it too. */
function habitsLeft(rows: Tables, day: Day): HabitDay[] {
  const lines = itemsOn(rows, day)
  return habitsOf(rows, day)
    .filter((habit) => habit.kind === 'build' && !lines.some((item) => standsFor(rows, item, habit)))
    .map((habit) => habitOn(rows, habit, day, day))
    .filter(({ due, canTick, done, week }) => due && canTick && (done || week === null || week.have < week.of))
}

/** The lines of a day, then its habits. */
function useDoables(world: World, day: Day): Doable[] {
  const { rows } = world
  const { tick } = useLineActs()
  const habits = useHabitActs(day, day)
  return [
    ...itemsOn(rows, day).map((item) => ({
      id: item.id,
      title: item.title,
      done: item.status === 'done',
      note: item.start_min === null ? undefined : clockWords(rows, item.start_min),
      onToggle: (done: boolean) => tick(item, done),
    })),
    ...habitsLeft(rows, day).map((one) => ({
      id: one.habit.id,
      title: one.habit.name,
      done: one.done,
      note: habitWords(rows, one, day),
      onToggle: (done: boolean) => habits.tick(one, done),
    })),
  ]
}

/** What may have been done without a tick. A line that is ticked here stays in its place. */
export function DoneStep({ world, day }: { world: World; day: Day }) {
  const all = useDoables(world, day)
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set())
  const news = all.filter(({ id, done }) => !done && !seen.has(id))
  if (news.length > 0) setSeen(new Set([...seen, ...news.map(({ id }) => id)]))
  const shown = all.filter(({ id }) => seen.has(id))
  const before = all.filter(({ id, done }) => done && !seen.has(id)).length

  return (
    <>
      {shown.length > 0 && (
        <ul>
          {shown.map(({ id, ...line }) => (
            <li key={id} className="border-b border-line last:border-b-0">
              <CheckLine {...line} />
            </li>
          ))}
        </ul>
      )}
      {before > 0 && (
        <p className="mt-4 text-lg text-soft">{shown.length > 0 ? `${before} more done before.` : `All ${before} done. Well done!`}</p>
      )}
    </>
  )
}

/** Is there anything to ask about? */
export const hasDoables = ({ rows }: World, day: Day): boolean =>
  itemsOn(rows, day).length > 0 || habitsLeft(rows, day).length > 0
