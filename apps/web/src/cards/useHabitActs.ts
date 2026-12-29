import { countsOf, NOT_YET, removeHabit, ruleOn, tickHabit, type Day, type Habit, type HabitDay } from '@lifemaxxxing/core'
import { useMemo } from 'react'
import { say } from '../parts/messages.ts'
import { useAct } from '../planner/useAct.ts'
import { usePlanner } from '../planner/usePlanner.ts'
import { AMOUNTS, loggedWords, onCard } from './habitWords.ts'
import { lightCard } from './lightCard.ts'

/** What can be done with a habit, wherever it stands. */
export function useHabitActs(day: Day, today: Day) {
  const { act, tell } = useAct()
  const planner = usePlanner()
  return useMemo(
    () => ({
      /** Gives back whether something was changed. If not, it says why. */
      tick: (seen: HabitDay, done: boolean): boolean => {
        const { id, name, card } = seen.habit
        const rows = planner.read().rows
        if (day > today) {
          say(NOT_YET)
          return false
        }
        const counts = rows && countsOf(rows, ruleOn(seen.habit, day))
        if (counts && !seen.canTick) {
          // A tick would have to make up a number. So it is logged where the number belongs.
          const place = AMOUNTS[counts]?.card
          if (place && !lightCard(place.key)) say(`That comes from ${onCard(rows, place)}`)
          return false
        }
        const word = card === 'supplements' ? 'taken' : 'done'
        const step = act(`${name} ${done ? word : `not ${word}`}`, (now) => tickHabit(now, { id, day, done }))
        if (!step && !done && rows) say(loggedWords(rows, seen, day))
        return step !== null
      },
      remove: ({ id, name }: Habit) => tell(`${name} removed`, (now) => removeHabit(now, { id, day })),
    }),
    [act, tell, planner, day, today],
  )
}
