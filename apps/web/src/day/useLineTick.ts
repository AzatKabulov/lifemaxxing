import { habitOn, tickLine, type Day, type Line, type World } from '@lifemaxxing/core'
import { NOT_YET, useHabitActs } from '../cards/useHabitActs.ts'
import { say } from '../parts/messages.ts'
import { useAct } from '../planner/useAct.ts'

/** Ticks a line, whatever stands behind it. Gives back false when it can't be ticked, and then it has said why. */
export function useLineTick(world: World, day: Day, today: Day) {
  const { act } = useAct()
  const habits = useHabitActs(day, today)
  return (line: Line, done: boolean): boolean => {
    const [habit, ...others] = line.habits
    if (habit && others.length === 0) return habits.tick(habitOn(world.rows, habit, day, today), done)
    if (habit && day > today) {
      say(NOT_YET)
      return false
    }
    const word = habit ? 'taken' : 'done'
    return act(`${line.title} ${done ? word : `not ${word}`}`, (now) => tickLine(now, { line, day, done })) !== null
  }
}
