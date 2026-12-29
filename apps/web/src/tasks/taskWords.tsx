import { clockWords, dayWords, dueWords, isStep, lengthWords, occurrenceOf, repeatOf, repeatWords, smallStepsOf, todayOf, type Item, type World } from '@lifemaxxxing/core'
import type { ReactNode } from 'react'

const withCapital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

const NAMES: Record<string, string | undefined> = { all: '', due: 'Due', today: 'Today', left: 'Left over', repeats: 'Repeats', done: 'Done' }

/** What stands above a part of a list: "Due", or its day. */
export const groupName = (world: World, key: string): string => NAMES[key] ?? withCapital(dayWords(world, key))

/** The small words below a task. What its list says already is left out. */
export function taskNote(world: World, item: Item, { key, inProject }: { key: string; inProject: boolean }): ReactNode {
  const { rows } = world
  const today = todayOf(world)
  const { day, start_min, length_min, snoozed_until } = item
  const steps = smallStepsOf(rows).get(item.id) ?? []
  const project = !inProject && isStep(rows, item) && rows.projects.get(item.project_id!)!.name
  const due = dueWords(world, item)
  const series = occurrenceOf(rows, item.id)?.series
  const rule = series && repeatOf(series)
  const isSaid = day === key || (key === 'today' && day === today)
  if (item.status === 'done') return [day && !isSaid && dayWords(world, day), project].filter(Boolean).join(', ') || undefined
  const words = [
    day && !isSaid && dayWords(world, day),
    start_min !== null && clockWords(rows, start_min),
    length_min !== null && lengthWords(length_min),
    rule && repeatWords(rule, series.day!),
    steps.length > 0 && `${steps.filter(({ status }) => status === 'done').length} of ${steps.length} steps`,
    project,
    day === null && snoozed_until !== null && snoozed_until > today && `back ${dayWords(world, snoozed_until)}`,
  ]
    .filter(Boolean)
    .join(', ')
  const isDueSaid = due !== null && day === null && item.due_day === key
  const dueSaid = isDueSaid ? 'due' : due?.words
  if (!dueSaid) return words || undefined
  return (
    <>
      <span className={due!.isLate ? 'task-late' : undefined}>{dueSaid}</span>
      {words && `, ${words}`}
    </>
  )
}
