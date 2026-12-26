import { changeWords, removeItem, tickLine, type Day, type Item, type Line } from '@lifemaxxing/core'
import { useMemo } from 'react'
import { useAct, type Make } from '../planner/useAct.ts'

/** What can be done with a line. The mouse, the keys and the sheet all end here. */
export function useLineActs() {
  const { act, tell } = useAct()
  return useMemo(
    () => ({
      tick: (line: Line, day: Day, done: boolean) =>
        act(`${line.title} ${done ? 'done' : 'not done'}`, (now) => tickLine(now, { line, day, done })),
      /** Changes or moves it, and says what came out of it. */
      change: ({ id }: Item, make: Make) =>
        tell((before, after) => {
          const [old, item] = [before.rows.items.get(id), after.rows.items.get(id)]
          return old && item ? changeWords(after, old, item) : ''
        }, make),
      remove: ({ id, title }: Item) => tell(`${title} removed`, (now) => removeItem(now, { id })),
    }),
    [act, tell],
  )
}
