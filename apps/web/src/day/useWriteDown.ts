import { understand, type Day } from '@lifemaxxing/core'
import { useCallback } from 'react'
import { say } from '../parts/messages.ts'
import { useAct } from '../planner/useAct.ts'

/** Does what was typed. False when it is not clear what is meant, and then nothing happens. */
export function useWriteDown() {
  const { tell } = useAct()
  return useCallback(
    (text: string, day: Day): boolean => {
      let lines: readonly string[] = []
      let isClear = false
      const step = tell(
        () => (lines.length === 1 ? lines[0]! : `${lines.length} things written down`),
        (now) => {
          const meant = understand(now, { text, day })
          lines = meant.lines
          isClear = meant.problem === null
          return meant.changes
        },
      )
      if (isClear && !step) say('It is like that already.')
      return isClear
    },
    [tell],
  )
}
