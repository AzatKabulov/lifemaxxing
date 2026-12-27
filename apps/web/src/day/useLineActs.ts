import { changeWords, finishItem, itemOf, removeItem, reopenItem, type Item } from '@lifemaxxing/core'
import { useMemo } from 'react'
import { useAct, type Make } from '../planner/useAct.ts'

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
    }),
    [act, tell],
  )
}
