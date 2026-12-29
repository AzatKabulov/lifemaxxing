import type { Change, World } from '@lifemaxxxing/core'
import type { Step, Words } from '@lifemaxxxing/data'
import { useMemo } from 'react'
import { say } from '../parts/messages.ts'
import { usePlanner } from './usePlanner.ts'

export type Make = (world: World) => Change[]

interface Acts {
  /** For what can be seen on the spot anyway. The words are only said when Ctrl+Z takes it back. */
  act: (words: Words, make: Make) => Step | null
  /** Says what was done, with a button to take it back. */
  tell: (words: Words, make: Make) => Step | null
}

/** The ways to change something. All of it can be taken back. */
export function useAct(): Acts {
  const planner = usePlanner()
  return useMemo(() => {
    const act = (words: Words, make: Make) => planner.act(make, words)
    const tell = (words: Words, make: Make) => {
      let said = ''
      const step = act((before, after) => {
        said = typeof words === 'string' ? words : words(before, after)
        return said
      }, make)
      if (step) say(said, () => void planner.undo(step))
      return step
    }
    return { act, tell }
  }, [planner])
}
