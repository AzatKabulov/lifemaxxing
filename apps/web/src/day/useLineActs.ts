import {
  changeFromHere,
  changeWords,
  dayWords,
  finishItem,
  itemOf,
  occurrenceOf,
  removeFromHere,
  removeItem,
  reopenItem,
  repeatOf,
  ruleWords,
  todayOf,
  type Item,
  type RepeatingFields,
  type World,
} from '@lifemaxxxing/core'
import { useMemo } from 'react'
import { useAct, type Make } from '../planner/useAct.ts'

/** "Gym repeats every Mon and Wed 18:00", or that it was the last time. */
function repeatSaid({ rows, ...world }: World, { id, title }: Item, fields: RepeatingFields): string {
  const series = fields.repeat === null ? undefined : occurrenceOf(rows, id)?.series
  return series && repeatOf(series) ? `${series.title} repeats ${ruleWords({ rows, ...world }, series)}` : `${title} doesn't repeat any more`
}

/** What can be done with something to do. The mouse, the keys and the sheet all end here. */
export function useLineActs() {
  const { act, tell } = useAct()
  return useMemo(
    () => ({
      tick: ({ id, title }: Item, done: boolean) =>
        done ? act(`${title} done`, (now) => finishItem(now, { id })) : act(`${title} not done`, (now) => reopenItem(now, { id })),
      /** Changes or moves it, and says what came out of it. */
      change: ({ id }: Item, make: Make) =>
        tell((before, after) => {
          const [old, item] = [itemOf(before.rows, id), itemOf(after.rows, id)]
          return old && item ? changeWords(after, old, item) : ''
        }, make),
      remove: ({ id, title }: Item) => tell(`${title} removed`, (now) => removeItem(now, { id })),
      /** From this day on: the rule, or anything else about all of the days. */
      changeOn: (item: Item, fields: RepeatingFields) =>
        tell((_, after) => repeatSaid(after, item, fields), (now) => changeFromHere(now, { id: item.id, ...fields })),
      removeOn: ({ id, title }: Item) =>
        tell(
          (before) => {
            const [day, today] = [occurrenceOf(before.rows, id)?.day, todayOf(before)]
            return `${title} removed from ${dayWords(before, day && day > today ? day : today)} on`
          },
          (now) => removeFromHere(now, { id }),
        ),
    }),
    [act, tell],
  )
}
